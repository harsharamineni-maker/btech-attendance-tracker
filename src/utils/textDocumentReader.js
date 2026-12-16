import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  encodeSelectedPagesForVision,
  prepareTimetableUpload,
} from './pdfTimetableDetector';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const SCANNED_PDF_NOTICE =
  'This PDF appears to be a scanned or flattened document without selectable text. Routing through Native PDF / Vision pipeline automatically.';

const TEXT_EXTENSIONS = /\.(txt|md|csv|tsv|json)$/i;
const IMAGE_EXTENSIONS = /\.(png|jpe?g|webp)$/i;
const PDF_EXTENSION = /\.pdf$/i;

const DEFAULT_NATIVE_PDF_LIMIT = 3.0 * 1024 * 1024;
const LARGE_NATIVE_PDF_LIMIT = 12.0 * 1024 * 1024;

export const IMAGE_FALLBACK_MAX_DIM = 1450;
export const IMAGE_FALLBACK_QUALITY = 0.78;

export function getNativePdfSizeLimit() {
  const isLarge =
    typeof import.meta !== 'undefined' &&
    import.meta.env?.VITE_VERCEL_LARGE_BODY === 'true';
  return isLarge ? LARGE_NATIVE_PDF_LIMIT : DEFAULT_NATIVE_PDF_LIMIT;
}

export function isSupportedTextOrPdfFile(file) {
  return isSupportedImportFile(file);
}

export function isSupportedImportFile(file) {
  if (!file) return false;
  const name = String(file.name || '').toLowerCase();
  const type = String(file.type || '').toLowerCase();
  return (
    type === 'application/pdf' ||
    type.startsWith('text/') ||
    type.startsWith('image/') ||
    type === 'application/json' ||
    type === 'application/csv' ||
    PDF_EXTENSION.test(name) ||
    TEXT_EXTENSIONS.test(name) ||
    IMAGE_EXTENSIONS.test(name)
  );
}

export function isImageFile(file) {
  if (!file) return false;
  const name = String(file.name || '').toLowerCase();
  const type = String(file.type || '').toLowerCase();
  return type.startsWith('image/') || IMAGE_EXTENSIONS.test(name);
}

export function normalizePlainText(raw) {
  return String(raw || '')
    .replace(/\uFEFF/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Coordinate-aware PDF table & row reconstruction:
 * 1. Extracts items with (str, x, y, width).
 * 2. Clusters items into visual rows by y within yTolerance (~5px), sorted top-to-bottom.
 * 3. Sorts tokens left-to-right within each row and inserts " | " when horizontal gap > colGapThreshold (~14px).
 */
export function reconstructRowsFromPdfItems(
  items = [],
  { yTolerance = 5, colGapThreshold = 14 } = {}
) {
  const positioned = (Array.isArray(items) ? items : [])
    .map((item) => {
      const str = String(item?.str ?? '');
      if (!str.trim()) return null;
      const x = Number(item?.transform?.[4] ?? item?.x ?? 0);
      const y = Number(item?.transform?.[5] ?? item?.y ?? 0);
      const width = Math.max(0, Number(item?.width ?? 0));
      return { str: str.replace(/\s+/g, ' ').trim(), x, y, width };
    })
    .filter(Boolean);

  if (positioned.length === 0) return [];

  positioned.sort((a, b) => {
    if (Math.abs(b.y - a.y) > yTolerance) return b.y - a.y;
    return a.x - b.x;
  });

  const rows = [];
  for (const item of positioned) {
    let targetRow = null;
    for (let r = rows.length - 1; r >= 0; r -= 1) {
      if (Math.abs(rows[r].avgY - item.y) <= yTolerance) {
        targetRow = rows[r];
        break;
      }
      if (rows[r].avgY - item.y > yTolerance * 2) break;
    }

    if (targetRow) {
      const count = targetRow.items.length;
      targetRow.avgY = (targetRow.avgY * count + item.y) / (count + 1);
      targetRow.items.push(item);
    } else {
      rows.push({ avgY: item.y, items: [item] });
    }
  }

  rows.sort((a, b) => b.avgY - a.avgY);

  return rows.map((row) => {
    row.items.sort((a, b) => a.x - b.x);
    let line = '';
    for (let i = 0; i < row.items.length; i += 1) {
      const curr = row.items[i];
      if (i === 0) {
        line = curr.str;
        continue;
      }
      const prev = row.items[i - 1];
      const gap = curr.x - (prev.x + prev.width);
      if (gap > colGapThreshold) {
        line += ` | ${curr.str}`;
      } else {
        line += ` ${curr.str}`;
      }
    }
    return line.trim();
  });
}

function countMeaningfulChars(text) {
  return String(text || '').replace(/\s+/g, '').length;
}

export function evaluateScannedPdf(pages = []) {
  if (!Array.isArray(pages) || pages.length === 0) return true;
  const totalMeaningful = pages.reduce((sum, p) => sum + (p.meaningfulChars || 0), 0);
  const avgPerPage = totalMeaningful / pages.length;
  if (avgPerPage < 40) return true;

  const combined = pages.map((p) => p.text || '').join('\n');
  const strippedScanner = combined
    .replace(/scanned\s+(?:with|by)\s+camscanner/gi, '')
    .replace(/\s+/g, '');
  if (strippedScanner.length < 40) return true;

  const usablePages = pages.filter((p) => (p.meaningfulChars || 0) >= 40).length;
  return usablePages === 0;
}

export function hasCalendarStructure(text = '') {
  const s = String(text || '');
  const hasMonth =
    /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i.test(
      s
    );
  const hasCalendarTerms =
    /\b(?:holiday|commencement|teaching|instruction|semester|mid-?sem|end-?sem|saturday|academic\s*calendar)\b/i.test(
      s
    );
  return hasMonth && hasCalendarTerms;
}

export function bytesToBase64(uint8) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < uint8.length; i += chunkSize) {
    binary += String.fromCharCode(...uint8.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function readPdfStructuredPages(uint8Bytes) {
  const pdf = await pdfjsLib.getDocument({ data: uint8Bytes.slice() }).promise;
  const totalPages = pdf.numPages || 0;
  const pages = [];
  const pageBlocks = [];

  for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const textContent = await page.getTextContent();
    const lines = reconstructRowsFromPdfItems(textContent?.items || []);
    const pageText = normalizePlainText(lines.join('\n'));
    const meaningfulChars = countMeaningfulChars(pageText);

    pages.push({
      pageNumber,
      text: pageText,
      lines,
      meaningfulChars,
    });
    pageBlocks.push(`--- PAGE ${pageNumber} ---\n${pageText}`);
  }

  const fullText = pageBlocks.join('\n\n').trim();
  const totalMeaningful = pages.reduce((sum, p) => sum + (p.meaningfulChars || 0), 0);
  const avgCharsPerPage = totalPages > 0 ? Math.round(totalMeaningful / totalPages) : 0;

  return {
    totalPages,
    pages,
    text: fullText,
    charCount: fullText.length,
    meaningfulChars: totalMeaningful,
    avgCharsPerPage,
    isScannedPdf: evaluateScannedPdf(pages),
  };
}

/**
 * Layer 1 — Smart 3-Lane Client Document Router.
 * Routes any input (pasted string, .txt/.md/.csv/.tsv, digital .pdf, flattened/scanned .pdf, or image)
 * into Lane 1 ('text'), Lane 2 ('native_pdf'), or Lane 3 ('image_pages').
 *
 * GUARDRAIL: Timetable PDFs with avgCharsPerPage >= 40 and text files stay strictly on Lane 1 ('text').
 */
export async function prepareDocumentPayload(
  file = null,
  pastedText = '',
  kind = 'timetable',
  { nativePdfMaxBytes = getNativePdfSizeLimit() } = {}
) {
  const cleanPasted = normalizePlainText(pastedText || '');
  if (!file && !cleanPasted) {
    return null;
  }

  // Direct pasted text -> Lane 1 ('text')
  if (!file && cleanPasted) {
    const meaningfulChars = countMeaningfulChars(cleanPasted);
    return {
      lane: 'text',
      documentKind: kind,
      kind: 'pasted',
      fileName: kind === 'calendar' ? 'Pasted Academic Calendar' : 'Pasted Timetable',
      text: cleanPasted,
      totalPages: 1,
      pages: [{ pageNumber: 1, text: cleanPasted, meaningfulChars }],
      avgCharsPerPage: meaningfulChars,
      charCount: cleanPasted.length,
      meaningfulChars,
      isScannedPdf: false,
      rawSizeBytes: cleanPasted.length,
    };
  }

  const name = String(file.name || '').toLowerCase();
  const type = String(file.type || '').toLowerCase();

  if (!isSupportedImportFile(file)) {
    throw new Error(
      'Unsupported format. Use .pdf, .txt, .md, .csv, .tsv, .png, .jpg, or .webp — or paste text directly.'
    );
  }

  // Uploaded image screenshot -> Lane 3 ('image_pages')
  if (isImageFile(file)) {
    const preparedImg = await prepareTimetableUpload(file);
    const encodedPages = await encodeSelectedPagesForVision(preparedImg, [1], {
      maxDim: IMAGE_FALLBACK_MAX_DIM,
      quality: IMAGE_FALLBACK_QUALITY,
      maxPages: 1,
    });
    return {
      lane: 'image_pages',
      documentKind: kind,
      kind: 'image',
      fileName: file.name || `${kind}-screenshot.jpg`,
      totalPages: 1,
      pages: preparedImg.pages,
      encodedPages,
      avgCharsPerPage: 0,
      charCount: 0,
      meaningfulChars: 0,
      isScannedPdf: true,
      rawSizeBytes: file.size || 0,
      preparedUpload: preparedImg,
    };
  }

  // Plain text files (.txt, .md, .csv, .tsv, .json) -> Lane 1 ('text')
  if (type.startsWith('text/') || TEXT_EXTENSIONS.test(name) || type === 'application/json' || type === 'application/csv') {
    const rawText = await file.text();
    const text = normalizePlainText(rawText);
    const meaningfulChars = countMeaningfulChars(text);
    return {
      lane: 'text',
      documentKind: kind,
      kind: 'text',
      fileName: file.name || 'schedule.txt',
      text,
      totalPages: 1,
      pages: [{ pageNumber: 1, text, meaningfulChars }],
      avgCharsPerPage: meaningfulChars,
      charCount: text.length,
      meaningfulChars,
      isScannedPdf: false,
      rawSizeBytes: file.size || text.length,
    };
  }

  // PDF input: inspect selectable text metrics + file size budget
  const buffer = await file.arrayBuffer();
  const pdfBytes = new Uint8Array(buffer);
  const rawSizeBytes = pdfBytes.byteLength;
  const pdfStats = await readPdfStructuredPages(pdfBytes);
  const fitsNativePdfBudget = rawSizeBytes <= nativePdfMaxBytes;

  // Lane 1 Guardrail for Timetable: avgCharsPerPage >= 40 stays strictly on Text-First path!
  if (kind === 'timetable' && pdfStats.avgCharsPerPage >= 40) {
    const base64Fallback = fitsNativePdfBudget ? bytesToBase64(pdfBytes) : null;
    return {
      lane: 'text',
      documentKind: kind,
      kind: 'pdf',
      fileName: file.name || 'timetable.pdf',
      text: pdfStats.text,
      totalPages: pdfStats.totalPages,
      pages: pdfStats.pages,
      avgCharsPerPage: pdfStats.avgCharsPerPage,
      charCount: pdfStats.charCount,
      meaningfulChars: pdfStats.meaningfulChars,
      isScannedPdf: false,
      rawSizeBytes,
      nativePdfFallbackBase64: base64Fallback,
    };
  }

  // Calendar PDFs:
  // If >= 80 chars/page AND clear month/date/holiday structure (and not a 1-2 page color-coded calendar grid needing shaded SAT inspection),
  // use Lane 1 Text with automatic Lane 2 Native PDF retry fallback if dates/overrides are missing!
  if (kind === 'calendar') {
    const isShortGridCalendar = pdfStats.totalPages <= 2 && fitsNativePdfBudget;
    const textLooksComplete =
      pdfStats.avgCharsPerPage >= 80 && hasCalendarStructure(pdfStats.text);

    if (textLooksComplete && !isShortGridCalendar) {
      return {
        lane: 'text',
        documentKind: kind,
        kind: 'pdf',
        fileName: file.name || 'calendar.pdf',
        text: pdfStats.text,
        totalPages: pdfStats.totalPages,
        pages: pdfStats.pages,
        avgCharsPerPage: pdfStats.avgCharsPerPage,
        charCount: pdfStats.charCount,
        meaningfulChars: pdfStats.meaningfulChars,
        isScannedPdf: false,
        rawSizeBytes,
        nativePdfFallbackBase64: fitsNativePdfBudget ? bytesToBase64(pdfBytes) : null,
      };
    }

    if (fitsNativePdfBudget) {
      return {
        lane: 'native_pdf',
        documentKind: kind,
        kind: 'pdf',
        fileName: file.name || 'calendar.pdf',
        pdfBase64: bytesToBase64(pdfBytes),
        mimeType: 'application/pdf',
        text: pdfStats.avgCharsPerPage >= 40 ? pdfStats.text : '',
        totalPages: pdfStats.totalPages,
        pages: pdfStats.pages,
        avgCharsPerPage: pdfStats.avgCharsPerPage,
        charCount: pdfStats.charCount,
        meaningfulChars: pdfStats.meaningfulChars,
        isScannedPdf: pdfStats.isScannedPdf,
        rawSizeBytes,
      };
    }
  }

  // Scanned / flattened Timetable PDF (< 40 chars/page) within native PDF size limit -> Lane 2 ('native_pdf')
  if (fitsNativePdfBudget) {
    return {
      lane: 'native_pdf',
      documentKind: kind,
      kind: 'pdf',
      fileName: file.name || `${kind}.pdf`,
      pdfBase64: bytesToBase64(pdfBytes),
      mimeType: 'application/pdf',
      text: pdfStats.avgCharsPerPage >= 25 ? pdfStats.text : '',
      totalPages: pdfStats.totalPages,
      pages: pdfStats.pages,
      avgCharsPerPage: pdfStats.avgCharsPerPage,
      charCount: pdfStats.charCount,
      meaningfulChars: pdfStats.meaningfulChars,
      isScannedPdf: pdfStats.isScannedPdf,
      rawSizeBytes,
    };
  }

  // Oversized scanned PDF (> nativePdfMaxBytes) -> Lane 3 ('image_pages') compressed JPEG fallback
  const preparedUpload = await prepareTimetableUpload(file);
  const allPageNums = preparedUpload.pages.map((p) => p.pageNumber);
  const encodedPages = await encodeSelectedPagesForVision(preparedUpload, allPageNums, {
    maxDim: IMAGE_FALLBACK_MAX_DIM,
    quality: IMAGE_FALLBACK_QUALITY,
    maxPages: allPageNums.length,
  });

  return {
    lane: 'image_pages',
    documentKind: kind,
    kind: 'pdf',
    fileName: file.name || `${kind}.pdf`,
    text: pdfStats.text,
    totalPages: preparedUpload.totalPages,
    pages: preparedUpload.pages,
    encodedPages,
    avgCharsPerPage: pdfStats.avgCharsPerPage,
    charCount: pdfStats.charCount,
    meaningfulChars: pdfStats.meaningfulChars,
    isScannedPdf: true,
    rawSizeBytes,
    preparedUpload,
  };
}

/**
 * Legacy-compatible helper wrapping prepareDocumentPayload.
 */
export async function readTextSource(
  fileOrString,
  { label = 'Pasted Text', kind = 'timetable' } = {}
) {
  if (typeof fileOrString === 'string') {
    const res = await prepareDocumentPayload(null, fileOrString, kind);
    return res
      ? { ...res, fileName: label }
      : {
          lane: 'text',
          kind: 'pasted',
          fileName: label,
          text: '',
          totalPages: 1,
          pages: [{ pageNumber: 1, text: '', meaningfulChars: 0 }],
          avgCharsPerPage: 0,
          charCount: 0,
          meaningfulChars: 0,
          isScannedPdf: false,
        };
  }
  return prepareDocumentPayload(fileOrString, '', kind);
}

export function createSampleTimetableTextFile() {
  const sampleText = `SEMESTER SCHEDULE - CSE (R1)
Semester dates: 4 January 2027 - 10 May 2027

COURSE CATALOG
MALA102 - Mathematics II (Slot A)
CSLA102 - Data Structures and Program Design - I (Slot B)
CSLA103 - Discrete Mathematics (Slot C)
CSLA104 - Digital Logic Design (Slot D)
ECLA101 - Basics of Electronics Engineering (Slot E)
SAA102 - Health Info & Sports II

WEEKLY TIMETABLE - CSE (R1)
Mon | 08:00-08:55 | MALA102 Lecture
Mon | 09:00-09:55 | CSLA102 Lecture
Mon | 10:00-11:55 | CSLA103 / ECLA101 P1 / P2 (Lab)
Mon | 14:00-14:55 | CSLA104 Lecture
Mon | 17:00-17:55 | CSLA102 T1 / T2 (Tutorial)

Tue | 08:00-08:55 | CSLA103 Lecture
Tue | 09:00-09:55 | ECLA101 Lecture
Tue | 10:00-11:55 | CSLA102 P1 / P2 (Lab)
Tue | 14:00-14:55 | MALA102 T1 / T2 (Tutorial)

Wed | 08:00-08:55 | CSLA104 Lecture
Wed | 09:00-09:55 | MALA102 Lecture
Wed | 10:00-10:55 | CSLA102 Lecture
Wed | 15:00-15:55 | ECLA101 Lecture
Wed | 17:00-17:55 | CSLA104 T2 (Tutorial)

Thu | 08:00-08:55 | CSLA103 Lecture
Thu | 09:00-09:55 | CSLA104 Lecture
Thu | 10:00-11:55 | ECLA101 / CSLA103 P1 / P2 (Lab)
Thu | 14:00-14:55 | MALA102 Lecture

Fri | 08:00-08:55 | ECLA101 Lecture
Fri | 09:00-09:55 | CSLA102 Lecture
Fri | 10:00-11:55 | SAA102 P1 / P2 (Lab)
Fri | 14:00-14:55 | CSLA103 Lecture
`;
  const blob = new Blob([sampleText], { type: 'text/plain;charset=utf-8' });
  return new File([blob], 'sample-btech-timetable.txt', {
    type: 'text/plain',
  });
}
