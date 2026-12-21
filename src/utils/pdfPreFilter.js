/**
 * src/utils/pdfPreFilter.js
 *
 * Step A: Local PDF Page & Row Pre-Filter using lazy `await import('pdfjs-dist')`.
 *   - Extracts positioned text items grouped into visual rows by Y-coordinate.
 *   - Tries 100% offline local parsing first when table columns align cleanly.
 *   - Falls back to sending ONLY table header rows + matched row(s) with ±2 neighbor rows
 *     (~20-30 lines) to `/api/parse-prof-sheet` — NEVER dumping full multi-page class rosters.
 *   - Downscales image uploads on an offscreen canvas (max width ~1800px, JPEG quality ~0.82).
 */
import { getTodayLocal } from './dateUtils.js';
import {
  extractShortRoll,
  matchRollInTextRow,
  resolveEnrollmentCandidates,
} from './enrollmentMatcher.js';
import { parseAttendanceRows, parseSheetDateToken } from './profSheetParser.js';

let cachedPdfjs = null;

async function loadPdfjs() {
  if (cachedPdfjs) return cachedPdfjs;
  const [pdfjsLib, workerMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  if (pdfjsLib?.GlobalWorkerOptions && workerMod?.default) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
  }
  cachedPdfjs = pdfjsLib;
  return pdfjsLib;
}

/**
 * Group pdfjs textContent items into visual rows by Y-coordinate, inserting " | " across column gaps.
 */
export function groupPdfItemsIntoRows(items = [], { yTolerance = 5, colGapThreshold = 14 } = {}) {
  const positioned = (Array.isArray(items) ? items : [])
    .map((item) => {
      const str = String(item?.str ?? '').replace(/\s+/g, ' ').trim();
      if (!str) return null;
      const x = Number(item?.transform?.[4] ?? item?.x ?? 0);
      const y = Number(item?.transform?.[5] ?? item?.y ?? 0);
      const width = Math.max(0, Number(item?.width ?? 0));
      return { str, x, y, width };
    })
    .filter(Boolean);

  if (positioned.length === 0) return [];

  positioned.sort((a, b) => {
    if (Math.abs(b.y - a.y) > yTolerance) return b.y - a.y;
    return a.x - b.x;
  });

  const rows = [];
  for (const item of positioned) {
    let target = null;
    for (let r = rows.length - 1; r >= 0; r -= 1) {
      if (Math.abs(rows[r].avgY - item.y) <= yTolerance) {
        target = rows[r];
        break;
      }
      if (rows[r].avgY - item.y > yTolerance * 2) break;
    }
    if (target) {
      const n = target.items.length;
      target.avgY = (target.avgY * n + item.y) / (n + 1);
      target.items.push(item);
    } else {
      rows.push({ avgY: item.y, items: [item] });
    }
  }

  rows.sort((a, b) => b.avgY - a.avgY);
  return rows.map((row) => {
    row.items.sort((a, b) => a.x - b.x);
    let cells = [];
    let currentCell = '';
    for (let i = 0; i < row.items.length; i += 1) {
      const curr = row.items[i];
      if (i === 0) {
        currentCell = curr.str;
        continue;
      }
      const prev = row.items[i - 1];
      const gap = curr.x - (prev.x + prev.width);
      if (gap > colGapThreshold) {
        cells.push(currentCell.trim());
        currentCell = curr.str;
      } else {
        currentCell += ` ${curr.str}`;
      }
    }
    if (currentCell.trim()) cells.push(currentCell.trim());
    return {
      text: cells.join(' | '),
      cells,
    };
  });
}

function isHeaderLikeRow(rowText) {
  const lower = String(rowText || '').toLowerCase();
  return /\b(roll|enroll|enrol|enrollment|student|name|attended|present|total|held|conducted|%)\b/i.test(
    lower
  );
}

/**
 * Pure multi-page PDF pre-filter helper (easily unit-testable with fixture pages).
 * Isolates header rows + matching row(s) with ±2 neighbor rows, discarding all other pages/students.
 */
export function preFilterPdfPages({
  pages = [], // [{ pageNumber, rows: [{ text, cells }] }]
  enrollmentNumber = '',
  studentName = '',
  fileName = '',
  todayIso = getTodayLocal(),
} = {}) {
  const fallbackYear = Number(String(todayIso).slice(0, 4)) || new Date().getFullYear();
  const totalMeaningfulChars = pages.reduce(
    (sum, p) =>
      sum +
      (p.rows || []).reduce(
        (rs, r) => rs + String(r?.text || '').replace(/\s+/g, '').length,
        0
      ),
    0
  );

  if (totalMeaningfulChars < 40) {
    return {
      isScanned: true,
      hasSelectableText: false,
      localParsed: null,
      textSnippet: '',
      matchedPages: [],
      extractedDates: [],
    };
  }

  // Collect header candidates from Page 1 (top rows up to table header)
  const firstPageRows = pages[0]?.rows || [];
  let tableHeaderIdx = firstPageRows.findIndex((r) => isHeaderLikeRow(r.text));
  if (tableHeaderIdx === -1) tableHeaderIdx = Math.min(3, Math.max(0, firstPageRows.length - 1));
  const globalHeaderLines = firstPageRows
    .slice(0, Math.min(firstPageRows.length, tableHeaderIdx + 1))
    .map((r) => r.text);

  const detectedSubjectHints = firstPageRows
    .slice(0, Math.max(1, tableHeaderIdx + 1))
    .map((r) => r.text)
    .join(' ')
    .slice(0, 240);

  // Scan every page for exact full enrollment or strict branch-wise 3-digit roll match
  const matchedPageBlocks = [];
  const extractedDatesSet = new Set();
  const matchedPages = [];
  const tier1Hits = [];
  const tier2Hits = [];

  for (const page of pages) {
    const pRows = page.rows || [];
    // Harvest any date column headers on this page
    pRows.slice(0, 12).forEach((r) => {
      (r.cells || []).forEach((cell) => {
        const dt = parseSheetDateToken(cell, fallbackYear);
        if (dt) extractedDatesSet.add(dt);
      });
    });

    const pageHits = [];
    for (let rIdx = 0; rIdx < pRows.length; rIdx += 1) {
      const hit = matchRollInTextRow(pRows[rIdx].text, enrollmentNumber, { rollTokenCount: 2 });
      if (hit) {
        pageHits.push({ rIdx, hit });
        if (hit.tier === 1) tier1Hits.push({ pageNumber: page.pageNumber, rIdx, row: pRows[rIdx] });
        else tier2Hits.push({ pageNumber: page.pageNumber, rIdx, row: pRows[rIdx] });
      }
    }

    if (pageHits.length > 0) {
      matchedPages.push(page.pageNumber);
      const localHeaderIdx = pRows.findIndex((r) => isHeaderLikeRow(r.text));
      const localHeaders =
        localHeaderIdx >= 0
          ? pRows.slice(Math.max(0, localHeaderIdx - 1), localHeaderIdx + 1).map((r) => r.text)
          : [];

      // Keep only ±2 neighbor rows around matched row(s)
      const keepIndices = new Set();
      pageHits.forEach(({ rIdx }) => {
        for (let d = -2; d <= 2; d += 1) {
          const targetIdx = rIdx + d;
          if (targetIdx >= 0 && targetIdx < pRows.length) keepIndices.add(targetIdx);
        }
      });

      const neighborLines = [...keepIndices]
        .sort((a, b) => a - b)
        .map((idx) => pRows[idx].text);

      matchedPageBlocks.push({
        pageNumber: page.pageNumber,
        localHeaders,
        neighborLines,
      });
    }
  }

  // Enforce Tier 1 precedence when building the compact snippet too
  const activeHits = tier1Hits.length > 0 ? tier1Hits : tier2Hits;
  const activePageSet = new Set(activeHits.map((h) => h.pageNumber));
  const filteredBlocks = matchedPageBlocks.filter((b) => activePageSet.has(b.pageNumber));

  const snippetLines = [...new Set(globalHeaderLines)];
  filteredBlocks.forEach((b) => {
    snippetLines.push(`--- PAGE ${b.pageNumber} ---`);
    b.localHeaders.forEach((h) => {
      if (!snippetLines.includes(h)) snippetLines.push(h);
    });
    b.neighborLines.forEach((line) => snippetLines.push(line));
  });

  const textSnippet = snippetLines.slice(0, 40).join('\n');
  const extractedDates = [...extractedDatesSet].sort();

  // Attempt 100% offline local parse FIRST using the table header + matched page rows
  let localParsed = null;
  if (filteredBlocks.length > 0) {
    const headerRowCandidate =
      firstPageRows[tableHeaderIdx]?.cells || [];
    const candidateRowsMatrix = [
      ...firstPageRows.slice(0, tableHeaderIdx).map((r) => r.cells),
      headerRowCandidate,
      ...activeHits.map((h) => h.row.cells),
    ];

    const offlineAttempt = parseAttendanceRows({
      rows: candidateRowsMatrix,
      enrollmentNumber,
      studentName,
      fileName,
      todayIso,
    });

    if (offlineAttempt.ok && offlineAttempt.candidates.length > 0) {
      localParsed = {
        ...offlineAttempt,
        sourceMode: 'offline_pdf',
        extractedDates:
          offlineAttempt.extractedDates.length > 0
            ? offlineAttempt.extractedDates
            : extractedDates,
        detectedSubjectHints: offlineAttempt.detectedSubjectHints || detectedSubjectHints,
      };
    }
  }

  // Also check if a single matched row had clear unambiguous trailing counts even if headers shifted
  if (!localParsed && activeHits.length > 0) {
    const fallbackMatches = [];
    for (const h of activeHits) {
      const cells = h.row.cells || [];
      const rowHit = matchRollInTextRow(h.row.text, enrollmentNumber, { rollTokenCount: 2 });
      if (!rowHit) continue;
      // Extract name + trailing integer pair if present (attended <= held <= 300)
      const numericCells = [];
      let nameParts = [];
      cells.forEach((cell, idx) => {
        if (idx <= rowHit.rollIndex) return;
        const clean = String(cell || '').trim();
        if (/^\d{1,3}$/.test(clean)) {
          numericCells.push(Number(clean));
        } else if (/[A-Za-z]{2,}/.test(clean) && !/%/.test(clean) && numericCells.length === 0) {
          nameParts.push(clean);
        }
      });
      if (numericCells.length >= 2) {
        const lastTwoA = numericCells[numericCells.length - 2];
        const lastTwoB = numericCells[numericCells.length - 1];
        if (lastTwoA <= lastTwoB && lastTwoB > 0 && lastTwoB <= 300) {
          fallbackMatches.push({
            tier: rowHit.tier,
            matchType: rowHit.matchType,
            matchedRoll: rowHit.matchedRoll || extractShortRoll(enrollmentNumber).padded,
            matchedName: nameParts.join(' ').trim(),
            attended: lastTwoA,
            held: lastTwoB,
          });
        }
      }
    }
    if (fallbackMatches.length > 0) {
      const resolved = resolveEnrollmentCandidates(fallbackMatches, studentName, 5);
      if (resolved.matched) {
        localParsed = {
          ok: true,
          matched: true,
          ambiguous: resolved.ambiguous,
          candidates: resolved.candidates,
          asOfDate:
            extractedDates.length > 0 ? extractedDates[extractedDates.length - 1] : todayIso,
          extractedDates,
          detectedSubjectText: '',
          detectedSubjectHints,
          confidence: resolved.ambiguous ? 'medium' : resolved.candidates[0]?.tier === 1 ? 'high' : 'medium',
          sourceMode: 'offline_pdf',
        };
      }
    }
  }

  return {
    isScanned: false,
    hasSelectableText: true,
    localParsed,
    textSnippet,
    matchedPages: [...activePageSet],
    extractedDates,
    detectedSubjectHints,
  };
}

/**
 * Extract pages via lazy-loaded `pdfjs-dist` and run local pre-filtering.
 */
export async function analyzePdfFile(
  file,
  { enrollmentNumber = '', studentName = '', todayIso = getTodayLocal() } = {}
) {
  const pdfjsLib = await loadPdfjs();
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
  const pages = [];

  for (let pageNumber = 1; pageNumber <= (pdf.numPages || 0); pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const rows = groupPdfItemsIntoRows(content?.items || []);
    pages.push({ pageNumber, rows });
  }

  return preFilterPdfPages({
    pages,
    enrollmentNumber,
    studentName,
    fileName: file.name || '',
    todayIso,
  });
}

/**
 * Downscale an uploaded image on an offscreen `<canvas>` (max width 1800px, JPEG quality 0.82)
 * so payloads stay well beneath Vercel's 4.5 MB request limit.
 */
export async function downscaleImageToBase64(file, { maxWidth = 1800, quality = 0.82 } = {}) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    const parts = dataUrl.split(',');
    return { mimeType: file.type || 'image/jpeg', base64Data: parts[1] || '' };
  }

  const img = await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not decode image.'));
    image.src = dataUrl;
  });

  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const outUrl = canvas.toDataURL('image/jpeg', quality);
  return {
    mimeType: 'image/jpeg',
    base64Data: outUrl.split(',')[1] || '',
  };
}

/**
 * Convert a File (e.g. scanned PDF <= 4 MB) to base64 safely in chunks.
 */
export async function fileToBase64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
