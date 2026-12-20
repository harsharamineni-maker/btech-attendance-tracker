/**
 * src/utils/dialogueBag.js
 *
 * Persisted Fisher-Yates shuffle bag + rolling 8-line recent memory
 * stored in localStorage (with safe in-memory fallback for SSR / private tabs)
 * so companion reactions never repeat back-to-back even across reloads.
 */

import { recordRecentOpening } from './companionMemory';

export const DIALOGUE_BAGS_STORAGE_KEY = 'bunkly_dialogue_bags_v1';
export const RECENT_LINES_STORAGE_KEY = 'bunkly_recent_lines';
export const MAX_RECENT_LINES = 8;

const memoryStorageFallback = new Map();

function readStorageJson(key, fallback) {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed !== null && parsed !== undefined) return parsed;
      }
      return fallback;
    }
  } catch {
    // Fallback to in-memory store if localStorage is blocked
  }
  if (memoryStorageFallback.has(key)) {
    return memoryStorageFallback.get(key);
  }
  return fallback;
}

function writeStorageJson(key, value) {
  memoryStorageFallback.set(key, value);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Ignore quota or private-mode errors
  }
}

export function normalizeLineText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\{[^}]+\}/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function fisherYatesShuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function getRecentLines() {
  const stored = readStorageJson(RECENT_LINES_STORAGE_KEY, []);
  return Array.isArray(stored) ? stored.filter((s) => typeof s === 'string') : [];
}

export function recordRecentLine(text) {
  recordRecentOpening(text);
  const norm = normalizeLineText(text);
  if (!norm) return getRecentLines();
  const prev = getRecentLines().filter((line) => line !== norm);
  const next = [...prev, norm].slice(-MAX_RECENT_LINES);
  writeStorageJson(RECENT_LINES_STORAGE_KEY, next);
  return next;
}

export function isRecentlyShownLine(text, recentList = null) {
  const norm = normalizeLineText(text);
  if (!norm) return false;
  const recent = Array.isArray(recentList) ? recentList : getRecentLines();
  return recent.includes(norm);
}

function defaultGetId(item, index) {
  if (item && (typeof item === 'string' || typeof item === 'number')) {
    return `${index}:${String(item).slice(0, 40)}`;
  }
  if (item && item.id !== undefined && item.id !== null) {
    return String(item.id);
  }
  const snippet = String(
    item?.title || item?.copy || item?.text || item?.prompt || item?.opening || ''
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 44);
  return `${index}:${snippet}`;
}

export function getDialogueBagSnapshot(bagKey) {
  const allBags = readStorageJson(DIALOGUE_BAGS_STORAGE_KEY, {});
  const bag = allBags && typeof allBags === 'object' ? allBags[bagKey] : null;
  if (!bag || typeof bag !== 'object') {
    return { remainingIds: [], lastId: null };
  }
  return {
    remainingIds: Array.isArray(bag.remainingIds) ? [...bag.remainingIds] : [],
    lastId: typeof bag.lastId === 'string' ? bag.lastId : null,
  };
}

export function clearDialogueBags(prefix = null) {
  if (!prefix) {
    writeStorageJson(DIALOGUE_BAGS_STORAGE_KEY, {});
    return;
  }
  const allBags = readStorageJson(DIALOGUE_BAGS_STORAGE_KEY, {});
  if (!allBags || typeof allBags !== 'object') return;
  const next = {};
  Object.keys(allBags).forEach((key) => {
    if (!key.startsWith(prefix)) {
      next[key] = allBags[key];
    }
  });
  writeStorageJson(DIALOGUE_BAGS_STORAGE_KEY, next);
}

/**
 * Draw one item from a persisted Fisher-Yates shuffle bag.
 * Guarantees no back-to-back repeat across reshuffles and avoids recent lines when possible.
 */
export function drawFromBag(
  bagKey,
  items,
  { getId = defaultGetId, getText = null, avoidRecent = true, recordShown = true } = {}
) {
  if (!Array.isArray(items) || items.length === 0) return null;
  if (items.length === 1) {
    const onlyItem = items[0];
    const onlyId = String(getId(onlyItem, 0));
    const allBags = readStorageJson(DIALOGUE_BAGS_STORAGE_KEY, {});
    const safeBags = allBags && typeof allBags === 'object' && !Array.isArray(allBags) ? allBags : {};
    safeBags[bagKey] = { remainingIds: [], lastId: onlyId };
    writeStorageJson(DIALOGUE_BAGS_STORAGE_KEY, safeBags);
    if (recordShown && typeof getText === 'function') {
      recordRecentLine(getText(onlyItem));
    }
    return onlyItem;
  }

  const validIds = [];
  const itemById = new Map();
  items.forEach((item, idx) => {
    const id = String(getId(item, idx));
    if (!itemById.has(id)) {
      validIds.push(id);
      itemById.set(id, item);
    }
  });

  if (validIds.length === 0) return items[0];

  const allBags = readStorageJson(DIALOGUE_BAGS_STORAGE_KEY, {});
  const safeBags = allBags && typeof allBags === 'object' && !Array.isArray(allBags) ? { ...allBags } : {};
  const existing = safeBags[bagKey] && typeof safeBags[bagKey] === 'object' ? safeBags[bagKey] : {};

  const lastId = typeof existing.lastId === 'string' ? existing.lastId : null;
  const seenInFilter = new Set();
  let remainingIds = Array.isArray(existing.remainingIds)
    ? existing.remainingIds
        .map((id) => String(id))
        .filter((id) => {
          if (!itemById.has(id) || seenInFilter.has(id)) return false;
          seenInFilter.add(id);
          return true;
        })
    : [];

  if (remainingIds.length === 0) {
    remainingIds = fisherYatesShuffle(validIds);
    // Prevent back-to-back repeats across reshuffles
    if (lastId && remainingIds.length > 1 && remainingIds[0] === lastId) {
      const swapIdx = 1 + Math.floor(Math.random() * (remainingIds.length - 1));
      const tmp = remainingIds[0];
      remainingIds[0] = remainingIds[swapIdx];
      remainingIds[swapIdx] = tmp;
    }
  } else if (lastId && remainingIds.length > 1 && remainingIds[0] === lastId) {
    // Also protect against stale persisted bag state whose head happens to equal lastId
    const swapIdx = 1 + Math.floor(Math.random() * (remainingIds.length - 1));
    const tmp = remainingIds[0];
    remainingIds[0] = remainingIds[swapIdx];
    remainingIds[swapIdx] = tmp;
  }

  // Avoid echoing any of the last 8 shown lines if an unshown candidate exists in remainingIds
  if (avoidRecent && typeof getText === 'function' && remainingIds.length > 1) {
    const recent = getRecentLines();
    if (recent.length > 0 && isRecentlyShownLine(getText(itemById.get(remainingIds[0])), recent)) {
      const freshIdx = remainingIds.findIndex((candidateId, i) => {
        if (i === 0 || candidateId === lastId) return false;
        return !isRecentlyShownLine(getText(itemById.get(candidateId)), recent);
      });
      if (freshIdx > 0) {
        const tmp = remainingIds[0];
        remainingIds[0] = remainingIds[freshIdx];
        remainingIds[freshIdx] = tmp;
      }
    }
  }

  const chosenId = remainingIds.shift();
  const chosenItem = itemById.get(chosenId) || items[0];

  safeBags[bagKey] = {
    remainingIds,
    lastId: chosenId,
  };
  writeStorageJson(DIALOGUE_BAGS_STORAGE_KEY, safeBags);

  if (recordShown) {
    const shownText =
      typeof getText === 'function'
        ? getText(chosenItem)
        : chosenItem?.copy || chosenItem?.text || chosenItem?.prompt || chosenItem?.opening || '';
    if (shownText) recordRecentLine(shownText);
  }

  return chosenItem;
}
