import { addDays, getDayShort, toLocalISO } from '../utils/dateUtils';
import { getEntryWeight } from '../utils/attendanceMath';
import { DEFAULT_TIME_SLOTS } from '../utils/storage';

/**
 * Generates a realistic B.Tech CSE demo state relative to today's date,
 * including Safe (>=80%), Borderline (75-79.9%), and Danger (<75%) subjects,
 * recent logs, and tomorrow's classes ready for proactive risk alerts.
 */
export function buildDemoBTechState() {
  const todayIso = toLocalISO();
  const yesterdayIso = addDays(todayIso, -1);
  const twoDaysAgoIso = addDays(todayIso, -2);
  const threeDaysAgoIso = addDays(todayIso, -3);
  const fourDaysAgoIso = addDays(todayIso, -4);
  const tomorrowIso = addDays(todayIso, 1);

  const todayDay = getDayShort(todayIso);
  const tomorrowDay = getDayShort(tomorrowIso);

  const subjects = [
    {
      id: 'sub_dsa',
      name: 'Data Structures & Algorithms',
      code: 'CS201',
      type: 'Lecture',
      weight: 1,
      initialAttended: 22,
      initialTotal: 25, // ~88% Safe
    },
    {
      id: 'sub_dsa_lab',
      name: 'DSA Programming Lab',
      code: 'CS201L',
      type: 'Lab',
      weight: 2,
      initialAttended: 13,
      initialTotal: 17, // 76.5% Borderline -> skipping 2h lab drops to 13/19 = 68.4%!
    },
    {
      id: 'sub_dm',
      name: 'Discrete Mathematics',
      code: 'MA203',
      type: 'Tutorial',
      weight: 1,
      initialAttended: 17,
      initialTotal: 22, // 77.3% Borderline
    },
    {
      id: 'sub_dld',
      name: 'Digital Logic Design',
      code: 'EC204',
      type: 'Lecture',
      weight: 1,
      initialAttended: 13,
      initialTotal: 20, // 65.0% Danger Zone
    },
    {
      id: 'sub_os',
      name: 'Operating Systems',
      code: 'CS205',
      type: 'Lecture',
      weight: 1,
      initialAttended: 19,
      initialTotal: 22, // 86.4% Safe
    },
  ];

  const timetable = {
    Mon: [
      { id: 'tt_mon_1', slotId: 'slot_1', subjectId: 'sub_dsa', durationSlots: 1 },
      { id: 'tt_mon_2', slotId: 'slot_2', subjectId: 'sub_dm', durationSlots: 1 },
      { id: 'tt_mon_3', slotId: 'slot_5', subjectId: 'sub_dsa_lab', durationSlots: 2 },
    ],
    Tue: [
      { id: 'tt_tue_1', slotId: 'slot_1', subjectId: 'sub_dld', durationSlots: 1 },
      { id: 'tt_tue_2', slotId: 'slot_3', subjectId: 'sub_os', durationSlots: 1 },
      { id: 'tt_tue_3', slotId: 'slot_4', subjectId: 'sub_dsa', durationSlots: 1 },
    ],
    Wed: [
      { id: 'tt_wed_1', slotId: 'slot_2', subjectId: 'sub_dm', durationSlots: 1 },
      { id: 'tt_wed_2', slotId: 'slot_3', subjectId: 'sub_dld', durationSlots: 1 },
      { id: 'tt_wed_3', slotId: 'slot_5', subjectId: 'sub_dsa_lab', durationSlots: 2 },
    ],
    Thu: [
      { id: 'tt_thu_1', slotId: 'slot_1', subjectId: 'sub_dsa', durationSlots: 1 },
      { id: 'tt_thu_2', slotId: 'slot_2', subjectId: 'sub_os', durationSlots: 1 },
      { id: 'tt_thu_3', slotId: 'slot_4', subjectId: 'sub_dld', durationSlots: 1 },
    ],
    Fri: [
      { id: 'tt_fri_1', slotId: 'slot_1', subjectId: 'sub_os', durationSlots: 1 },
      { id: 'tt_fri_2', slotId: 'slot_2', subjectId: 'sub_dm', durationSlots: 1 },
      { id: 'tt_fri_3', slotId: 'slot_5', subjectId: 'sub_dsa_lab', durationSlots: 2 },
    ],
    Sat: [
      { id: 'tt_sat_1', slotId: 'slot_2', subjectId: 'sub_dsa', durationSlots: 1 },
      { id: 'tt_sat_2', slotId: 'slot_3', subjectId: 'sub_dld', durationSlots: 1 },
    ],
  };

  // Ensure Today and Tomorrow have engaging classes even if today is Sunday/Saturday
  if (todayDay === 'Sun') {
    // No problem, calendar & simulator still work, and Mon (tomorrow) has DSA Lab!
  }
  // Make sure tomorrow (if Mon-Sat) includes DSA Lab so proactive risk alert demonstrates immediately
  if (tomorrowDay !== 'Sun') {
    const hasLabTomorrow = (timetable[tomorrowDay] || []).some(
      (item) => item.subjectId === 'sub_dsa_lab'
    );
    if (!hasLabTomorrow) {
      timetable[tomorrowDay] = [
        ...(timetable[tomorrowDay] || []),
        {
          id: `tt_${tomorrowDay.toLowerCase()}_lab`,
          slotId: 'slot_5',
          subjectId: 'sub_dsa_lab',
          durationSlots: 2,
        },
      ];
    }
  }

  // Add realistic recent logs relative to today's local date (leaving the most recent scheduled past day partially unmarked)
  const logs = {};
  const pastCandidates = [fourDaysAgoIso, threeDaysAgoIso, twoDaysAgoIso, yesterdayIso];
  const scheduledPastDates = pastCandidates.filter(
    (dIso) => (timetable[getDayShort(dIso)] || []).length > 0
  );
  const partialDayIso = scheduledPastDates[scheduledPastDates.length - 1] || null;

  scheduledPastDates.forEach((dIso, idx) => {
    const dayName = getDayShort(dIso);
    const entries = timetable[dayName] || [];
    const subMap = Object.fromEntries(subjects.map((s) => [s.id, s]));

    if (dIso === partialDayIso && entries.length > 1) {
      // Leave remaining classes on the most recent past scheduled day unmarked to showcase AlertsBanner
      const first = entries[0];
      const sub = subMap[first.subjectId];
      logs[dIso] = [
        {
          id: `demo_log_${dIso}_${first.id}`,
          timetableEntryId: first.id,
          subjectId: first.subjectId,
          slotId: first.slotId,
          weight: getEntryWeight(first, sub),
          status: 'present',
          isExtra: false,
          timestamp: Date.now() - 86400000,
        },
      ];
      return;
    }

    logs[dIso] = entries.map((tt, slotIdx) => {
      const sub = subMap[tt.subjectId];
      const weight = getEntryWeight(tt, sub);
      let status = 'present';
      if (idx === 0 && sub?.id === 'sub_dld') status = 'absent';
      if (idx === 1 && slotIdx === 1) status = 'cancelled';
      return {
        id: `demo_log_${dIso}_${tt.id}`,
        timetableEntryId: tt.id,
        subjectId: tt.subjectId,
        slotId: tt.slotId,
        weight,
        status,
        isExtra: false,
        timestamp: Date.now() - (scheduledPastDates.length - idx) * 86400000,
      };
    });
  });

  return {
    profile: {
      studentName: 'Aarav Verma',
      branch: 'B.Tech CSE — Sem 4',
      semesterStart: addDays(todayIso, -55),
      semesterEnd: addDays(todayIso, 35),
      trackingStartDate: addDays(todayIso, -4),
      targetPercentage: 75,
      overrideTarget: false,
      odCountsAsPresent: true,
      onboardingCompleted: true,
    },
    subjects,
    timeSlots: DEFAULT_TIME_SLOTS,
    timetable,
    logs,
    holidays: [],
    notifications: {
      enabled: false,
      reminderTime: '18:30',
      lastNotifiedDate: null,
    },
  };
}
