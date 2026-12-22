/**
 * Lazy-loaded client-side multi-page PDF splitter & header branch/section guesser.
 * Zero top-level `pdfjs-dist` imports so the initial app bundle stays light and
 * Node verification suites can import heuristic helpers directly.
 */

let pdfJsPromise = null;

async function loadPdfJs() {
  if (!pdfJsPromise) {
    pdfJsPromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([pdfjs, workerMod]) => {
      const workerSrc = workerMod?.default || workerMod;
      if (pdfjs?.GlobalWorkerOptions && workerSrc) {
        pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
      }
      return pdfjs;
    });
  }
  return pdfJsPromise;
}

const BRANCH_PATTERNS = [
  { code: 'ARCH', re: /\b(?:arch(?:itecture)?|b\.?\s*arch)\b/i },
  { code: 'AID', re: /\b(?:ai\s*&\s*ds|artificial\s+intelligence|data\s+science|\baid\b)\b/i },
  { code: 'VDT', re: /\b(?:vlsi|\bvdt\b)\b/i },
  { code: 'BPT', re: /\b(?:bioprocess|\bbpt\b)\b/i },
  { code: 'MTC', re: /\b(?:mathematics\s+and\s+computing|\bmtc\b)\b/i },
  { code: 'EGP', re: /\b(?:engineering\s+physics|\begp\b)\b/i },
  { code: 'CSE', re: /\b(?:computer\s+science(?:\s+and\s+engineering)?|\bcse\b)\b/i },
  { code: 'ECE', re: /\b(?:electronics\s*(?:&|and)\s*comm(?:unication)?|\bece\b)\b/i },
  { code: 'EEE', re: /\b(?:electrical\s*(?:&|and)\s*electronics|\beee\b)\b/i },
  { code: 'MEC', re: /\b(?:mechanical(?:\s+engineering)?|\bmech\b|\bmec\b)\b/i },
  { code: 'CIV', re: /\b(?:civil(?:\s+engineering)?|\bciv\b)\b/i },
  { code: 'CME', re: /\b(?:chemical(?:\s+engineering)?|\bchem\b|\bcme\b)\b/i },
  { code: 'MME', re: /\b(?:metallurg(?:y|ical)|materials\s+engineering|\bmme\b)\b/i },
  { code: 'MIN', re: /\b(?:mining(?:\s+engineering)?|\bmin\b)\b/i },
];

/**
 * Pure regex heuristic to guess VNIT branch and section/batch label from page header text.
 * Always editable by Admin / Student in the UI.
 */
export function guessBranchAndSectionFromText(rawText = '') {
  const text = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!text) {
    return { guessedBranch: '', guessedSectionOrBatch: '' };
  }

  let guessedBranch = '';
  for (const entry of BRANCH_PATTERNS) {
    if (entry.re.test(text)) {
      guessedBranch = entry.code;
      break;
    }
  }

  let guessedSectionOrBatch = '';
  const batchMatch = text.match(/\bbatch\s*[-:]?\s*(?:b\s*)?(\d+)\b/i);
  const secMatch = text.match(/\bsection\s*[-:]?\s*([A-Z]\d?|[RSTUWXYZ][12]?)\b/i);
  const vnCodeMatch = text.match(/\(([RSTUWXYZ][12]|[A-E])\)/);
  const standaloneSecMatch = text.match(/\b([RSTUWXYZ][12])\b/);

  if (batchMatch) {
    guessedSectionOrBatch = `Batch ${batchMatch[1]}`;
  } else if (secMatch) {
    guessedSectionOrBatch = `Section ${secMatch[1].toUpperCase()}`;
  } else if (vnCodeMatch) {
    guessedSectionOrBatch = vnCodeMatch[1].toUpperCase();
  } else if (standaloneSecMatch) {
    guessedSectionOrBatch = standaloneSecMatch[1].toUpperCase();
  }

  return { guessedBranch, guessedSectionOrBatch };
}

function getTopHeaderText(textItems = []) {
  const items = (Array.isArray(textItems) ? textItems : [])
    .map((it) => ({
      str: String(it?.str ?? '').trim(),
      y: Number(it?.transform?.[5] ?? 0),
      x: Number(it?.transform?.[4] ?? 0),
    }))
    .filter((it) => it.str);
  if (items.length === 0) return '';

  // Sort top-to-bottom (higher y first in PDF coordinates), then left-to-right
  items.sort((a, b) => (Math.abs(b.y - a.y) > 6 ? b.y - a.y : a.x - b.x));
  const maxY = items[0].y;
  const minY = items[items.length - 1].y;
  const heightSpan = Math.max(1, maxY - minY);
  const topCutoff = maxY - Math.max(110, heightSpan * 0.25);

  const headerTokens = items.filter((it) => it.y >= topCutoff).slice(0, 60);
  return headerTokens.map((it) => it.str).join(' ').slice(0, 420);
}

/**
 * Inspect a PDF file client-side: returns page count, lightweight thumbnail previews (~420px wide),
 * top header text, and editable branch/section guesses.
 */
export async function inspectPdfPages(file, { thumbnailWidth = 420, maxPages = 40 } = {}) {
  if (!file) return { pageCount: 0, pages: [] };
  const pdfjs = await loadPdfJs();
  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const totalPages = Math.min(doc.numPages || 0, maxPages);
  const pages = [];

  try {
    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const thumbScale = Math.min(1.2, thumbnailWidth / Math.max(1, baseViewport.width));
      const viewport = page.getViewport({ scale: thumbScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;
      const previewDataUrl = canvas.toDataURL('image/jpeg', 0.72);

      let extractedHeaderText = '';
      try {
        const textContent = await page.getTextContent();
        extractedHeaderText = getTopHeaderText(textContent?.items);
      } catch {
        extractedHeaderText = '';
      }

      const { guessedBranch, guessedSectionOrBatch } =
        guessBranchAndSectionFromText(extractedHeaderText);

      pages.push({
        pageNumber,
        previewDataUrl,
        extractedHeaderText,
        guessedBranch,
        guessedSectionOrBatch,
      });

      canvas.width = 0;
      canvas.height = 0;
      page.cleanup?.();
    }
  } finally {
    await doc.destroy?.();
  }

  return { pageCount: doc.numPages || totalPages, pages };
}

/**
 * Render ONLY a single chosen PDF page to a high-clarity JPEG payload ready for `/api/parse-timetable`.
 * Stays well below Vercel's ~4.5 MB payload limit while preserving small lab/batch text.
 */
export async function renderSinglePdfPageForAI(
  file,
  pageNumber = 1,
  { scale = 2.0, maxDimension = 1800, quality = 0.84 } = {}
) {
  if (!file) throw new Error('PDF file is required.');
  const pdfjs = await loadPdfJs();
  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;

  try {
    const safePageNo = Math.min(Math.max(1, Number(pageNumber) || 1), doc.numPages || 1);
    const page = await doc.getPage(safePageNo);
    const baseViewport = page.getViewport({ scale: 1 });
    const longestSide = Math.max(baseViewport.width, baseViewport.height, 1);
    const effectiveScale = Math.min(scale, maxDimension / longestSide);
    const viewport = page.getViewport({ scale: Math.max(0.75, effectiveScale) });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const imageBase64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

    let extractedText = '';
    try {
      const textContent = await page.getTextContent();
      extractedText = (textContent?.items || [])
        .map((it) => String(it?.str ?? '').trim())
        .filter(Boolean)
        .join(' ')
        .slice(0, 4000);
    } catch {
      extractedText = '';
    }

    canvas.width = 0;
    canvas.height = 0;
    page.cleanup?.();

    return {
      pageNumber: safePageNo,
      mimeType: 'image/jpeg',
      dataUrl,
      imageBase64,
      extractedText,
      fileName: `${String(file.name || 'master.pdf').replace(/\.pdf$/i, '')}-p${safePageNo}.jpg`,
    };
  } finally {
    await doc.destroy?.();
  }
}
