import { getDayShort, getHolidayForDate, isWithinSemester } from './dateUtils.js';

const WEEKDAYS_MON_FRI = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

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
  const holidays = state.holidays || [];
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

  const holiday = getHolidayForDate(dateIso, holidays);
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
      slots: Array.isArray(timetable[followDay]) ? timetable[followDay] : [],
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
      slots: Array.isArray(timetable[rawDay]) ? timetable[rawDay] : [],
      holiday: null,
      override: null,
      calendarEvents: matchingEvents,
    };
  }

  if (rawDay === 'Sat' && Array.isArray(timetable.Sat) && timetable.Sat.length > 0) {
    return {
      dateIso,
      mode: 'regular',
      rawWeekday: 'Sat',
      effectiveWeekday: 'Sat',
      slots: timetable.Sat,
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
