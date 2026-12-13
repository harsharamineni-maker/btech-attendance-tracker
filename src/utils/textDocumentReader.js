import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const SCANNED_PDF_NOTICE =
  'This PDF appears to be a scanned image without selectable text. Right now the importer is tuned for text files (.txt, .csv, .md), pasted text, or digital PDFs — copy/paste the text or upload a text-based file.';

const TEXT_EXTENSIONS = /\.(txt|md|csv|tsv|json)$/i;
const PDF_EXTENSION = /\.pdf$/i;

export function isSupportedTextOrPdfFile(file) {
  if (!file) return false;
  const name = String(file.name || '').toLowerCase();
  const type = String(file.type || '').toLowerCase();
  return (
    type === 'application/pdf' ||
    type.startsWith('text/') ||
    type === 'application/json' ||
    type === 'application/csv' ||
    PDF_EXTENSION.test(name) ||
    TEXT_EXTENSIONS.test(name)
  );
}

/**
 * Normalize raw UTF-8 text: convert CRLF/CR to LF and collapse excessive blank lines
 * while preserving tabs, pipes, commas, and spacing within lines.
 */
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

  // Sort top-to-bottom (descending Y), then left-to-right (ascending X)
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

  // Re-sort rows strictly descending by final avgY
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

/**
 * Evaluate whether extracted PDF pages lack a real selectable text layer (scanned PDF).
 */
export function evaluateScannedPdf(pages = []) {
  if (!Array.isArray(pages) || pages.length === 0) return true;
  const totalMeaningful = pages.reduce((sum, p) => sum + (p.meaningfulChars || 0), 0);
  const avgPerPage = totalMeaningful / pages.length;
  if (avgPerPage < 40) return true;

  // Guard against CamScanner-only watermark pages or single-character garbage
  const combined = pages.map((p) => p.text || '').join('\n');
  const strippedScanner = combined
    .replace(/scanned\s+(?:with|by)\s+camscanner/gi, '')
    .replace(/\s+/g, '');
  if (strippedScanner.length < 40) return true;

  const usablePages = pages.filter((p) => (p.meaningfulChars || 0) >= 40).length;
  return usablePages === 0;
}

async function readPdfFileAsStructuredText(file) {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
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
  const isScannedPdf = evaluateScannedPdf(pages);

  return {
    kind: 'pdf',
    fileName: file.name || 'document.pdf',
    text: fullText,
    totalPages,
    pages,
    isScannedPdf,
    scannedMessage: isScannedPdf ? SCANNED_PDF_NOTICE : null,
    charCount: fullText.length,
    meaningfulChars: countMeaningfulChars(fullText),
  };
}

/**
 * Universal Text & Digital-PDF Document Reader.
 * Handles pasted strings, .txt, .md, .csv, .tsv, .json, and text-selectable .pdf files.
 */
export async function readTextSource(fileOrString, { label = 'Pasted Text' } = {}) {
  if (typeof fileOrString === 'string') {
    const text = normalizePlainText(fileOrString);
    const meaningfulChars = countMeaningfulChars(text);
    return {
      kind: 'pasted',
      fileName: label,
      text,
      totalPages: 1,
      pages: [{ pageNumber: 1, text, meaningfulChars }],
      isScannedPdf: false,
      scannedMessage: null,
      charCount: text.length,
      meaningfulChars,
    };
  }

  const file = fileOrString;
  if (!file || typeof file.text !== 'function') {
    throw new Error('Unsupported document input. Provide a file or pasted text.');
  }

  const name = String(file.name || '').toLowerCase();
  const type = String(file.type || '').toLowerCase();

  if (type === 'application/pdf' || PDF_EXTENSION.test(name)) {
    return readPdfFileAsStructuredText(file);
  }

  if (!isSupportedTextOrPdfFile(file)) {
    throw new Error(
      'Unsupported file format. Upload a .txt, .md, .csv, .tsv, or digital .pdf file, or paste your schedule text directly.'
    );
  }

  const rawText = await file.text();
  const text = normalizePlainText(rawText);
  const meaningfulChars = countMeaningfulChars(text);

  return {
    kind: 'text',
    fileName: file.name || 'schedule.txt',
    text,
    totalPages: 1,
    pages: [{ pageNumber: 1, text, meaningfulChars }],
    isScannedPdf: false,
    scannedMessage: null,
    charCount: text.length,
    meaningfulChars,
  };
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
