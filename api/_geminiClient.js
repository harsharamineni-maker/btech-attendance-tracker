const DEFAULT_FAILOVER_CHAIN = [
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.6-flash',
];

const TEXT_OR_IMAGE_TIMEOUT_MS = 25000;
const NATIVE_PDF_TIMEOUT_MS = 35000;
const FAILOVER_DELAY_MS = 2000;
const FAILOVER_JITTER_MS = 1500;
const FINAL_RETRY_DELAY_MS = 2000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getModelPriorityChain(
  preferredModel = process.env.GEMINI_MODEL,
  { preferOverride = null } = {}
) {
  const cleanOverride = String(preferOverride || '')
    .trim()
    .replace(/^["']|["']$/g, '');
  const cleanPref = String(preferredModel || '')
    .trim()
    .replace(/^["']|["']$/g, '');

  const raw = [
    ...(cleanOverride ? [cleanOverride] : []),
    ...(cleanPref ? [cleanPref] : []),
    ...DEFAULT_FAILOVER_CHAIN,
  ];
  const deduped = [];
  raw.forEach((m) => {
    if (m && !deduped.includes(m)) deduped.push(m);
  });
  return deduped;
}

export function buildGenerationConfig(
  modelName,
  maxOutputTokens = 16384,
  responseSchema = null,
  temperature = null
) {
  const name = String(modelName || '').toLowerCase();
  const isGemini25 = /gemini-2\.5/.test(name);
  const isGemini35Or36 = /gemini-(?:3\.[56]|3\.)/.test(name);
  const isGemini4 = /gemini-4/.test(name);
  const cfg = {
    responseMimeType: 'application/json',
    maxOutputTokens,
  };
  if (responseSchema && typeof responseSchema === 'object') {
    cfg.responseSchema = responseSchema;
  }
  if (
    typeof temperature === 'number' &&
    Number.isFinite(temperature) &&
    !isGemini4 &&
    !isGemini35Or36
  ) {
    cfg.temperature = temperature;
  }
  if (isGemini25) {
    cfg.thinkingConfig = { thinkingBudget: 0 };
  } else if (isGemini35Or36) {
    cfg.thinkingConfig = { thinkingLevel: 'MINIMAL' };
  } else if (isGemini4) {
    cfg.thinkingConfig = { thinkingLevel: 'low' };
  }
  return cfg;
}

/**
 * Place inline_data (PDF or image) BEFORE text prompt per Gemini document best practices.
 */
export function buildDocumentUserParts({
  inlineData = null,
  inlineDataList = null,
  textPrompt = '',
} = {}) {
  const parts = [];
  const items = Array.isArray(inlineDataList)
    ? inlineDataList
    : inlineData
    ? [inlineData]
    : [];

  items.forEach((item) => {
    if (item?.data && item?.mimeType) {
      parts.push({
        inline_data: {
          mime_type: item.mimeType,
          data: item.data,
        },
      });
    }
  });

  if (textPrompt) {
    parts.push({ text: textPrompt });
  }
  return parts;
}

export function safeParseGeminiJson(text) {
  let clean = String(text || '').trim();
  if (clean.startsWith('```')) {
    clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  }
  const firstBrace = clean.indexOf('{');
  const lastBrace = clean.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    clean = clean.slice(firstBrace, lastBrace + 1);
  }
  clean = clean.replace(/,\s*([}\]])/g, '$1');
  return JSON.parse(clean);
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
  responseSchema,
  temperature = null,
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
        generationConfig: buildGenerationConfig(
          modelName,
          maxOutputTokens,
          responseSchema,
          temperature
        ),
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
 * Hardened Gemini REST caller:
 * - Failover chain: GEMINI_MODEL || gemini-3.8-flash -> gemini-4-hydrogen -> gemini-3.5-flash-lite
 * - Automatic 400 responseSchema fallback to JSON-only mode on the same model
 * - Per-attempt AbortController timeout (16s text/image, 24s native PDF)
 * - Short jitter backoff (500ms) on 429/500/502/503/504/timeout + immediate abort on 401/403
 */
export async function callGeminiWithFailover({
  apiKey,
  contents,
  systemInstruction,
  maxOutputTokens = 16384,
  responseSchema = null,
  temperature = null,
  preferModel = null,
  modelChain = null,
  maxAttempts = null,
  disableFinalRetry = false,
  silentLogs = false,
  isNativePdf = false,
  logTag = 'gemini',
  timeoutMs = isNativePdf ? NATIVE_PDF_TIMEOUT_MS : TEXT_OR_IMAGE_TIMEOUT_MS,
  failoverDelayMs = FAILOVER_DELAY_MS,
  finalRetryDelayMs = FINAL_RETRY_DELAY_MS,
  retrySameModelOnTransient = false,
}) {
  const baseChain =
    Array.isArray(modelChain) && modelChain.length > 0
      ? modelChain.filter(Boolean)
      : getModelPriorityChain(process.env.GEMINI_MODEL, {
          preferOverride: preferModel,
        });
  const chain =
    typeof maxAttempts === 'number' && maxAttempts > 0
      ? baseChain.slice(0, maxAttempts)
      : baseChain;
  let lastResult = null;
  let sawRetryableOutage = false;

  for (let i = 0; i < chain.length; i += 1) {
    const modelName = chain[i];
    let result = await attemptSingleModel({
      apiKey,
      modelName,
      contents,
      systemInstruction,
      maxOutputTokens,
      responseSchema,
      temperature,
      timeoutMs,
    });

    // Schema/param fallback guard: if strict config returned 400, retry once JSON-only
    if (!result.ok && result.status === 400 && (responseSchema || temperature != null)) {
      if (!silentLogs) {
        console.warn(
          `[${logTag}] ${modelName} returned 400 with strict generationConfig; retrying JSON-only…`
        );
      }
      result = await attemptSingleModel({
        apiKey,
        modelName,
        contents,
        systemInstruction,
        maxOutputTokens,
        responseSchema: null,
        temperature: null,
        timeoutMs,
      });
    }

    // Optional single same-model jittered backoff retry on 503/429/504/timeout
    if (
      !result.ok &&
      retrySameModelOnTransient &&
      ([429, 503, 504].includes(result.status) || result.transientNetwork)
    ) {
      const waitMs = 2000 + Math.floor(Math.random() * 1500);
      if (!silentLogs) {
        console.warn(
          `[${logTag}] ${modelName} hit ${result.status}; retrying same model after ${waitMs}ms…`
        );
      }
      await sleep(waitMs);
      result = await attemptSingleModel({
        apiKey,
        modelName,
        contents,
        systemInstruction,
        maxOutputTokens,
        responseSchema,
        temperature,
        timeoutMs,
      });
    }

    if (result.ok) {
      return result;
    }

    lastResult = result;

    if (result.status === 401 || result.status === 403 || result.status === 400) {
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
      if (!silentLogs) {
        console.warn(
          `[${logTag}] ${modelName} returned ${result.status}; failing over to ${chain[i + 1]}…`
        );
      }
      if (failoverDelayMs > 0) {
        const jitter = Math.floor(Math.random() * (failoverDelayMs >= 1000 ? FAILOVER_JITTER_MS : 140));
        await sleep(failoverDelayMs + jitter);
      }
    }
  }

  if (sawRetryableOutage && !disableFinalRetry) {
    const fastestFallback =
      chain.find((m) => m === 'gemini-3.5-flash-lite') ||
      chain.find((m) => m === 'gemini-3.8-flash') ||
      chain[0];
    if (!silentLogs) {
      console.warn(
        `[${logTag}] All models transient-failed (${lastResult?.status}); final retry on ${fastestFallback}…`
      );
    }
    if (finalRetryDelayMs > 0) {
      await sleep(finalRetryDelayMs);
    }
    const retryRes = await attemptSingleModel({
      apiKey,
      modelName: fastestFallback,
      contents,
      systemInstruction,
      maxOutputTokens,
      responseSchema,
      timeoutMs,
    });
    if (retryRes.ok) return retryRes;
    lastResult = retryRes;
  }

  return (
    lastResult || {
      ok: false,
      status: 503,
      message: 'All Gemini models are temporarily unavailable.',
      modelUsed: chain[0],
    }
  );
}
