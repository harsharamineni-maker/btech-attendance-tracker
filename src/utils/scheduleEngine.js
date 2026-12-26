import {
  addDays,
  eachDateInRange,
  formatPrettyDate,
  getDayShort,
  getNonTeachingEntryForDate,
  isWithinSemester,
} from './dateUtils.js';

const WEEKDAYS_MON_FRI = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

export function parseClockMinutes(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const m = hhmm.trim().match(/^(\d{1,2})[:.](\d{2})/);
  if (!m) return null;
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (Number.isNaN(hh) || Number.isNaN(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
}

export function formatClockMinutes(totalMinutes) {
  const clamped = Math.max(0, Math.round(totalMinutes));
  const hh = Math.floor(clamped / 60) % 24;
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Backward-compatible normalizer so legacy saved timetables storing plain
 * `subjectId` strings or slot maps behave identically to structured objects.
 */
export function normalizeTimetableEntry(entry, fallbackSlotId = null, idx = 0) {
  if (!entry) return null;
  if (typeof entry === 'string') {
    return {
      id: `tt_legacy_${fallbackSlotId || idx}_${entry}`,
      slotId: fallbackSlotId,
      subjectId: entry,
    };
  }
  if (typeof entry === 'object' && entry.subjectId) {
    return fallbackSlotId && !entry.slotId ? { ...entry, slotId: fallbackSlotId } : entry;
  }
  return null;
}

export function normalizeDaySlots(rawDaySlots, timeSlots = []) {
  if (!rawDaySlots) return [];
  if (Array.isArray(rawDaySlots)) {
    return rawDaySlots
      .map((entry, idx) => normalizeTimetableEntry(entry, timeSlots[idx]?.id || null, idx))
      .filter(Boolean);
  }
  if (typeof rawDaySlots === 'object') {
    return Object.entries(rawDaySlots)
      .map(([slotKey, val], idx) => normalizeTimetableEntry(val, slotKey, idx))
      .filter(Boolean);
  }
  return [];
}

/**
 * Compute how many consecutive 1-hour slots a scheduled class covers.
 * Takes the maximum of entry span, start/end time duration, and subject weight
 * so a 2h+ Lab is never shrunk down to 1 slot by stale metadata.
 */
export function getSlotSpanCount(entry, subject, timeSlots = []) {
  const norm = normalizeTimetableEntry(entry);
  if (!norm) return 1;

  const spanFromEntry = Math.max(1, Math.round(Number(norm.span ?? norm.durationSlots) || 1));

  // Check explicit startTime/endTime range (or slotLabel) against sorted timeSlots
  let spanFromTimes = 1;
  let rawStart = norm.startTime;
  let rawEnd = norm.endTime;
  if ((!rawStart || !rawEnd) && typeof norm.slotLabel === 'string') {
    const parts = norm.slotLabel.split(/\s*[–—-]\s*/);
    if (parts.length >= 2) {
      rawStart = rawStart || parts[0];
      rawEnd = rawEnd || parts[1];
    }
  }
  const eStart = parseClockMinutes(rawStart);
  const eEnd = parseClockMinutes(rawEnd);
  if (eStart !== null && eEnd !== null && eEnd > eStart) {
    if (Array.isArray(timeSlots) && timeSlots.length > 0) {
      const covered = timeSlots.filter((s) => {
        const sStart = parseClockMinutes(s?.startTime ?? s?.start);
        const sEnd = parseClockMinutes(s?.endTime ?? s?.end);
        if (sStart === null) return false;
        const effEnd = sEnd !== null && sEnd > sStart ? sEnd : sStart + 55;
        return sStart >= eStart - 10 && effEnd <= eEnd + 10;
      });
      if (covered.length >= 1) {
        spanFromTimes = Math.max(1, covered.length);
      }
    }
    if (spanFromTimes === 1 && eEnd - eStart >= 90) {
      spanFromTimes = Math.max(2, Math.round((eEnd - eStart) / 60));
    }
  }

  const spanFromWeight =
    subject?.type === 'Lab' || (Number(subject?.weight) || 1) >= 2
      ? Math.max(2, Math.round(Number(subject?.weight) || 2))
      : 1;

  return Math.max(1, spanFromEntry, spanFromTimes, spanFromWeight);
}

/**
 * Compute merged { start, end, label, span } for a single or multi-slot block.
 */
export function getMergedTimeRange(slotIndex, span, timeSlots = [], fallbackEntry = null) {
  const safeSpan = Math.max(1, Math.round(Number(span) || 1));
  const hasValidSlot =
    Array.isArray(timeSlots) && slotIndex >= 0 && slotIndex < timeSlots.length;

  if (!hasValidSlot) {
    const fbStart = fallbackEntry?.startTime || fallbackEntry?.start || '';
    const fbEnd = fallbackEntry?.endTime || fallbackEntry?.end || '';
    const fbStartMins = parseClockMinutes(fbStart);
    let finalFbEnd = fbEnd;
    if (safeSpan > 1 && fbStartMins !== null) {
      const expectedEndMins = fbStartMins + safeSpan * 60 - 5;
      const fbEndMins = parseClockMinutes(fbEnd);
      if (fbEndMins === null || fbEndMins < expectedEndMins - 15) {
        finalFbEnd = formatClockMinutes(expectedEndMins);
      }
    }
    if (fbStart && finalFbEnd) {
      return { start: fbStart, end: finalFbEnd, label: `${fbStart} – ${finalFbEnd}`, span: safeSpan };
    }
    if (typeof fallbackEntry?.slotLabel === 'string' && fallbackEntry.slotLabel.trim()) {
      const parts = fallbackEntry.slotLabel.split(/\s*[–—-]\s*/);
      return {
        start: parts[0]?.trim() || '—',
        end: parts[1]?.trim() || '—',
        label: fallbackEntry.slotLabel.trim(),
        span: safeSpan,
      };
    }
    return { start: '—', end: '—', label: '—', span: safeSpan };
  }

  const startSlot = timeSlots[slotIndex];
  const startStr = startSlot.startTime || startSlot.start || fallbackEntry?.startTime || '';
  const startSlotEndStr = startSlot.endTime || startSlot.end || '';
  const startMins = parseClockMinutes(startStr);
  const startSlotEndMins = parseClockMinutes(startSlotEndStr);

  let effectiveEndIdx = slotIndex;
  let prevEndMins = startSlotEndMins;
  const maxEndIdx = Math.min(slotIndex + safeSpan - 1, timeSlots.length - 1);
  for (let i = slotIndex + 1; i <= maxEndIdx; i += 1) {
    const nextStartMins = parseClockMinutes(timeSlots[i]?.startTime ?? timeSlots[i]?.start);
    const nextEndMins = parseClockMinutes(timeSlots[i]?.endTime ?? timeSlots[i]?.end);
    if (prevEndMins !== null && nextStartMins !== null && nextStartMins - prevEndMins > 30) {
      break;
    }
    effectiveEndIdx = i;
    prevEndMins = nextEndMins;
  }

  const endSlot = timeSlots[effectiveEndIdx];
  const endSlotEndStr = endSlot?.endTime || endSlot?.end || startSlotEndStr;
  const endSlotEndMins = parseClockMinutes(endSlotEndStr);

  let computedSpanEnd = endSlotEndStr;
  let computedSpanEndMins = endSlotEndMins;
  if (effectiveEndIdx === slotIndex && safeSpan > 1 && startMins !== null) {
    computedSpanEndMins = startMins + safeSpan * 60 - 5;
    computedSpanEnd = formatClockMinutes(computedSpanEndMins);
  } else if (safeSpan > 1 && startMins !== null && effectiveEndIdx - slotIndex + 1 < safeSpan) {
    const minNeededMins = startMins + safeSpan * 60 - 5;
    if (computedSpanEndMins === null || computedSpanEndMins < minNeededMins - 15) {
      computedSpanEndMins = minNeededMins;
      computedSpanEnd = formatClockMinutes(minNeededMins);
    }
  }

  const fbEndStr = fallbackEntry?.endTime || fallbackEntry?.end || '';
  const fbEndMins = parseClockMinutes(fbEndStr);

  // Only prefer entry.endTime when it is >= computedSpanEnd (never let 10:55 overwrite 11:55)
  const finalEnd =
    fbEndMins !== null && computedSpanEndMins !== null && fbEndMins >= computedSpanEndMins
      ? fbEndStr
      : computedSpanEnd;

  const label = startStr && finalEnd ? `${startStr} – ${finalEnd}` : startSlot.label || '—';
  return {
    start: startStr || '—',
    end: finalEnd || '—',
    label,
    span: safeSpan,
  };
}

/**
 * Align normalized Vision AI entries to canonical 1-hour college time slots so
 * multi-hour labs (e.g. 10:00–11:55) ensure both hourly slots exist in timeSlots
 * while anchoring ONLY on the starting slot (span = 2) with empty continuation slots.
 */
export function alignEntriesToCanonicalHourlySlots(normalizedEntries = []) {
  if (!Array.isArray(normalizedEntries) || normalizedEntries.length === 0) {
    return { timeSlots: [], alignedEntries: [] };
  }

  // 1. Determine canonical 1-hour period length (e.g., 55 for :00–:55, 60 for :00–:00)
  const singleHourDurations = normalizedEntries
    .filter((e) => e.durationMinutes >= 35 && e.durationMinutes <= 75)
    .map((e) => e.durationMinutes);

  let canonicalDur = 55;
  if (singleHourDurations.length > 0) {
    const counts = new Map();
    singleHourDurations.forEach((d) => counts.set(d, (counts.get(d) || 0) + 1));
    canonicalDur = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  } else {
    const sampleMulti = normalizedEntries.find((e) => e.durationMinutes >= 90);
    if (sampleMulti) {
      const rem = sampleMulti.durationMinutes % 60;
      canonicalDur = rem >= 45 && rem <= 59 ? rem : sampleMulti.durationMinutes % 60 === 0 ? 60 : 55;
    }
  }

  // 2. Seed canonical 1-hour slots from single-hour (< 90 min) entries
  const slotsByStart = new Map();
  const findNearSlot = (targetStartMins) => {
    for (const s of slotsByStart.values()) {
      if (Math.abs(s.minutesStart - targetStartMins) <= 10) return s;
    }
    return null;
  };

  normalizedEntries.forEach((ent) => {
    const isMulti =
      ent.durationMinutes >= 90 ||
      (ent.type === 'Lab' && (Number(ent.weight) || 1) >= 2 && ent.durationMinutes >= 85);
    if (isMulti) return;
    if (!findNearSlot(ent.minutesStart)) {
      const startTime = formatClockMinutes(ent.minutesStart);
      const endTime = formatClockMinutes(ent.minutesEnd);
      slotsByStart.set(ent.minutesStart, {
        label: `${startTime} – ${endTime}`,
        startTime,
        endTime,
        minutesStart: ent.minutesStart,
        minutesEnd: ent.minutesEnd,
        durationMinutes: ent.durationMinutes,
      });
    }
  });

  // 3. Process multi-hour entries: ensure each constituent hour slot exists, anchor only on start
  const alignedEntries = normalizedEntries.map((ent) => {
    const isMulti =
      ent.durationMinutes >= 90 ||
      (ent.type === 'Lab' && (Number(ent.weight) || 1) >= 2 && ent.durationMinutes >= 85);

    if (!isMulti) {
      const anchor = findNearSlot(ent.minutesStart);
      const startTime = anchor?.startTime || ent.startTime || formatClockMinutes(ent.minutesStart);
      const endTime = anchor?.endTime || ent.endTime || formatClockMinutes(ent.minutesEnd);
      const label = anchor?.label || `${startTime} – ${endTime}`;
      return {
        ...ent,
        span: 1,
        durationSlots: 1,
        startTime,
        endTime,
        slotLabel: label,
        mergedLabel: label,
      };
    }

    const span = Math.max(2, Math.round(ent.durationMinutes / 60) || Number(ent.weight) || 2);
    const coveredExisting = [...slotsByStart.values()]
      .filter(
        (s) =>
          s.minutesStart >= ent.minutesStart - 10 &&
          s.minutesEnd <= ent.minutesEnd + 10
      )
      .sort((a, b) => a.minutesStart - b.minutesStart);

    let anchorSlot = coveredExisting[0] || null;
    let finalSpan = span;

    if (coveredExisting.length >= span) {
      anchorSlot = coveredExisting[0];
      finalSpan = coveredExisting.length;
    } else {
      for (let k = 0; k < span; k += 1) {
        const chunkStartMins = ent.minutesStart + k * 60;
        let existing = findNearSlot(chunkStartMins);
        if (!existing) {
          const chunkStart = formatClockMinutes(chunkStartMins);
          const remainingToEnd = ent.minutesEnd - chunkStartMins;
          const chunkEndMins =
            k === span - 1 && remainingToEnd >= 40 && remainingToEnd <= 70
              ? ent.minutesEnd
              : chunkStartMins + canonicalDur;
          const chunkEnd = formatClockMinutes(chunkEndMins);
          existing = {
            label: `${chunkStart} – ${chunkEnd}`,
            startTime: chunkStart,
            endTime: chunkEnd,
            minutesStart: chunkStartMins,
            minutesEnd: chunkEndMins,
            durationMinutes: chunkEndMins - chunkStartMins,
          };
          slotsByStart.set(chunkStartMins, existing);
        }
        if (k === 0) anchorSlot = existing;
      }
    }

    const fullStart = formatClockMinutes(ent.minutesStart);
    const fullEnd = formatClockMinutes(ent.minutesEnd);
    return {
      ...ent,
      span: finalSpan,
      durationSlots: finalSpan,
      startTime: fullStart,
      endTime: fullEnd,
      slotLabel: anchorSlot?.label || `${fullStart} – ${fullEnd}`,
      mergedLabel: `${fullStart} – ${fullEnd}`,
    };
  });

  // 4. Sort canonical 1-hour slots chronologically and assign stable slotIds
  const sortedSlots = [...slotsByStart.values()].sort((a, b) =>
    a.minutesStart !== b.minutesStart
      ? a.minutesStart - b.minutesStart
      : a.minutesEnd - b.minutesEnd
  );

  const timeSlots = sortedSlots.map((s, idx) => ({
    id: `slot_ai_${idx + 1}`,
    label: s.label,
    startTime: s.startTime,
    endTime: s.endTime,
    durationMinutes: s.durationMinutes,
  }));

  return { timeSlots, alignedEntries };
}

/**
 * Single source of truth resolver for any calendar date "YYYY-MM-DD".
 * Precedence:
 * 1. Outside [semesterStart, semesterEnd] -> out_of_term
 * 2. Matching holiday / exam_break -> holiday (0 regular slots)
 * 3. Matching dayOverrides[dateIso] (Working Saturday / substituted weekday) -> override
 * 4. Standard weekday Mon–Fri (or Sat if user manually assigned Sat slots) -> regular
 * 5. Weekend (Sat with no override & no Sat slots, or Sun) -> weekend
 */
export function getEffectiveDayInfo(dateIso, state = {}) {
  const profile = state.profile || {};
  const timetable = state.timetable || {};
  const timeSlots = state.timeSlots || [];
  const holidays = state.holidays || [];
  const holidayRanges = state.holidayRanges || [];
  const dayOverrides = state.dayOverrides || {};
  const calendarEvents = state.calendarEvents || [];

  const matchingEvents = Array.isArray(calendarEvents)
    ? calendarEvents.filter((ev) => {
        if (!ev?.startDate) return false;
        const end = ev.endDate || ev.startDate;
        return dateIso >= ev.startDate && dateIso <= end;
      })
    : [];

  const rawDay = getDayShort(dateIso);

  if (!isWithinSemester(dateIso, profile)) {
    return {
      dateIso,
      mode: 'out_of_term',
      rawWeekday: rawDay,
      effectiveWeekday: rawDay,
      slots: [],
      holiday: null,
      override: null,
      calendarEvents: matchingEvents,
    };
  }

  const holiday = getNonTeachingEntryForDate(dateIso, holidays, holidayRanges);
  if (holiday) {
    return {
      dateIso,
      mode: 'holiday',
      rawWeekday: rawDay,
      effectiveWeekday: rawDay,
      slots: [],
      holiday,
      override: null,
      calendarEvents: matchingEvents,
    };
  }

  const override = dayOverrides && dayOverrides[dateIso] ? dayOverrides[dateIso] : null;
  if (override && override.followDay) {
    const followDay = override.followDay;
    return {
      dateIso,
      mode: 'override',
      rawWeekday: rawDay,
      effectiveWeekday: followDay,
      slots: normalizeDaySlots(timetable[followDay], timeSlots),
      holiday: null,
      override: {
        followDay,
        label: override.label || `Instruction Day (${followDay} Timetable)`,
        confidence: override.confidence || 'high',
        reason: override.reason || null,
      },
      calendarEvents: matchingEvents,
    };
  }

  if (WEEKDAYS_MON_FRI.includes(rawDay)) {
    return {
      dateIso,
      mode: 'regular',
      rawWeekday: rawDay,
      effectiveWeekday: rawDay,
      slots: normalizeDaySlots(timetable[rawDay], timeSlots),
      holiday: null,
      override: null,
      calendarEvents: matchingEvents,
    };
  }

  const satSlots = normalizeDaySlots(timetable.Sat, timeSlots);
  if (rawDay === 'Sat' && satSlots.length > 0) {
    return {
      dateIso,
      mode: 'regular',
      rawWeekday: 'Sat',
      effectiveWeekday: 'Sat',
      slots: satSlots,
      holiday: null,
      override: null,
      calendarEvents: matchingEvents,
    };
  }

  return {
    dateIso,
    mode: 'weekend',
    rawWeekday: rawDay,
    effectiveWeekday: rawDay,
    slots: [],
    holiday: null,
    override: null,
    calendarEvents: matchingEvents,
  };
}

/**
 * Normalize & deduplicate `holidays` + `holidayRanges` into a single array of
 * `{ id, startDate, endDate, label, category }`.
 */
export function mergeHolidayLists(holidays = [], holidayRanges = []) {
  const out = [];
  const seen = new Set();
  const pushItem = (raw, idx) => {
    if (!raw || typeof raw !== 'object') return;
    const startDate = String(raw.startDate || raw.start || raw.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return;
    const rawEnd = String(raw.endDate || raw.end || startDate).trim();
    const endDate = /^\d{4}-\d{2}-\d{2}$/.test(rawEnd) && rawEnd >= startDate ? rawEnd : startDate;
    const label = String(raw.label || raw.name || 'Holiday').trim() || 'Holiday';
    const category = String(raw.category || raw.type || raw.kind || 'holiday').trim() || 'holiday';
    const key = `${startDate}|${endDate}|${label.toLowerCase()}|${category.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      ...raw,
      id: raw.id || `non_teach_${startDate}_${idx}`,
      startDate,
      endDate,
      label,
      category,
    });
  };
  if (Array.isArray(holidays)) holidays.forEach((h, i) => pushItem(h, i));
  if (Array.isArray(holidayRanges)) holidayRanges.forEach((r, i) => pushItem(r, i + 1000));
  return out;
}

/**
 * Dynamic Bridge-Day & Long-Weekend Radar.
 * Finds every working day D within [max(fromDate, semesterStart), min(fromDate + maxLookaheadDays, semesterEnd)]
 * flanked on both sides (D - 1 and D + 1) by off-days (weekend without override, 0-class Sat without override,
 * or holiday). Respects working-day overrides strictly (e.g., Sat Jan 9 -> Tue is NEVER an off-day).
 */
export function findUpcomingBridgeDays({
  fromDate,
  semesterStart = '',
  semesterEnd = '',
  holidays = [],
  holidayRanges = [],
  dayOverrides = {},
  timetable = {},
  timeSlots = [],
  maxLookaheadDays = 45,
} = {}) {
  if (!fromDate || !semesterEnd) return [];
  const mergedHolidays = mergeHolidayLists(holidays, holidayRanges);
  const scanStart = semesterStart && fromDate < semesterStart ? semesterStart : fromDate;
  const maxEnd = addDays(fromDate, Math.max(1, Number(maxLookaheadDays) || 45));
  const scanEnd = maxEnd < semesterEnd ? maxEnd : semesterEnd;
  if (scanStart > scanEnd) return [];

  const simState = {
    profile: { semesterStart, semesterEnd },
    holidays: mergedHolidays,
    dayOverrides: dayOverrides || {},
    timetable: timetable || {},
    timeSlots: timeSlots || [],
  };

  const inspectOffDay = (dateIso) => {
    const holiday = getNonTeachingEntryForDate(dateIso, mergedHolidays);
    if (holiday) return { isOff: true, holidayLabel: holiday.label || 'Holiday' };

    const override = dayOverrides && dayOverrides[dateIso] ? dayOverrides[dateIso] : null;
    if (override && override.followDay) {
      const ovSlots = normalizeDaySlots(timetable[override.followDay], timeSlots);
      return { isOff: ovSlots.length === 0, holidayLabel: null };
    }

    const rawDay = getDayShort(dateIso);
    if (rawDay === 'Sun') return { isOff: true, holidayLabel: null };
    if (rawDay === 'Sat') {
      const satSlots = normalizeDaySlots(timetable.Sat, timeSlots);
      return { isOff: satSlots.length === 0, holidayLabel: null };
    }

    const regSlots = normalizeDaySlots(timetable[rawDay], timeSlots);
    return { isOff: regSlots.length === 0, holidayLabel: null };
  };

  const candidates = eachDateInRange(scanStart, scanEnd, 180);
  const results = [];

  for (let i = 0; i < candidates.length; i += 1) {
    const d = candidates[i];
    const info = getEffectiveDayInfo(d, simState);
    if (info.mode === 'out_of_term' || info.mode === 'holiday' || info.slots.length === 0) {
      continue;
    }

    const prevCheck = inspectOffDay(addDays(d, -1));
    const nextCheck = inspectOffDay(addDays(d, 1));
    if (!prevCheck.isOff || !nextCheck.isOff) continue;

    let streakStart = d;
    let streakEnd = d;
    let holidayLabel = prevCheck.holidayLabel || nextCheck.holidayLabel || null;

    // Walk backward across consecutive off-days
    for (let step = 1; step <= 14; step += 1) {
      const probe = addDays(d, -step);
      const chk = inspectOffDay(probe);
      if (!chk.isOff) break;
      streakStart = probe;
      if (!holidayLabel && chk.holidayLabel) holidayLabel = chk.holidayLabel;
    }

    // Walk forward across consecutive off-days
    for (let step = 1; step <= 14; step += 1) {
      const probe = addDays(d, step);
      const chk = inspectOffDay(probe);
      if (!chk.isOff) break;
      streakEnd = probe;
      if (!holidayLabel && chk.holidayLabel) holidayLabel = chk.holidayLabel;
    }

    const streakDates = eachDateInRange(streakStart, streakEnd, 31);
    const offStreakDays = Math.max(3, streakDates.length);

    results.push({
      date: d,
      weekday: info.rawWeekday,
      effectiveWeekday: info.effectiveWeekday,
      offStreakDays,
      streakStart,
      streakEnd,
      label: `${offStreakDays}-Day Weekend`,
      shortLabel: `${offStreakDays}-Day Weekend (${formatPrettyDate(d).replace(/^[A-Za-z]+,\s*/, '')})`,
      holidayLabel,
      classesCount: info.slots.length,
    });
  }

  return results;
}

function getSlotClockBounds(entry, subject, timeSlots = []) {
  const slotIdx = timeSlots.findIndex((s) => s.id === entry.slotId);
  const span = getSlotSpanCount(entry, subject, timeSlots);
  const merged = getMergedTimeRange(slotIdx, span, timeSlots, entry);
  const startMin = parseClockMinutes(merged.start);
  const endMin = parseClockMinutes(merged.end);
  return { slotIdx, span, merged, startMin, endMin };
}

function resolveDayEntriesSorted(dateIso, stateObj, subjectMap, timeSlots) {
  const info = getEffectiveDayInfo(dateIso, stateObj);
  if (!info.slots || info.slots.length === 0) return { info, entries: [] };
  const enriched = info.slots
    .map((entry) => {
      const subject = subjectMap[entry.subjectId];
      if (!subject) return null;
      const bounds = getSlotClockBounds(entry, subject, timeSlots);
      const customW = Number(entry?.customWeight);
      const subW = Number(subject?.weight);
      const weight =
        Number.isFinite(customW) && customW > 0
          ? customW
          : Number.isFinite(subW) && subW > 0
          ? subW
          : 1;
      return {
        entry,
        subject,
        weight,
        slotIdx: bounds.slotIdx,
        span: bounds.span,
        timeLabel: bounds.merged.label,
        startMin: bounds.startMin,
        endMin: bounds.endMin,
      };
    })
    .filter(Boolean)
    .sort((a, b) => {
      if (a.startMin !== null && b.startMin !== null && a.startMin !== b.startMin) {
        return a.startMin - b.startMin;
      }
      return (a.slotIdx >= 0 ? a.slotIdx : 99) - (b.slotIdx >= 0 ? b.slotIdx : 99);
    });
  return { info, entries: enriched };
}

function findNextClassAfter(startDateIso, stateObj, subjectMap, timeSlots, semesterEnd, maxDays = 30) {
  let probe = startDateIso;
  for (let i = 0; i < maxDays; i += 1) {
    if (semesterEnd && probe > semesterEnd) return null;
    const { info, entries } = resolveDayEntriesSorted(probe, stateObj, subjectMap, timeSlots);
    if (entries.length > 0) {
      return { date: probe, info, first: entries[0], count: entries.length };
    }
    probe = addDays(probe, 1);
  }
  return null;
}

/**
 * Pure IST-aware Live Class Beacon selector:
 *   - State A: pre-semester (nowIst.dateStr < semesterStart)
 *   - State B: live (startMin <= nowMin < endMin)
 *   - State C: upcoming (nowMin < startMin)
 *   - State D: done / holiday / off-day
 */
export function getLiveClassBeacon({
  nowIst,
  semesterStart = '',
  semesterEnd = '',
  timetable = {},
  timeSlots = [],
  subjects = [],
  holidays = [],
  holidayRanges = [],
  dayOverrides = {},
  attendanceLogs = {},
  subjectStats = {},
  targetPct = 75,
  evaluateVerdict = null,
} = {}) {
  const dateStr = nowIst?.dateStr || '';
  const nowMin = Number.isFinite(nowIst?.minutesFromMidnight) ? nowIst.minutesFromMidnight : 0;
  if (!dateStr) return null;

  const mergedHolidays = mergeHolidayLists(holidays, holidayRanges);
  const subjectMap = Object.fromEntries((subjects || []).map((s) => [s.id, s]));
  const simState = {
    profile: { semesterStart, semesterEnd },
    timetable: timetable || {},
    timeSlots: timeSlots || [],
    holidays: mergedHolidays,
    dayOverrides: dayOverrides || {},
  };

  const makeVerdict = (item) => {
    if (!item || typeof evaluateVerdict !== 'function') return null;
    return evaluateVerdict({
      subject: item.subject,
      stats: subjectStats?.[item.subject.id] || {},
      weight: item.weight,
      targetPct,
    });
  };

  // State A: Pre-Semester preview of Day-1 First Class
  if (semesterStart && dateStr < semesterStart) {
    const day1 = findNextClassAfter(semesterStart, simState, subjectMap, timeSlots, semesterEnd, 14);
    const first = day1?.first || null;
    return {
      mode: 'pre-semester',
      targetDate: day1?.date || semesterStart,
      nextClass: first,
      classesCount: day1?.count || 0,
      message: `Day-1 First Class · ${formatPrettyDate(day1?.date || semesterStart)}`,
      verdict: makeVerdict(first),
    };
  }

  const { info: todayInfo, entries: todayEntries } = resolveDayEntriesSorted(
    dateStr,
    simState,
    subjectMap,
    timeSlots
  );

  // State D (holiday / off-day)
  if (todayInfo.mode === 'holiday') {
    const next = findNextClassAfter(addDays(dateStr, 1), simState, subjectMap, timeSlots, semesterEnd);
    return {
      mode: 'holiday',
      holidayLabel: todayInfo.holiday?.label || 'Holiday',
      nextScheduledDate: next?.date || null,
      nextClass: next?.first || null,
      verdict: makeVerdict(next?.first || null),
    };
  }

  if (todayInfo.mode === 'weekend' || todayInfo.mode === 'out_of_term' || todayEntries.length === 0) {
    const next = findNextClassAfter(addDays(dateStr, 1), simState, subjectMap, timeSlots, semesterEnd);
    return {
      mode: 'off-day',
      nextScheduledDate: next?.date || null,
      nextClass: next?.first || null,
      verdict: makeVerdict(next?.first || null),
    };
  }

  const dayLogs = attendanceLogs?.[dateStr] || [];
  const findExistingLog = (entry) =>
    dayLogs.find(
      (l) =>
        !l.isExtra &&
        (l.timetableEntryId === entry.id ||
          (l.slotId === entry.slotId && l.subjectId === entry.subjectId))
    ) || null;

  // State B: Active class happening right now
  const liveItem = todayEntries.find(
    (item) => item.startMin !== null && item.endMin !== null && nowMin >= item.startMin && nowMin < item.endMin
  );
  if (liveItem) {
    return {
      mode: 'live',
      dateStr,
      slot: liveItem,
      minutesRemaining: Math.max(1, liveItem.endMin - nowMin),
      existingLog: findExistingLog(liveItem.entry),
      verdict: makeVerdict(liveItem),
    };
  }

  // State C: Next class later today
  const upcomingItem = todayEntries.find(
    (item) => item.startMin !== null && nowMin < item.startMin
  );
  if (upcomingItem) {
    return {
      mode: 'upcoming',
      dateStr,
      slot: upcomingItem,
      minutesUntilStart: Math.max(1, upcomingItem.startMin - nowMin),
      existingLog: findExistingLog(upcomingItem.entry),
      verdict: makeVerdict(upcomingItem),
    };
  }

  // State D: Done for today
  const next = findNextClassAfter(addDays(dateStr, 1), simState, subjectMap, timeSlots, semesterEnd);
  return {
    mode: 'done',
    nextScheduledDate: next?.date || null,
    nextClass: next?.first || null,
    verdict: makeVerdict(next?.first || null),
  };
}

/**
 * Pure planner for "Mark All Present Today":
 * - Strictly blocks pre-semester writes (dateIso < semesterStart)
 * - Respects dayOverrides & holidays
 * - ONLY targets unlogged slots (never overwrites existing Absent / OD / Cancelled / Present)
 */
export function planMarkAllPresentForDate({ dateIso, state = {}, existingDayLogs = [] } = {}) {
  const semStart = state.profile?.semesterStart || '';
  if (semStart && dateIso < semStart) {
    return {
      blocked: true,
      reason: 'pre-semester',
      semesterStart: semStart,
      totalScheduled: 0,
      alreadyLoggedCount: 0,
      unloggedSlots: [],
      allLogged: false,
    };
  }

  const info = getEffectiveDayInfo(dateIso, state);
  const scheduled = info.slots || [];
  const logsArr = Array.isArray(existingDayLogs) ? existingDayLogs : [];

  const isLogged = (ttEntry) =>
    logsArr.some(
      (l) =>
        !l.isExtra &&
        (l.timetableEntryId === ttEntry.id ||
          (l.slotId === ttEntry.slotId && l.subjectId === ttEntry.subjectId))
    );

  const unloggedSlots = scheduled.filter((ttEntry) => !isLogged(ttEntry));
  const alreadyLoggedCount = scheduled.length - unloggedSlots.length;

  return {
    blocked: false,
    reason: scheduled.length === 0 ? (info.mode === 'holiday' ? 'holiday' : 'no-classes') : null,
    totalScheduled: scheduled.length,
    alreadyLoggedCount,
    unloggedSlots,
    allLogged: scheduled.length > 0 && unloggedSlots.length === 0,
  };
}
