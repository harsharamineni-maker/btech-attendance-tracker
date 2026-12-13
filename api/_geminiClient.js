const DEFAULT_FAILOVER_CHAIN = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
];

const ATTEMPT_TIMEOUT_MS = 11000;
const FAILOVER_DELAY_MS = 400;
const FINAL_RETRY_DELAY_MS = 1000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getModelPriorityChain(preferredModel = process.env.GEMINI_MODEL) {
  const cleanPref = String(preferredModel || '')
    .trim()
    .replace(/^["']|["']$/g, '');
  const raw = cleanPref
    ? [cleanPref, ...DEFAULT_FAILOVER_CHAIN]
    : [...DEFAULT_FAILOVER_CHAIN];
  const deduped = [];
  raw.forEach((m) => {
    if (m && !deduped.includes(m)) deduped.push(m);
  });
  return deduped;
}

export function buildGenerationConfig(modelName, maxOutputTokens = 4096) {
  const isV4OrV3 = /^gemini-(?:4|3\.)/i.test(String(modelName || ''));
  if (isV4OrV3) {
    return {
      responseMimeType: 'application/json',
      maxOutputTokens,
      thinkingConfig: { thinkingLevel: 'low' },
    };
  }
  return {
    responseMimeType: 'application/json',
    maxOutputTokens,
  };
}

function extractGeminiError(errText, status) {
  let msg = `Gemini API error (${status})`;
  try {
    const errJson = JSON.parse(errText);
    if (errJson?.error?.message) msg = errJson.error.message;
  } catch {
    if (errText) msg = errText.slice(0, 260);
  }
  return msg;
}

async function attemptSingleModel({
  apiKey,
  modelName,
  contents,
  systemInstruction,
  maxOutputTokens,
  timeoutMs,
}) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelName
  )}:generateContent`;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      ...(controller ? { signal: controller.signal } : {}),
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents,
        generationConfig: buildGenerationConfig(modelName, maxOutputTokens),
      }),
    });

    if (res.ok) {
      const data = await res.json();
      return { ok: true, status: 200, data, modelUsed: modelName };
    }

    const errText = await res.text();
    const message = extractGeminiError(errText, res.status);
    return { ok: false, status: res.status, message, modelUsed: modelName };
  } catch (err) {
    const isAbort = err?.name === 'AbortError';
    return {
      ok: false,
      status: isAbort ? 504 : 503,
      message: isAbort
        ? `Model ${modelName} timed out after ${Math.round(timeoutMs / 1000)}s`
        : err?.message || `Network error calling ${modelName}`,
      modelUsed: modelName,
      transientNetwork: true,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Call Gemini Vision API with fast low-latency thinking, per-attempt timeout,
 * immediate abort on 401/403 key errors, and automatic failover across:
 *   GEMINI_MODEL / gemini-4-hydrogen -> gemini-3.8-flash -> gemini-3.5-flash-lite
 */
export async function callGeminiWithFailover({
  apiKey,
  contents,
  systemInstruction,
  maxOutputTokens = 4096,
  logTag = 'gemini',
  timeoutMs = ATTEMPT_TIMEOUT_MS,
  failoverDelayMs = FAILOVER_DELAY_MS,
  finalRetryDelayMs = FINAL_RETRY_DELAY_MS,
}) {
  const chain = getModelPriorityChain();
  let lastResult = null;
  let sawRetryableOutage = false;

  // Pass 1: try each model in chain
  for (let i = 0; i < chain.length; i += 1) {
    const modelName = chain[i];
    const result = await attemptSingleModel({
      apiKey,
      modelName,
      contents,
      systemInstruction,
      maxOutputTokens,
      timeoutMs,
    });

    if (result.ok) {
      return result;
    }

    lastResult = result;

    // Invalid API key / permissions -> fail immediately without wasting retries
    if (result.status === 401 || result.status === 403) {
      return result;
    }

    // 400 INVALID_ARGUMENT (non-transient schema/key issue) -> fail unless retryable
    if (result.status === 400) {
      return result;
    }

    const isRetryable =
      [404, 429, 500, 502, 503, 504].includes(result.status) || result.transientNetwork;
    if (!isRetryable) {
      return result;
    }

    if ([429, 500, 502, 503, 504].includes(result.status) || result.transientNetwork) {
      sawRetryableOutage = true;
    }

    if (i < chain.length - 1) {
      console.warn(
        `[${logTag}] ${modelName} returned ${result.status}; failing over to ${chain[i + 1]}…`
      );
      if (failoverDelayMs > 0) {
        const jitter = Math.floor(Math.random() * 150);
        await sleep(failoverDelayMs + jitter);
      }
    }
  }

  // Pass 2: if all models hit 503/429/5xx/timeout, wait 1000ms and give fastest fallback 1 final retry
  if (sawRetryableOutage) {
    const fastestFallback =
      chain.find((m) => m === 'gemini-3.5-flash-lite') ||
      chain.find((m) => m === 'gemini-3.8-flash') ||
      chain[0];
    console.warn(
      `[${logTag}] All models transient-failed (${lastResult?.status}); final retry on ${fastestFallback}…`
    );
    if (finalRetryDelayMs > 0) {
      await sleep(finalRetryDelayMs);
    }
    const retryRes = await attemptSingleModel({
      apiKey,
      modelName: fastestFallback,
      contents,
      systemInstruction,
      maxOutputTokens,
      timeoutMs,
    });
    if (retryRes.ok) return retryRes;
    lastResult = retryRes;
  }

  return (
    lastResult || {
      ok: false,
      status: 503,
      message: 'All Gemini Vision models are temporarily unavailable.',
      modelUsed: chain[0],
    }
  );
}
