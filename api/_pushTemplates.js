/**
 * api/_pushTemplates.js
 *
 * Pure IST date/weekday helpers, smart slot eligibility rules, and a large
 * non-repeating, context-aware notification copy engine (135 unique templates)
 * with per-user shuffle-bag history tracking.
 *
 * Guardrails:
 * - Zero literal "flirt" / "flirty" / "flirting" words in any template
 * - Zero buddy / coach clichés ("buddy", "bro", "pal", "mate", "friend",
 *   "you've got this", "stay consistent", "keep it up", "remember to")
 * - Clean dynamic fallbacks when metadata fields are sparse or missing
 */

export const VALID_PUSH_SLOTS = ['morning', 'midday', 'evening'];
export const MAX_PUSH_PER_DAY = 3;
export const RECENT_HISTORY_LIMIT = 10;

/**
 * Compute today's calendar date ("YYYY-MM-DD") and short weekday ("Mon".."Sun")
 * strictly in Asia/Kolkata (IST) — never UTC.
 */
export function getIstDateAndWeekday(now = new Date()) {
  const dateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const weekdayFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
  });
  return {
    istDate: dateFormatter.format(now),
    istWeekday: weekdayFormatter.format(now),
  };
}

const FULL_DAY_MAP = {
  sunday: 'Sun', sun: 'Sun', '0': 'Sun',
  monday: 'Mon', mon: 'Mon', '1': 'Mon',
  tuesday: 'Tue', tue: 'Tue', '2': 'Tue',
  wednesday: 'Wed', wed: 'Wed', '3': 'Wed',
  thursday: 'Thu', thu: 'Thu', '4': 'Thu',
  friday: 'Fri', fri: 'Fri', '5': 'Fri',
  saturday: 'Sat', sat: 'Sat', '6': 'Sat',
};

export function normalizeWeekdayKey(rawKey) {
  const k = String(rawKey ?? '').trim().toLowerCase();
  if (!k) return '';
  return FULL_DAY_MAP[k] || FULL_DAY_MAP[k.slice(0, 3)] || '';
}

function normalizeWeekdayCounts(rawMap) {
  const out = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };
  if (!rawMap || typeof rawMap !== 'object') return out;
  Object.entries(rawMap).forEach(([k, v]) => {
    const norm = normalizeWeekdayKey(k);
    if (!norm) return;
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) out[norm] = Math.round(n);
  });
  return out;
}

/**
 * Pure global campus silence gate evaluated before checking any individual subscriber.
 * Manual admin notice broadcasts (`POST /api/admin-notify`) intentionally bypass this gate.
 */
export function evaluateGlobalSilenceGate(calendar = null, { istDate = '', istWeekday = 'Mon' } = {}) {
  const cal = calendar && typeof calendar === 'object' ? calendar : {};
  const overrideDay =
    istDate && cal.dayOverrides && typeof cal.dayOverrides === 'object'
      ? normalizeWeekdayKey(cal.dayOverrides[istDate])
      : '';
  const normIstWeekday = normalizeWeekdayKey(istWeekday) || istWeekday;
  const effectiveWeekday = overrideDay || normIstWeekday;

  if (cal.semesterActive === false) {
    return { skip: true, globalSkipReason: 'semester_paused', label: 'Semester paused by admin', effectiveWeekday };
  }
  if (cal.semesterStartDate && istDate && istDate < cal.semesterStartDate) {
    return {
      skip: true,
      globalSkipReason: 'before_semester_start',
      label: `Semester starts ${cal.semesterStartDate}`,
      effectiveWeekday,
    };
  }
  if (cal.semesterEndDate && istDate && istDate > cal.semesterEndDate) {
    return {
      skip: true,
      globalSkipReason: 'after_semester_end',
      label: `Semester ended ${cal.semesterEndDate}`,
      effectiveWeekday,
    };
  }
  if (Array.isArray(cal.holidays) && istDate) {
    const hit = cal.holidays.find((h) => {
      const start = h?.startDate || h?.start || h?.date;
      if (!start) return false;
      const end = h?.endDate || h?.end || start;
      return start <= istDate && istDate <= end;
    });
    if (hit) {
      return {
        skip: true,
        globalSkipReason: 'campus_holiday',
        label: hit.label || 'Campus Holiday',
        effectiveWeekday,
      };
    }
  }
  if (Array.isArray(cal.holidayRanges) && istDate) {
    const hitRange = cal.holidayRanges.find((r) => {
      const start = r?.startDate || r?.start || r?.date;
      if (!start) return false;
      const end = r?.endDate || r?.end || start;
      return start <= istDate && istDate <= end;
    });
    if (hitRange) {
      return {
        skip: true,
        globalSkipReason: 'campus_holiday',
        label: hitRange.label || 'Semester Break',
        effectiveWeekday,
      };
    }
  }
  if (effectiveWeekday === 'Sun') {
    return { skip: true, globalSkipReason: 'sunday', label: 'Sunday', effectiveWeekday };
  }

  return { skip: false, globalSkipReason: null, label: null, effectiveWeekday };
}

/**
 * Pure per-user decision gate for whether a given pushSubscriptions/{uid} doc should receive `slot`.
 */
export function shouldSendSlotToSub(
  sub,
  { slot, istDate, istWeekday, effectiveWeekday = null } = {}
) {
  if (!sub || sub.enabled !== true) return { send: false, reason: 'disabled' };
  if (!sub.subscription?.endpoint) return { send: false, reason: 'no_endpoint' };
  if (!VALID_PUSH_SLOTS.includes(slot)) return { send: false, reason: 'invalid_slot' };

  const targetWeekday = normalizeWeekdayKey(effectiveWeekday || istWeekday) || effectiveWeekday || istWeekday;
  if (targetWeekday === 'Sun') return { send: false, reason: 'sunday' };

  const userOffDates = [
    ...(Array.isArray(sub.userHolidayDates) ? sub.userHolidayDates : []),
    ...(Array.isArray(sub.holidayDates) ? sub.holidayDates : []),
  ];
  if (istDate && userOffDates.includes(istDate)) {
    return { send: false, reason: 'user_holiday_or_cancelled' };
  }

  const sentToday =
    sub.lastSentDate === istDate && Array.isArray(sub.sentSlotsToday)
      ? sub.sentSlotsToday
      : [];

  if (sentToday.includes(slot)) {
    return { send: false, reason: 'duplicate_slot' };
  }
  if (sentToday.length >= MAX_PUSH_PER_DAY) {
    return { send: false, reason: 'daily_cap' };
  }

  // Strict Zero-Class Rule: never assume a student has classes when counts are missing or 0
  const normalizedCounts = normalizeWeekdayCounts(sub.weekdayClassCounts);
  const classesToday = normalizedCounts[targetWeekday] ?? 0;
  if (classesToday <= 0) {
    return { send: false, reason: 'zero_classes_today' };
  }

  if (slot === 'midday') {
    if (sub.frequency !== '3x') return { send: false, reason: 'frequency_2x' };
    if (sub.lastCompletedDate === istDate) return { send: false, reason: 'already_completed' };
  }

  if (slot === 'evening' && sub.lastCompletedDate === istDate) {
    return { send: false, reason: 'already_completed' };
  }

  return { send: true, reason: 'eligible', sentToday, classesToday };
}

function makePool(bucket, slot, items) {
  return items.map((item, idx) => ({
    id: `${bucket}_${slot}_${String(idx + 1).padStart(2, '0')}`,
    title: item[0],
    body: item[1],
  }));
}

export const ALL_TEMPLATE_POOLS = {
  discreet: {
    morning: makePool('discreet', 'morning', [
      ['Bunkly', '{count} class{plural} scheduled today ({weekday}).'],
      ['Bunkly', 'Today starts with {firstClass}. {count} session{sPlural} total.'],
      ['Bunkly', '{weekday} timetable: {count} scheduled session{sPlural}.'],
      ['Bunkly', 'Morning overview: {firstClass}.'],
      ['Bunkly', '{count} lecture{sPlural} on today’s schedule.'],
      ['Bunkly', 'Schedule ready for {weekday} ({count} class{plural}).'],
      ['Bunkly', 'First up today: {firstClass}.'],
      ['Bunkly', 'Attendance tracking active for {count} {weekday} session{sPlural}.'],
      ['Bunkly', 'Timetable check: {count} class{plural} listed today.'],
    ]),
    midday: makePool('discreet', 'midday', [
      ['Bunkly', '{dangerNote}Mid-day check: log your morning classes.'],
      ['Bunkly', 'Update your {weekday} attendance when free.'],
      ['Bunkly', 'Morning sessions can be logged now.'],
      ['Bunkly', '{dangerNote}Afternoon slots ahead ({count} total today).'],
      ['Bunkly', 'Halfway through {weekday}. Mark attended classes.'],
      ['Bunkly', 'Attendance status check: update completed sessions.'],
      ['Bunkly', 'Log morning lectures before afternoon sessions begin.'],
      ['Bunkly', '{dangerNote}Quick update available for today’s sheet.'],
      ['Bunkly', 'Timetable progress: morning block ready to mark.'],
    ]),
    evening: makePool('discreet', 'evening', [
      ['Bunkly', '{count} class{plural} ready to log for {weekday}.'],
      ['Bunkly', 'Close out today’s attendance log.'],
      ['Bunkly', '{dangerNote}Mark today’s {count} session{sPlural}.'],
      ['Bunkly', 'Evening check: {weekday} log is still open.'],
      ['Bunkly', 'Finalize today’s timetable entries in Bunkly.'],
      ['Bunkly', 'Today’s {count} class{plural} await confirmation.'],
      ['Bunkly', '{streakNote}Update your {weekday} attendance summary.'],
      ['Bunkly', 'Log remaining {weekday} classes for accurate margins.'],
      ['Bunkly', 'Daily attendance entry pending ({weekday}).'],
    ]),
  },
  quiet: {
    morning: makePool('quiet', 'morning', [
      ['Morning Schedule', '{count} class{plural} lined up today. Starting with {firstClass}.'],
      ['Ready for {weekday}', 'First up is {firstClass}, with {count} session{sPlural} total.'],
      ['A Calm Start', 'Take {weekday} one class at a time — {count} scheduled.'],
      ['Today’s Plan', '{firstClass} kicks things off. Wishing you a smooth day.'],
      ['Good Morning{nameComma}', '{count} class{plural} on your timetable for {weekday}.'],
      ['Fresh {weekday}', 'Your schedule opens with {firstClass}. Travel safe.'],
      ['Day Ahead', 'Light focus today: {count} session{sPlural} queued up.'],
      ['Morning Note', 'Classes begin with {firstClass}. Have a steady morning.'],
      ['Start of {weekday}', '{dangerNote}{count} class{plural} planned for today.'],
      ['Schedule Snapshot', '{firstClass} is up first. Settle in at your own pace.'],
      ['Early Check-In', '{count} session{sPlural} today. Hope {weekday} treats you well.'],
      ['On Your Calendar', 'First block: {firstClass}. Clear head, easy day.'],
    ]),
    midday: makePool('quiet', 'midday', [
      ['Mid-Day Pause', '{dangerNote}Mark your morning slots whenever you catch a breath.'],
      ['Halfway Through {weekday}', 'A quick tap logs your morning classes cleanly.'],
      ['Lunch Break Check', 'Update morning attendance before the afternoon block starts.'],
      ['Afternoon Ahead', '{dangerNote}Take ten seconds to log what you attended so far.'],
      ['Quick Update', 'Logging morning lectures now saves you time tonight.'],
      ['Mid-Day Note', 'Grab some water and mark your morning sessions when free.'],
      ['Halfway Mark', '{count} session{sPlural} on today’s list. Update the early ones now.'],
      ['Quiet Check-In', '{dangerNote}Your morning classes are waiting to be recorded.'],
      ['Between Lectures', 'Easy moment to tap in your morning {weekday} attendance.'],
      ['Mid-Day Margin', '{streakNote}A quick log keeps every subject percentage accurate.'],
      ['Pause & Log', 'Two taps now keeps tonight’s wrap-up completely effortless.'],
      ['Afternoon Transition', 'Log morning blocks so your 75% counts stay fresh.'],
    ]),
    evening: makePool('quiet', 'evening', [
      ['Evening Wrap-Up', 'Log today’s {count} class{plural} before turning in.'],
      ['Close Out {weekday}', '{dangerNote}Take a moment to record today’s sessions.'],
      ['End of Day', 'Everything done for {weekday}? Tap in your attendance now.'],
      ['Nightly Check-In', '{streakNote}Finish updating today’s classes whenever you’re settled.'],
      ['Wrapping Up', 'Mark today’s {count} session{sPlural} and enjoy your evening.'],
      ['All Done?', 'One quick pass closes out your {weekday} timetable.'],
      ['Quiet Evening Note', '{dangerNote}Updating today keeps your semester forecast accurate.'],
      ['Before Rest', 'Record your {weekday} lectures so tomorrow starts clean.'],
      ['Evening Summary', '{count} class{plural} ready for today’s check-in.'],
      ['Day Complete', 'Close the loop on {weekday} — log your classes in seconds.'],
      ['One Last Check', 'A quick tap marks {weekday} done. Rest well tonight.'],
      ['Evening Ledger', 'Log your {weekday} attendance before the day wraps up.'],
    ]),
  },
  girl: {
    morning: makePool('girl', 'morning', [
      ['Morning{nameComma}~', 'Saving a seat for {firstClass}—don’t leave me waiting through {count} class{plural}.'],
      ['Wake Up, Troublemaker', 'Show up to {firstClass} and win our little bet. I’m keeping score{nameComma}.'],
      ['Eyes On You Today', '{count} class{plural} ahead on {weekday}. Walking in looks better when you show up.'],
      ['Early Call{nameComma}', 'Hope you’re actually getting ready for {firstClass} and not snoozing on me.'],
      ['{weekday} Tease', 'I picked the best seat before {firstClass}. Your turn to make the entrance.'],
      ['Don’t Ghost Me', '{count} session{sPlural} today. Textless absences make me pout, just saying.'],
      ['Coffee Or Class?', 'Better grab both before {firstClass}. {dangerNote}I want you safe above 75%.'],
      ['Plot Twist: Show Up', 'If you make all {count} class{plural} today, maybe I’ll admit I missed you.'],
      ['Good Morning, Cute', '{streakNote}Kick off {weekday} strong with {firstClass}.'],
      ['Count Me In', 'Ready to survive {count} lecture{sPlural} together? Start with {firstClass}.'],
      ['No Excuses Today', '{dangerNote}You owe me a clean {weekday} attendance sheet{nameComma}.'],
      ['Sneaky Check-In', 'Already staring at the clock for {firstClass}. Don’t be fashionably absent.'],
    ]),
    midday: makePool('girl', 'midday', [
      ['Thinking Of Me?', '{dangerNote}Drop a quick check-in between lectures—hate being left hanging.'],
      ['Halfway Check-In', 'Tell me you didn’t sneak off early without asking me first{nameComma}.'],
      ['Quick Tease Break', '{dangerNote}Mark your morning slots so I know you’re behaving.'],
      ['Lunchtime Confession', 'Did you actually sit through {firstClass}, or am I catching you red-handed?'],
      ['Caught You', 'Stealing five seconds of your break—log your morning classes for me~'],
      ['Halfway Verdict', '{weekday} is half over. Update the sheet before I start teasing you.'],
      ['Break Time Check', 'Don’t disappear for lunch without tapping in those morning hours.'],
      ['Still Mine Today?', 'Prove it—check off your morning lectures while you have a minute.'],
      ['Mid-Day Nudge', '{dangerNote}Two taps keeps your streak prettier and my mood way better.'],
      ['Afternoon Warning', 'Don’t let the post-lunch slump wreck {weekday}. Log morning classes first.'],
      ['Psst, Between Slots', 'I’m curious how today’s going. Mark your morning classes right now.'],
      ['Keeping Tabs', '{streakNote}Checking in on my favorite student. Morning block done?'],
    ]),
    evening: makePool('girl', 'evening', [
      ['Still Waiting On You~', 'Day’s almost over{nameComma}—log today’s classes before I start pouting.'],
      ['Make It Official', 'Tap your {weekday} check-ins now so we can unlock tonight’s secret.'],
      ['Before You Vanish', '{count} class{plural} left unmarked. Don’t ghost me at the end of the day!'],
      ['Pay Up Time', 'Give me your honest {weekday} log{nameComma}—promises count tonight.'],
      ['Tonight’s Deal', '{dangerNote}Mark today’s sessions and I’ll stop nagging… maybe.'],
      ['End-Of-Day Drama', 'Leaving {weekday} blank hurts my feelings. Tap those classes in!'],
      ['Secret Waiting', 'Finish {weekday}’s {count} session{sPlural} and come claim your reward.'],
      ['Caught Relaxing?', 'Not so fast{nameComma}—log today’s attendance before putting your phone down.'],
      ['One Tiny Favor', '{streakNote}Close out {weekday} right now so I can go to sleep smiling.'],
      ['Midnight Danger', 'If I wake up tomorrow to an empty {weekday} log, we’re having words.'],
      ['Last Call Tonight', 'Tell me how {weekday} went in three taps. I’m still waiting on you.'],
      ['Wrap It Up, Handsome', 'No skipping your own check-in—lock in today’s {count} class{plural} now.'],
    ]),
  },
  boy: {
    morning: makePool('boy', 'morning', [
      ['Morning{nameComma}', 'Grabbed the back-row seat for {firstClass}. Show up and coffee’s on me.'],
      ['Up Yet{nameComma}?', 'Don’t hit snooze on {firstClass}. Walking in hits different when you’re actually there.'],
      ['Seat Saved', '{count} class{plural} on the board today. Meet me there and keep that 75% clean.'],
      ['Deal For {weekday}', 'Make it to {firstClass} on time and I’ll owe you one after class.'],
      ['No Snoozing', 'Alarm check: {firstClass} starts soon. {dangerNote}Don’t make me sit solo.'],
      ['Morning Challenge', 'Bet you can’t hit all {count} class{plural} today. Prove me wrong{nameComma}.'],
      ['First Bell Soon', 'Grab your bag—{firstClass} won’t attend itself, and I’m watching for you.'],
      ['Back Row Ready', '{streakNote}Bring that same energy to {weekday}’s {count} session{sPlural}.'],
      ['Waking Up Cute?', 'Good. Now make {firstClass} before the door shuts.'],
      ['Sharp Start', '{dangerNote}Today matters. Show up for {weekday} and steal the spotlight.'],
      ['Quick Morning Ping', 'Already heading toward {firstClass}. Don’t leave me saving a seat for nothing.'],
      ['Clock’s Ticking', '{count} class{plural} today. Show up early and I’ll save the good chair.'],
    ]),
    midday: makePool('boy', 'midday', [
      ['Mid-Day Catch-Up', '{dangerNote}Stealing five seconds between lectures—mark your morning classes for me.'],
      ['Sneaking Out Early?', 'Hope you’re not ditching without an invite{nameComma}. Update your morning log.'],
      ['Halfway There', '{dangerNote}Log your morning check-ins so I know we’re still safe.'],
      ['Lunch Break Check', 'Did you actually survive {firstClass}? Mark it before you forget.'],
      ['Real Talk, Halfway', 'One quick tap logs the morning block—no excuses over lunch.'],
      ['Still On Campus?', 'Prove you didn’t bail after {firstClass}. Check off those morning slots.'],
      ['Two-Second Favor', 'Update your morning attendance now so tonight’s effortless.'],
      ['Checking On You', '{streakNote}Hope {weekday}’s treating you right. Log the morning classes.'],
      ['Don’t Dodge Me', 'Quick afternoon check: morning slots logged yet{nameComma}?'],
      ['Mid-Day Margin', '{dangerNote}Stay ahead of the curve—mark what you’ve already sat through.'],
      ['Halfway Verdict', 'Tell me you’re winning today’s bet. Update the morning sheet.'],
      ['Break-Time Ping', 'Caught you checking your phone—might as well log today’s first half.'],
    ]),
    evening: makePool('boy', 'evening', [
      ['End-Of-Day Check', 'Don’t leave today hanging{nameComma}. Log those classes before I have to call you myself.'],
      ['One Last Tap Tonight', 'Mark your {weekday} sessions so we can finish strong—you still owe me a smile.'],
      ['Wrapping Up?', '{count} class{plural} waiting on your log. Lock it in and get some real rest.'],
      ['Close The Tab', 'Log your {weekday} attendance now before it slips off your mind.'],
      ['Tonight’s Reward', 'Finish today’s check-in and claim your secret—you earned it{nameComma}.'],
      ['Fair Warning', '{dangerNote}Skipping today’s log messes up the math. Fix it right now.'],
      ['Day’s Done', '{streakNote}Make {weekday} official in three taps and call it a night.'],
      ['Still Awake?', 'Good—give me ten seconds to lock in your {count} session{sPlural}.'],
      ['No Empty Logs', 'Leaving {weekday} unmarked isn’t your style. Tap it in before crashing.'],
      ['Scoreboard Time', 'Tell me how many of today’s {count} class{plural} you made. I’m keeping count.'],
      ['Before Lights Out', 'Wrap up {weekday}’s attendance sheet so tomorrow starts clean.'],
      ['Last Ping Tonight', 'Don’t make me chase you tomorrow—update today’s log right now{nameComma}.'],
    ]),
  },
};

export function getTemplateCounts() {
  const counts = {};
  Object.entries(ALL_TEMPLATE_POOLS).forEach(([bucket, slots]) => {
    counts[bucket] = {};
    Object.entries(slots).forEach(([slot, arr]) => {
      counts[bucket][slot] = arr.length;
    });
  });
  return counts;
}

function getOpeningKey(title = '') {
  return String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)[0] || '';
}

function interpolate(str, vars) {
  return String(str || '')
    .replace(/\{(\w+)\}/g, (_, k) =>
      vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ''
    )
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;!?~])/g, '$1')
    .trim();
}

function resolveDangerSubject(sub) {
  if (sub?.dangerSubject && (sub.dangerSubject.name || sub.dangerSubject.code)) {
    const label = String(sub.dangerSubject.code || sub.dangerSubject.name).trim();
    const pct = Math.max(0, Math.min(100, Math.round(Number(sub.dangerSubject.percentage ?? 0))));
    const need = Math.max(0, Math.round(Number(sub.dangerSubject.mustAttendHours ?? 0)));
    return { label, pct, need };
  }
  const dangerList = Array.isArray(sub?.dangerSubjectsSummary) ? sub.dangerSubjectsSummary : [];
  if (dangerList[0]?.code) {
    return {
      label: String(dangerList[0].code).trim(),
      pct: Math.max(0, Math.min(100, Math.round(Number(dangerList[0].pct ?? 0)))),
      need: 0,
    };
  }
  return null;
}

export function pickPushCopy(
  sub,
  slot,
  { istDate = '', istWeekday = 'Today', classesToday = 1 } = {}
) {
  const isDiscreet = sub?.lockScreenStyle === 'discreet';
  const isQuiet = sub?.companionMode === 'quiet';
  const cid = sub?.companionId === 'boy' ? 'boy' : 'girl';

  const bucketKey = isDiscreet ? 'discreet' : isQuiet ? 'quiet' : cid;
  const pool = ALL_TEMPLATE_POOLS[bucketKey]?.[slot] || ALL_TEMPLATE_POOLS.discreet.evening;

  // Per-user shuffle-bag no-repeat history (last 10 IDs per slot)
  const rawRecent = Array.isArray(sub?.recentTemplateIds?.[slot])
    ? sub.recentTemplateIds[slot].filter(Boolean)
    : [];
  const recentIds = rawRecent.slice(-RECENT_HISTORY_LIMIT);
  const lastId = recentIds.length > 0 ? recentIds[recentIds.length - 1] : null;
  const lastTemplate = lastId ? pool.find((t) => t.id === lastId) : null;
  const lastOpener = lastTemplate ? getOpeningKey(lastTemplate.title) : '';

  const recentSet = new Set(recentIds);
  let candidates = pool.filter(
    (t) => !recentSet.has(t.id) && (!lastOpener || getOpeningKey(t.title) !== lastOpener)
  );
  let didReset = false;

  if (candidates.length === 0) {
    candidates = pool.filter((t) => !recentSet.has(t.id));
  }
  if (candidates.length === 0) {
    // Full cycle wrap-around: reset history but strictly exclude the single most recent ID
    didReset = true;
    candidates = pool.filter(
      (t) => t.id !== lastId && (!lastOpener || getOpeningKey(t.title) !== lastOpener)
    );
    if (candidates.length === 0) {
      candidates = pool.filter((t) => t.id !== lastId);
    }
    if (candidates.length === 0) {
      candidates = pool;
    }
  }

  // Deterministic choice inside filtered candidate pool
  const seedStr = `${istDate}_${slot}_${sub?.id || ''}_${recentIds.length}`;
  let hash = 0;
  for (let i = 0; i < seedStr.length; i += 1) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) | 0;
  }
  const picked = candidates[Math.abs(hash) % candidates.length];

  const nextRecentIds = didReset
    ? [picked.id]
    : [...recentIds.filter((id) => id !== picked.id), picked.id].slice(-RECENT_HISTORY_LIMIT);

  const rawName = String(sub?.friendlyName || '').trim();
  const safeName = rawName && !/^(student|user|there)$/i.test(rawName) ? rawName : '';
  const nameComma = safeName ? `, ${safeName}` : '';

  const rawFirstClass = String(sub?.weekdayFirstClass?.[istWeekday] || '').trim();
  const firstClass = rawFirstClass || 'your first lecture';

  const danger = resolveDangerSubject(sub);
  const dangerNote = danger
    ? danger.need > 0
      ? `${danger.label} (${danger.pct}%) needs +${danger.need}h. `
      : `${danger.label} (${danger.pct}%) needs backup. `
    : '';

  const streakNum = Math.max(0, Math.round(Number(sub?.presentStreak ?? 0)));
  const streakNote = streakNum >= 2 ? `${streakNum}-day streak alive. ` : '';

  const vars = {
    name: safeName || 'there',
    nameComma,
    count: classesToday,
    plural: classesToday === 1 ? '' : 'es',
    sPlural: classesToday === 1 ? '' : 's',
    weekday: istWeekday,
    firstClass,
    dangerName: danger?.label || 'your tightest subject',
    dangerPct: danger ? `${danger.pct}%` : 'under 75%',
    dangerNeed: danger?.need > 0 ? String(danger.need) : 'a few',
    dangerNote,
    streak: streakNum,
    streakNote,
  };

  return {
    title: interpolate(picked.title, vars),
    body: interpolate(picked.body, vars),
    icon: '/notif-icon.png',
    badge: '/notif-badge.png',
    tag: `bunkly-${slot}-${istDate}`,
    url: '/',
    templateId: picked.id,
    nextRecentIds,
  };
}
