/**
 * UI-only display helpers — never mutate stored Firestore documents.
 */

/**
 * Strip redundant trailing component-type suffixes like "(Lecture)", "(Tutorial)",
 * "(Lab)", "(Practical)", "(Theory)", or trailing " Lab" / " Tutorial" / " Lecture"
 * when a component badge is already shown right above or beside the title.
 */
export function stripTrailingTypeSuffix(name) {
  const raw = String(name || '').trim();
  if (!raw) return '';
  const cleaned = raw
    .replace(/\s*\((?:lecture|lectures|lec|tutorial|tutorials|tut|lab|labs|practical|practicals|theory|l|p|t)\)\s*$/i, '')
    .replace(/\s*[-–—]\s*(?:lecture|tutorial|lab|practical|theory)\s*$/i, '')
    .replace(/\s+(?:lecture|tutorial|lab|practical)\s*$/i, '')
    .trim();
  return cleaned || raw;
}

/**
 * Strip inline Markdown markers (**bold**, *italic*, __underline__, `code`)
 * and decorative emoji clutter for single-line announcement banners.
 */
export function stripInlineMarkdown(text) {
  return String(text || '')
    .replace(/\r?\n+/g, ' · ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/(?:\s*·\s*){2,}/g, ' · ')
    .replace(/\s+/g, ' ')
    .replace(/^(?:·\s*)+|(?:\s*·)+$/g, '')
    .trim();
}
