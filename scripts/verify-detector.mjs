import assert from 'node:assert/strict';
import {
  validateAndSanitizeCalendar,
  validateAndSanitizeTimetable,
} from '../api/_scheduleValidator.js';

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

console.log('ALL_4LAYER_DETECTOR_ASSERTIONS_PASSED');
