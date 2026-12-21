/**
 * api/_pushTemplates.js
 *
 * Pure IST date/weekday helpers, smart slot eligibility rules, and curated
 * zero-cost local notification copy pools for morning, midday, and evening pushes.
 * All copy is free of literal "flirt"/"flirty" words and buddy/AI clichés.
 */

export const VALID_PUSH_SLOTS = ['morning', 'midday', 'evening'];
export const MAX_PUSH_PER_DAY = 3;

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
    istDate: dateFormatter.format(now), // en-CA formats YYYY-MM-DD
    istWeekday: weekdayFormatter.format(now), // Sun, Mon, Tue, ...
  };
}

/**
 * Pure decision gate for whether a given pushSubscriptions/{uid} doc should receive `slot`.
 */
export function shouldSendSlotToSub(sub, { slot, istDate, istWeekday } = {}) {
  if (!sub || !sub.enabled) return { send: false, reason: 'disabled' };
  if (!sub.subscription?.endpoint) return { send: false, reason: 'no_endpoint' };
  if (!VALID_PUSH_SLOTS.includes(slot)) return { send: false, reason: 'invalid_slot' };
  if (istWeekday === 'Sun') return { send: false, reason: 'sunday' };

  // Optional holiday flag synced for today
  if (Array.isArray(sub.holidayDates) && sub.holidayDates.includes(istDate)) {
    return { send: false, reason: 'holiday' };
  }

  const sentToday = sub.lastSentDate === istDate && Array.isArray(sub.sentSlotsToday)
    ? sub.sentSlotsToday
    : [];

  if (sentToday.includes(slot)) {
    return { send: false, reason: 'duplicate_slot' };
  }
  if (sentToday.length >= MAX_PUSH_PER_DAY) {
    return { send: false, reason: 'daily_cap' };
  }

  const classesToday = Number(sub.weekdayClassCounts?.[istWeekday] ?? 0);
  if (classesToday <= 0) {
    return { send: false, reason: 'no_classes_today' };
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

const TEMPLATES = {
  discreet: {
    morning: [
      { title: 'Bunkly', body: '{count} class{plural} scheduled today ({weekday}).' },
      { title: 'Bunkly', body: 'Morning check: {count} session{sPlural} on your timetable today.' },
    ],
    midday: [
      { title: 'Bunkly', body: 'Mid-day reminder: {dangerNote}Log attendance when free.' },
      { title: 'Bunkly', body: 'Quick check-in: update your {weekday} classes.' },
    ],
    evening: [
      { title: 'Bunkly', body: '{count} class{plural} left to log today.' },
      { title: 'Bunkly', body: 'Wrap up your {weekday} attendance log in 10 seconds.' },
    ],
  },
  quiet: {
    morning: [
      { title: 'Morning Schedule', body: '{count} class{plural} scheduled today. Have a calm day.' },
      { title: 'Today in Bunkly', body: 'Ready for {weekday}: {count} session{sPlural} ahead.' },
    ],
    midday: [
      { title: 'Mid-Day Check-In', body: '{dangerNote}Take a moment to mark today’s morning slots.' },
      { title: 'Quick Log', body: 'Update your morning classes whenever you have a minute.' },
    ],
    evening: [
      { title: 'Evening Wrap-Up', body: 'Don’t forget to log today’s {count} class{plural}.' },
      { title: 'Daily Check-In', body: 'Close out your {weekday} attendance before turning in.' },
    ],
  },
  girl: {
    morning: [
      { title: 'Morning, {name}~', body: "Saving a seat for you today—don't make me wait through {count} class{plural}." },
      { title: 'Wake Up, Troublemaker', body: "Show up today and win our little bet. I'm keeping count, {name}." },
      { title: 'Eyes On You Today', body: "{count} class{plural} ahead on {weekday}. Walking in looks better when you actually show up." },
    ],
    midday: [
      { title: 'Thinking Of Me?', body: "{dangerNote}Drop a quick check-in between lectures—hate being left hanging." },
      { title: 'Halfway Check-In', body: "Tell me you didn't sneak off early without texting me first, {name}." },
      { title: 'Quick Tease Break', body: "{dangerNote}Mark your morning slots so I know you're behaving." },
    ],
    evening: [
      { title: 'Still Waiting On You~', body: "Day's almost over, {name}—log today's classes before I start pouting." },
      { title: 'Make It Official', body: "Tap your {weekday} check-ins now so we can unlock tonight's secret." },
      { title: 'Before You Vanish', body: "{count} class{plural} left unmarked. Don't ghost me at the end of the day!" },
    ],
  },
  boy: {
    morning: [
      { title: 'Morning, {name}', body: "Grabbed the back-row seat for {weekday}. Show up for {count} class{plural}—coffee's on me if you do." },
      { title: 'Up Yet, {name}?', body: "Don't hit snooze on today's bet. Walking in hits different when you're actually there." },
      { title: 'Seat Saved', body: "{count} class{plural} on the board today. Meet me there and keep that 75% clean." },
    ],
    midday: [
      { title: 'Mid-Day Catch-Up', body: "{dangerNote}Stealing five seconds between lectures—mark your morning classes for me." },
      { title: 'Sneaking Out Early?', body: "Hope you're not ditching without an invite, {name}. Update your morning log." },
      { title: 'Halfway There', body: "{dangerNote}Log your morning check-ins so I know we're still safe." },
    ],
    evening: [
      { title: 'End-Of-Day Check', body: "Don't leave today hanging, {name}. Log those classes before I have to call you myself." },
      { title: 'One Last Tap Tonight', body: "Mark your {weekday} sessions so we can finish strong—you still owe me a smile." },
      { title: 'Wrapping Up?', body: "{count} class{plural} waiting on your log. Lock it in and go get some real rest." },
    ],
  },
};

function interpolate(str, vars) {
  return String(str || '').replace(/\{(\w+)\}/g, (_, k) =>
    vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ''
  );
}

export function pickPushCopy(sub, slot, { istDate = '', istWeekday = 'Today', classesToday = 1 } = {}) {
  const isDiscreet = sub?.lockScreenStyle === 'discreet';
  const isQuiet = sub?.companionMode === 'quiet';
  const cid = sub?.companionId === 'boy' ? 'boy' : 'girl';

  const bucketKey = isDiscreet ? 'discreet' : isQuiet ? 'quiet' : cid;
  const pool = TEMPLATES[bucketKey]?.[slot] || TEMPLATES.discreet.evening;

  // Deterministic rotation by IST date + slot + uid so users get variety without random state
  const seedStr = `${istDate}_${slot}_${sub?.id || ''}`;
  let hash = 0;
  for (let i = 0; i < seedStr.length; i += 1) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) | 0;
  }
  const picked = pool[Math.abs(hash) % pool.length];

  const dangerList = Array.isArray(sub?.dangerSubjectsSummary) ? sub.dangerSubjectsSummary : [];
  const topDanger = dangerList[0];
  const dangerNote = topDanger
    ? `${topDanger.code} (${Math.round(topDanger.pct)}%) needs backup. `
    : '';

  const vars = {
    name: sub?.friendlyName || 'troublemaker',
    count: classesToday,
    plural: classesToday === 1 ? '' : 'es',
    sPlural: classesToday === 1 ? '' : 's',
    weekday: istWeekday,
    dangerNote,
  };

  return {
    title: interpolate(picked.title, vars),
    body: interpolate(picked.body, vars),
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: `bunkly-${slot}-${istDate}`,
    url: '/',
  };
}
