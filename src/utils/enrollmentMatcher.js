/**
 * src/utils/enrollmentMatcher.js
 *
 * Strict VNIT enrollment matcher supporting:
 *   Tier 1: Exact full enrollment match (e.g., BT26CSE061)
 *   Tier 2: Branch-wise 3-digit suffix match (e.g., 061 or 61) strictly inside
 *           the detected Roll/ID column or start-of-row ID token.
 *   Tier 3: Name token cross-check & multi-row candidate ambiguity reporting.
 */

export function normalizeEnrollment(val) {
  return String(val ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s\-_/\\]+/g, '')
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Extract trailing 3-digit roll suffix (padded and unpadded) from a normalized enrollment.
 * E.g. "BT26CSE061" -> { padded: "061", unpadded: "61", num: 61 }
 *      "061" -> { padded: "061", unpadded: "61", num: 61 }
 *      "61" -> { padded: "061", unpadded: "61", num: 61 }
 */
export function extractShortRoll(enrollment) {
  const norm = normalizeEnrollment(enrollment);
  if (!norm) return { padded: '', unpadded: '', num: null };

  const trailingDigits = norm.match(/(\d+)$/);
  if (!trailingDigits) return { padded: '', unpadded: '', num: null };

  const digits = trailingDigits[1];
  const lastThree = digits.length >= 3 ? digits.slice(-3) : digits.padStart(3, '0');
  const num = parseInt(lastThree, 10);
  if (!Number.isFinite(num)) return { padded: '', unpadded: '', num: null };

  return {
    padded: String(num).padStart(3, '0'),
    unpadded: String(num),
    num,
  };
}

/**
 * Tokenize a student name cleanly for cross-checking against matched sheet rows.
 */
function tokenizeName(name) {
  return String(name ?? '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !['mr', 'ms', 'miss', 'dr', 'kumar', 'kumari'].includes(tok));
}

/**
 * Score how well matchedName matches profileName (0.0 to 1.0).
 * Returns { score, mismatch, comparable }.
 */
export function compareStudentNames(profileName, matchedName) {
  const pTokens = tokenizeName(profileName);
  const mTokens = tokenizeName(matchedName);

  if (pTokens.length === 0 || mTokens.length === 0) {
    return { score: 0.5, mismatch: false, comparable: false };
  }

  let exactHits = 0;
  let prefixHits = 0;

  for (const pt of pTokens) {
    if (mTokens.includes(pt)) {
      exactHits += 1;
    } else if (
      mTokens.some(
        (mt) =>
          (pt.length >= 3 && mt.startsWith(pt.slice(0, 3))) ||
          (mt.length >= 3 && pt.startsWith(mt.slice(0, 3)))
      )
    ) {
      prefixHits += 1;
    }
  }

  const score = Math.min(1, (exactHits + prefixHits * 0.6) / Math.min(pTokens.length, mTokens.length));
  const mismatch = exactHits === 0 && prefixHits === 0;
  return { score, mismatch, comparable: true };
}

/**
 * Check whether a single cell token strictly matches the target full enrollment (Tier 1)
 * or strictly matches the branch-wise 3-digit roll suffix (Tier 2).
 * Rejects partial substrings like "161", "0610", "2026-06-01", or class counts.
 */
export function matchRollCell(cellVal, targetEnrollment, { allowShortRoll = true } = {}) {
  const raw = String(cellVal ?? '').trim();
  if (!raw) return null;

  const normTarget = normalizeEnrollment(targetEnrollment);
  if (!normTarget) return null;

  const normCell = normalizeEnrollment(raw);
  if (!normCell) return null;

  // Tier 1: Exact full enrollment match (e.g., BT26CSE061)
  if (normTarget.length >= 6 && normCell === normTarget) {
    return { tier: 1, matchType: 'exact_full', matchedRoll: normCell };
  }

  // Also check if cell contains exact full enrollment as a standalone token (e.g. "BT26CSE061 (A)")
  if (normTarget.length >= 6 && raw.length <= 40) {
    const tokens = raw
      .toUpperCase()
      .split(/[\s,;|()]+/)
      .map(normalizeEnrollment)
      .filter(Boolean);
    if (tokens.includes(normTarget)) {
      return { tier: 1, matchType: 'exact_full', matchedRoll: normTarget };
    }
  }

  if (!allowShortRoll) return null;

  // Tier 2: Branch-wise 3-digit / unpadded roll number ONLY when the entire cell is a pure roll token
  const short = extractShortRoll(normTarget);
  if (!short.padded) return null;

  // Strictly reject dates, percentages, decimals, or longer numeric strings
  if (/[/:\-.%]/.test(raw)) return null;
  if (!/^\d{1,3}$/.test(normCell)) return null;

  if (normCell === short.padded || normCell === short.unpadded) {
    return { tier: 2, matchType: 'short_roll', matchedRoll: raw.trim() };
  }

  // Edge case: cell has "0061" or "061" vs target "061" — only match if integer equals AND <= 3 significant digits
  const cellDigitsStripped = normCell.replace(/^0+/, '') || '0';
  if (cellDigitsStripped === short.unpadded && raw.replace(/\s+/g, '').length <= 3) {
    return { tier: 2, matchType: 'short_roll', matchedRoll: raw.trim() };
  }

  return null;
}

/**
 * Check a PDF/text visual row string for enrollment or start-of-row ID token matches.
 * Prevents matching "061" inside "161", "0610", dates, or trailing attended/held counts.
 */
export function matchRollInTextRow(rowText, targetEnrollment, { rollTokenCount = 2 } = {}) {
  const raw = String(rowText ?? '').trim();
  if (!raw) return null;

  const normTarget = normalizeEnrollment(targetEnrollment);
  if (!normTarget) return null;

  // Split by pipe column separator first if present, else whitespace
  const segments = raw.includes('|')
    ? raw
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean)
    : raw.split(/\s+/).filter(Boolean);

  if (segments.length === 0) return null;

  // Tier 1: Scan all segments for exact full enrollment token (BT26CSE061)
  if (normTarget.length >= 6) {
    for (let i = 0; i < Math.min(segments.length, 4); i += 1) {
      const hit = matchRollCell(segments[i], normTarget, { allowShortRoll: false });
      if (hit) {
        return {
          ...hit,
          rollIndex: i,
          segments,
        };
      }
      // Check whitespace sub-tokens inside the first few pipe cells (e.g. "1 BT26CSE061")
      const subTokens = segments[i].split(/\s+/).filter(Boolean);
      for (const st of subTokens) {
        const subHit = matchRollCell(st, normTarget, { allowShortRoll: false });
        if (subHit) {
          return {
            ...subHit,
            rollIndex: i,
            segments,
          };
        }
      }
    }
  }

  // Tier 2: Check strictly start-of-row ID token positions (index 0..rollTokenCount-1)
  const short = extractShortRoll(normTarget);
  if (!short.padded) return null;

  const maxPos = Math.min(segments.length, Math.max(1, rollTokenCount));
  for (let i = 0; i < maxPos; i += 1) {
    const seg = segments[i];
    // Reject segments that look like a student name + count or date
    if (/[a-zA-Z]{2,}/.test(seg)) continue;

    const hit = matchRollCell(seg, normTarget, { allowShortRoll: true });
    if (hit) {
      return {
        ...hit,
        rollIndex: i,
        segments,
      };
    }

    // Handle leading "SrNo Roll" stuck in one space-separated column before pipe
    const subTokens = seg.split(/\s+/).filter(Boolean);
    if (subTokens.length <= 2) {
      for (const st of subTokens) {
        if (/[a-zA-Z]{2,}/.test(st)) continue;
        const subHit = matchRollCell(st, normTarget, { allowShortRoll: true });
        if (subHit) {
          return {
            ...subHit,
            rollIndex: i,
            segments,
          };
        }
      }
    }
  }

  return null;
}

/**
 * Given candidate rows `{ matchedRoll, matchedName, ... }` and the target enrollment,
 * enforce Tier 1 precedence over Tier 2, attach name cross-check metadata, and cap to 5 rows.
 */
export function resolveEnrollmentCandidates(rawMatches = [], profileName = '', maxCandidates = 5) {
  if (!Array.isArray(rawMatches) || rawMatches.length === 0) {
    return { matched: false, ambiguous: false, candidates: [] };
  }

  const tier1 = rawMatches.filter((m) => m.tier === 1);
  const prioritized = tier1.length > 0 ? tier1 : rawMatches.filter((m) => m.tier === 2);
  const pool = prioritized.length > 0 ? prioritized : rawMatches;

  const enriched = pool.map((m) => {
    const nameCheck = compareStudentNames(profileName, m.matchedName || '');
    return {
      ...m,
      nameMatchScore: nameCheck.score,
      nameMismatch: nameCheck.mismatch,
      nameComparable: nameCheck.comparable,
    };
  });

  // Sort exact full hits & best name cross-checks first
  enriched.sort((a, b) => {
    if ((a.tier || 2) !== (b.tier || 2)) return (a.tier || 2) - (b.tier || 2);
    return (b.nameMatchScore || 0) - (a.nameMatchScore || 0);
  });

  const limited = enriched.slice(0, Math.max(1, maxCandidates));
  return {
    matched: limited.length > 0,
    ambiguous: limited.length > 1,
    candidates: limited,
  };
}
