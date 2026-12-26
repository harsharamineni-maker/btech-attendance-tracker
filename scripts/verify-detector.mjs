import assert from 'node:assert/strict';
import {
  validateAndSanitizeCalendar,
  validateAndSanitizeTimetable,
} from '../api/_scheduleValidator.js';
import {
  eachDateInRange,
  getNonTeachingEntryForDate,
  isNonTeachingDate,
  parseLocalDate,
} from '../src/utils/dateUtils.js';
import { getEffectiveDayInfo } from '../src/utils/scheduleEngine.js';
import { getSubjectWiseSummary } from '../src/utils/attendanceMath.js';

// 1. Timetable Validator Fixtures
const ttResult = validateAndSanitizeTimetable(
  {
    detectedFormat: 'grid',
    courseCatalog: [
      { code: 'CSLA103', fullName: 'Discrete Mathematics', examSlot: 'C' },
      { code: 'ECLA101', fullName: 'Basics of Electronics Engineering', examSlot: 'E' },
      { code: 'CSLA104', fullName: 'Digital Logic Design', examSlot: 'D' },
      { code: 'SAA102', fullName: 'Health Info & Sports II', examSlot: null },
    ],
    expectedManifest: [
      { code: 'CSLA103', name: 'Discrete Mathematics', type: 'Lab', batches: ['P1'] },
      { code: 'ECLA101', name: 'Basics of Electronics Engineering', type: 'Lab', batches: ['P2'] },
      { code: 'CSLA104', name: 'Digital Logic Design', type: 'Tutorial', batches: ['T2'] },
    ],
    entries: [
      // Slot 9 Tutorial in 12h PM notation -> must normalize to 17:00-17:55 and be retained
      {
        day: 'Wed',
        startTime: '5:00 PM',
        endTime: '5:55 PM',
        subjectCode: 'CSLA104',
        subjectName: 'CSLA104',
        type: 'Tutorial',
        weight: 1,
        batches: ['T2'],
      },
      // Compound slash-paired 2h morning Lab -> splits positionally into P1 & P2
      {
        day: 'Mon',
        startTime: '10:00 AM',
        endTime: '11:55 AM',
        subjectCode: 'CSLA103 / ECLA101',
        subjectName: 'CSLA103 / ECLA101',
        type: 'Lab',
        weight: 2,
        batches: ['P1', 'P2'],
      },
      // Merged-lab 11:00–12:55 lunch-crossing continuation ghost -> must be discarded
      {
        day: 'Mon',
        startTime: '11:00',
        endTime: '12:55',
        subjectCode: 'ECLA101',
        subjectName: 'ECLA101',
        type: 'Lab',
        weight: 2,
        batches: ['P2'],
      },
      // Shared multi-batch Lab whose catalog title should enrich from SAA102 -> Health Info & Sports II
      {
        day: 'Fri',
        startTime: '10:00',
        endTime: '11:55',
        subjectCode: 'SAA102',
        subjectName: 'SAA102',
        type: 'Lab',
        weight: 2,
        batches: ['P1', 'P2'],
      },
      // Out-of-order early Friday Lecture -> must sort chronologically before 10:00 Lab
      {
        day: 'Fri',
        startTime: '8:00 AM',
        endTime: '8:55 AM',
        subjectCode: 'CSLA104',
        subjectName: 'CSLA104',
        type: 'Lecture',
        weight: 1,
        batches: [],
      },
    ],
  },
  { practicalBatch: 'P2', tutorialBatch: 'T2' }
);

// Verify positional slash expansion
const monEntries = ttResult.entries.filter((e) => e.day === 'Mon');
assert.equal(monEntries.length, 2, 'Monday must have split CSLA103(P1) and ECLA101(P2), zero 11:00 ghost');
assert.deepEqual(monEntries.find((e) => e.subjectCode === 'CSLA103').batches, ['P1']);
assert.deepEqual(monEntries.find((e) => e.subjectCode === 'ECLA101').batches, ['P2']);
assert.equal(
  ttResult.entries.some((e) => e.startTime === '11:00' && e.subjectCode === 'ECLA101'),
  false,
  '11:00-12:55 lunch-crossing continuation ghost must be discarded'
);

// Verify Slot 9 17:00 Tutorial retention & 24h conversion
const wedTut = ttResult.entries.find((e) => e.day === 'Wed' && e.subjectCode === 'CSLA104');
assert.ok(wedTut, 'Slot 9 Wednesday tutorial must be preserved');
assert.equal(wedTut.startTime, '17:00');
assert.equal(wedTut.endTime, '17:55');
assert.equal(wedTut.subjectName, 'Digital Logic Design');

// Verify SAA102 enrichment & chronological sorting on Friday
const friEntries = ttResult.entries.filter((e) => e.day === 'Fri');
assert.equal(friEntries[0].startTime, '08:00');
assert.equal(friEntries[1].startTime, '10:00');
assert.equal(friEntries[1].subjectName, 'Health Info & Sports II');
assert.ok(ttResult.autoFixes.length >= 2, 'Expected autoFixes recorded for slash split & ghost removal');

// 2. Calendar Validator Fixtures
const calResult = validateAndSanitizeCalendar({
  academicTerm: 'Summer 2027',
  semesterStart: '2027-01-04',
  lastTeachingDate: '2027-04-21',
  holidays: [
    { label: 'Mid-Sem Exams', startDate: '2027-02-19', endDate: '2027-02-27', kind: 'exam_break' },
    { label: 'Republic Day', startDate: '2027-01-26', endDate: '2027-01-26', kind: 'public_holiday' },
  ],
  dayOverrides: [
    // Footnote omitted "January" -> AI produced Mar 9 (Tue) and Mar 16 (Tue)
    { date: '2027-03-09', followDay: 'Tue', label: 'Working Saturday (Tue)', confidence: 'high' },
    { date: '2027-03-16', followDay: 'Thu', label: 'Working Saturday (Thu)', confidence: 'high' },
    { date: '2027-03-20', followDay: 'Fri', label: 'Working Saturday (Fri)', confidence: 'high' },
    { date: '2027-03-27', followDay: 'Fri', label: 'Working Saturday (Fri)', confidence: 'high' },
  ],
  examSlots: [{ slot: 'A', midSemDate: '2027-02-19', endSemDate: '2027-05-03' }],
});

assert.equal(calResult.semesterStart, '2027-01-04');
assert.equal(calResult.lastTeachingDate, '2027-04-21');
assert.equal(calResult.holidays[0].startDate, '2027-01-26', 'Holidays sorted chronologically');
assert.equal(calResult.holidays[1].startDate, '2027-02-19');
assert.deepEqual(
  calResult.dayOverrides.map((o) => o.date),
  ['2027-01-09', '2027-01-16', '2027-03-20', '2027-03-27'],
  'Mar 9 and Mar 16 non-Saturdays must auto-correct to Jan 9 and Jan 16 Saturdays'
);
assert.equal(calResult.dayOverrides[0].confidence, 'medium');
assert.equal(calResult.defects.length, 0, 'All calendar invariants should pass cleanly');
assert.ok(calResult.autoFixes.some((f) => f.includes('Jan 9, 2027')));

// 3. holidayRanges non-teaching enforcement (exam_break & vacation NOT duplicated in holidays)
const testHolidayRanges = [
  { id: 'mid', label: 'Mid-Semester Examinations', startDate: '2027-02-22', endDate: '2027-03-02', category: 'exam_break' },
  { id: 'prep', label: 'Preparation Break', startDate: '2027-04-22', endDate: '2027-04-25', category: 'holiday' },
  { id: 'endsem', label: 'End-Semester Examinations', startDate: '2027-04-26', endDate: '2027-05-04', category: 'exam_break' },
];
const testState = {
  profile: { semesterStart: '2027-01-04', semesterEnd: '2027-05-04', targetPercentage: 75 },
  subjects: [{ id: 'CSLA102-L', code: 'CSLA102', name: 'DSPD', type: 'Lecture', weight: 1 }],
  timeSlots: [{ id: 'slot_1', label: '08:00 – 08:55', startTime: '08:00', endTime: '08:55' }],
  timetable: {
    Mon: [{ id: 'm1', slotId: 'slot_1', subjectId: 'CSLA102-L', weight: 1 }],
    Tue: [{ id: 't1', slotId: 'slot_1', subjectId: 'CSLA102-L', weight: 1 }],
    Wed: [{ id: 'w1', slotId: 'slot_1', subjectId: 'CSLA102-L', weight: 1 }],
    Thu: [{ id: 'th1', slotId: 'slot_1', subjectId: 'CSLA102-L', weight: 1 }],
    Fri: [{ id: 'f1', slotId: 'slot_1', subjectId: 'CSLA102-L', weight: 1 }],
    Sat: [],
  },
  holidays: [],
  holidayRanges: testHolidayRanges,
  dayOverrides: {},
  logs: {},
};

const blockedRanges = [
  ...eachDateInRange('2027-02-22', '2027-03-02'),
  ...eachDateInRange('2027-04-22', '2027-05-04'),
];
let workingDaysInBlocked = 0;
for (const d of blockedRanges) {
  assert.equal(isNonTeachingDate(d, testState.holidays, testState.holidayRanges), true, `Expected ${d} to be non-teaching`);
  const info = getEffectiveDayInfo(d, testState);
  assert.equal(info.mode, 'holiday', `Expected mode=holiday on ${d}`);
  assert.equal(info.slots.length, 0, `Expected 0 scheduled classes on ${d}`);
  const dayOfWeek = parseLocalDate(d).getDay();
  if (!isNonTeachingDate(d, testState.holidays, testState.holidayRanges) && dayOfWeek !== 0) {
    workingDaysInBlocked += 1;
  }
}
assert.equal(workingDaysInBlocked, 0, 'Expected 0 working days inside exam_break / holidayRanges');
assert.equal(testState.profile.semesterEnd, '2027-05-04', 'semesterEnd must remain 2027-05-04');
assert.equal(
  getNonTeachingEntryForDate('2027-04-28', [], testHolidayRanges)?.label,
  'End-Semester Examinations'
);

// Compare projected total classes with & without holidayRanges: exact Mon-Fri days in blocked ranges removed
const summaryWithRanges = getSubjectWiseSummary(
  testState.subjects,
  testState.logs,
  testState.profile,
  {},
  testState.timetable,
  testState.holidays,
  '2027-01-04',
  testState.dayOverrides,
  {},
  testState.holidayRanges
);
const summaryWithoutRanges = getSubjectWiseSummary(
  testState.subjects,
  testState.logs,
  testState.profile,
  {},
  testState.timetable,
  [],
  '2027-01-04',
  {},
  {},
  []
);
const blockedWeekdays = blockedRanges.filter((d) => {
  const dow = parseLocalDate(d).getDay();
  return dow >= 1 && dow <= 5;
}).length;
assert.equal(
  summaryWithoutRanges.subjectStatsMap['CSLA102-L'].totalSemesterSessions -
    summaryWithRanges.subjectStatsMap['CSLA102-L'].totalSemesterSessions,
  blockedWeekdays,
  'Projection must exclude every Mon-Fri date inside holidayRanges'
);

// Confirm 0 scheduled classes when projecting strictly inside 2027-04-22..2027-05-04
const endExamWindow = getSubjectWiseSummary(
  testState.subjects,
  {},
  { semesterStart: '2027-04-22', semesterEnd: '2027-05-04', targetPercentage: 75 },
  {},
  testState.timetable,
  [],
  '2027-04-22',
  {},
  {},
  testHolidayRanges
);
assert.equal(endExamWindow.subjectStatsMap['CSLA102-L'].totalSemesterSessions, 0);

console.log('ALL_4LAYER_DETECTOR_ASSERTIONS_PASSED');
