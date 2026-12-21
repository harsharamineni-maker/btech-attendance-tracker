/**
 * src/utils/notificationPrompt.js
 *
 * Pure local-IST snooze controller & live lock-screen preview copy generator
 * for Bunkly's Pre-Permission Notification Modal / Bottom Sheet.
 *
 * Guardrails:
 * - Strict local calendar dates via `formatLocalDate` / `addDays` (never UTC toISOString)
 * - Zero literal "flirt" / "flirty" / "flirting" words or buddy/coach clichés
 */
import { DAYS_MON_SAT, addDays, formatLocalDate, getDayShort } from './dateUtils.js';

export const NOTIF_PROMPT_STATE_KEY = 'bunkly_notif_prompt_state_v1';
export const NOTIF_PROMPT_SNOOZE_DAYS = 4;
export const NOTIF_PROMPT_MAX_DISMISSALS = 2;

export const DEFAULT_NOTIF_PROMPT_STATE = {
  dismissCount: 0,
  snoozeUntil: null,
  optedIn: false,
};

export function normalizeNotifPromptState(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_NOTIF_PROMPT_STATE };
  const dismissCount = Math.max(0, Math.round(Number(raw.dismissCount) || 0));
  const snoozeUntil =
    typeof raw.snoozeUntil === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.snoozeUntil)
      ? raw.snoozeUntil
      : null;
  return {
    dismissCount,
    snoozeUntil,
    optedIn: Boolean(raw.optedIn),
  };
}

export function readNotifPromptState() {
  try {
    const raw = localStorage.getItem(NOTIF_PROMPT_STATE_KEY);
    if (!raw) return { ...DEFAULT_NOTIF_PROMPT_STATE };
    return normalizeNotifPromptState(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_NOTIF_PROMPT_STATE };
  }
}

export function saveNotifPromptState(nextState) {
  const normalized = normalizeNotifPromptState(nextState);
  try {
    localStorage.setItem(NOTIF_PROMPT_STATE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return normalized;
}

export function recordPromptDismiss(prevState, nowOrToday = new Date()) {
  const prev = normalizeNotifPromptState(prevState);
  const todayIso =
    typeof nowOrToday === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(nowOrToday)
      ? nowOrToday
      : formatLocalDate(nowOrToday);
  return {
    dismissCount: prev.dismissCount + 1,
    snoozeUntil: addDays(todayIso, NOTIF_PROMPT_SNOOZE_DAYS),
    optedIn: false,
  };
}

export function recordPromptOptIn(prevState) {
  const prev = normalizeNotifPromptState(prevState);
  return {
    ...prev,
    optedIn: true,
    snoozeUntil: null,
  };
}

export function shouldAutoOpenNotifPrompt({
  state = null,
  promptState = null,
  permission = null,
  todayIso = formatLocalDate(new Date()),
  hasOtherModalOpen = false,
  hasSubjects = true,
} = {}) {
  if (!hasSubjects) return false;
  if (hasOtherModalOpen) return false;
  if (state?.notifications?.enabled) return false;
  if (state?.notifications?.pushSubscribed) return false;

  const ps = normalizeNotifPromptState(promptState);
  if (ps.optedIn) return false;
  if (ps.dismissCount >= NOTIF_PROMPT_MAX_DISMISSALS) return false;
  if (ps.snoozeUntil && todayIso < ps.snoozeUntil) return false;

  const resolvedPerm =
    permission !== null
      ? permission
      : typeof Notification !== 'undefined'
      ? Notification.permission
      : 'default';
  if (resolvedPerm === 'granted' || resolvedPerm === 'denied') return false;

  return true;
}

function formatClock12h(hhmm) {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return '';
  let hh = Number(m[1]);
  const mm = m[2];
  if (Number.isNaN(hh) || hh < 0 || hh > 23) return '';
  const suffix = hh >= 12 ? 'PM' : 'AM';
  hh = hh % 12 || 12;
  return `${hh}:${mm} ${suffix}`;
}

function findNextFirstClassLabel(state, todayIso) {
  const slots = Array.isArray(state?.timeSlots) ? state.timeSlots : [];
  const slotMap = Object.fromEntries(slots.map((s, idx) => [s.id, { ...s, idx }]));
  const subjectMap = Object.fromEntries((state?.subjects || []).map((s) => [s.id, s]));

  const todayShort = getDayShort(todayIso);
  const startIdx = Math.max(0, DAYS_MON_SAT.indexOf(todayShort));
  const orderedDays = [
    ...DAYS_MON_SAT.slice(startIdx),
    ...DAYS_MON_SAT.slice(0, startIdx),
  ];

  for (const day of orderedDays) {
    const entries = Array.isArray(state?.timetable?.[day]) ? state.timetable[day] : [];
    if (entries.length === 0) continue;
    const sorted = [...entries].sort((a, b) => {
      const idxA = slotMap[a?.slotId]?.idx ?? 99;
      const idxB = slotMap[b?.slotId]?.idx ?? 99;
      return idxA - idxB;
    });
    const first = sorted[0];
    const sub = subjectMap[first?.subjectId];
    const slot = slotMap[first?.slotId];
    const code = String(sub?.code || sub?.name || '').trim().slice(0, 18);
    const timeStr = formatClock12h(first?.startTime || slot?.startTime || '');
    if (timeStr && code) return `${timeStr} ${code}`;
    if (code) return code;
    if (timeStr) return `${timeStr} class`;
  }

  return '';
}

export function buildNotificationPromptCopy({
  state = null,
  subjectSummary = null,
  companionId = null,
  companionMode = null,
  lockScreenStyle = 'companion',
  frequency = '2x',
  todayIso = formatLocalDate(new Date()),
} = {}) {
  const cid = (companionId || state?.profile?.companionId) === 'boy' ? 'boy' : 'girl';
  const isQuiet = (companionMode || state?.profile?.companionMode) === 'quiet';
  const style = lockScreenStyle === 'discreet' ? 'discreet' : 'companion';
  const freq = frequency === '3x' ? '3x' : '2x';

  const dangerItem = (subjectSummary?.dangerSubjects || [])[0] || null;
  const dangerName = dangerItem?.subject
    ? String(dangerItem.subject.code || dangerItem.subject.name || '').trim()
    : '';
  const dangerPct = dangerItem
    ? Math.max(0, Math.min(100, Math.round(Number(dangerItem.stats?.percentage ?? 0))))
    : null;

  const firstClass = findNextFirstClassLabel(state, todayIso);
  const companionLabel = isQuiet ? 'Bunkly' : 'your campus companion';

  const headline = dangerName
    ? 'Never slip below 75% again'
    : 'Never miss a 75% alert or prof notice';

  const subline = dangerName
    ? `Get a heads-up before ${dangerName}${dangerPct !== null ? ` (${dangerPct}%)` : ''} & urgent campus notices—only when it matters.`
    : `Smart timetable nudges from ${companionLabel} plus instant campus notices.`;

  const scheduleHint = freq === '3x' ? 'Morning · Midday · Evening' : 'Morning · Evening';

  let previewTitle = 'Bunkly';
  let previewBody = firstClass
    ? `${firstClass} coming up. Tap to log attendance.`
    : 'Today’s schedule check-in is ready. Tap to log attendance.';
  let previewTime = '7:45 AM';
  let showCompanionAvatar = false;

  if (style === 'companion') {
    if (isQuiet) {
      previewTitle = 'Morning Schedule';
      previewBody = firstClass
        ? `First up: ${firstClass}. Log in seconds when you arrive.`
        : 'Your daily attendance overview is ready.';
    } else if (cid === 'boy') {
      showCompanionAvatar = true;
      previewTitle = dangerName ? `${dangerName} heads-up` : 'Up yet?';
      previewBody = firstClass
        ? `Still in bed? ${firstClass} starts soon—prove you’re actually making it today.`
        : dangerName
        ? `${dangerName} is sitting at ${dangerPct}%. Meet me in class and fix the math.`
        : 'Don’t snooze today’s schedule—I already saved you a seat.';
    } else {
      showCompanionAvatar = true;
      previewTitle = dangerName ? `${dangerName} check-in~` : 'Morning~';
      previewBody = firstClass
        ? `${firstClass} is waiting—don’t make me mark you absent again.`
        : dangerName
        ? `${dangerName} is at ${dangerPct}%—show up today and win back your margin.`
        : 'Saving a seat for you today—don’t leave me waiting.';
    }
  }

  return {
    headline,
    subline,
    dangerName: dangerName || null,
    dangerPct,
    firstClass: firstClass || null,
    companionId: cid,
    isQuiet,
    style,
    frequency: freq,
    scheduleHint,
    previewTitle,
    previewBody,
    previewTime,
    showCompanionAvatar,
  };
}
