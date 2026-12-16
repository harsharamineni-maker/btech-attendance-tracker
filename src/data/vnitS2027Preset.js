/**
 * Verified Static Preset for VNIT Nagpur — 1st Year B.Tech Summer 2027 (Sem 2)
 * Cross-verified against Next_Sem_Timetable_Typed_Reconstruction_UPDATED.pdf (Pages 1–8)
 * and the VNIT S2027 Revised Academic Calendar.
 */

export const VNIT_S2027_CALENDAR = {
  semesterLabel: 'Summer 2027 (Sem 2)',
  semesterStart: '2027-01-04',
  lastTeachingDate: '2027-04-21',
  midSemRange: {
    start: '2027-02-22',
    end: '2027-03-02',
    label: 'Mid-Semester Exams',
  },
  endSemRange: {
    start: '2027-04-26',
    end: '2027-05-04',
    label: 'End-Semester Exams',
  },
  holidays: [
    { date: '2027-01-26', label: 'Republic Day' },
    { date: '2027-03-10', label: 'Id-ul-Fitr' },
    { date: '2027-03-23', label: 'Holi' },
    { date: '2027-03-26', label: 'Good Friday' },
    { date: '2027-04-15', label: 'Ram Navami' },
    { date: '2027-04-19', label: 'Mahavir Jayanti' },
  ],
  dayOverrides: {
    '2027-01-09': 'monday',
    '2027-01-16': 'tuesday',
    '2027-02-20': 'thursday',
    '2027-03-20': 'friday',
    '2027-03-27': 'friday',
  },
  campusEvents: [
    { startDate: '2027-01-22', endDate: '2027-01-24', label: 'Department Gathering', kind: 'campus_event' },
    { startDate: '2027-01-30', endDate: '2027-01-31', label: 'Hackathon', kind: 'campus_event' },
    { startDate: '2027-02-05', endDate: '2027-02-07', label: 'Consortium', kind: 'campus_event' },
    { startDate: '2027-02-05', endDate: '2027-02-14', label: 'Vihang', kind: 'campus_event' },
    { startDate: '2027-03-05', endDate: '2027-03-14', label: 'Institute Gathering (Squeezed Timetable)', kind: 'campus_event' },
    { startDate: '2027-04-02', endDate: '2027-04-04', label: 'Axis', kind: 'campus_event' },
  ],
};

export const VNIT_TIME_SLOTS = [
  { id: 'slot_1', label: '08:00 – 08:55', startTime: '08:00', endTime: '08:55', durationMinutes: 55 },
  { id: 'slot_2', label: '09:00 – 09:55', startTime: '09:00', endTime: '09:55', durationMinutes: 55 },
  { id: 'slot_3', label: '10:00 – 10:55', startTime: '10:00', endTime: '10:55', durationMinutes: 55 },
  { id: 'slot_4', label: '11:00 – 11:55', startTime: '11:00', endTime: '11:55', durationMinutes: 55 },
  { id: 'slot_5', label: '13:00 – 13:55', startTime: '13:00', endTime: '13:55', durationMinutes: 55 },
  { id: 'slot_6', label: '14:00 – 14:55', startTime: '14:00', endTime: '14:55', durationMinutes: 55 },
  { id: 'slot_7', label: '15:00 – 15:55', startTime: '15:00', endTime: '15:55', durationMinutes: 55 },
  { id: 'slot_8', label: '16:00 – 16:55', startTime: '16:00', endTime: '16:55', durationMinutes: 55 },
  { id: 'slot_9', label: '17:00 – 17:55', startTime: '17:00', endTime: '17:55', durationMinutes: 55 },
];

// Universal VNIT Lecture Slot Grid (Mon–Fri)
const LECTURE_SLOT_GRID = {
  A: [
    { day: 'Mon', slotId: 'slot_6' },
    { day: 'Tue', slotId: 'slot_5' },
    { day: 'Wed', slotId: 'slot_6' },
    { day: 'Fri', slotId: 'slot_5' },
  ],
  B: [
    { day: 'Mon', slotId: 'slot_7' },
    { day: 'Wed', slotId: 'slot_7' },
    { day: 'Thu', slotId: 'slot_5' },
  ],
  C: [
    { day: 'Mon', slotId: 'slot_5' },
    { day: 'Tue', slotId: 'slot_6' },
    { day: 'Thu', slotId: 'slot_8' },
  ],
  D: [
    { day: 'Tue', slotId: 'slot_7' },
    { day: 'Wed', slotId: 'slot_5' },
    { day: 'Thu', slotId: 'slot_9' },
  ],
  E: [
    { day: 'Tue', slotId: 'slot_8' },
    { day: 'Wed', slotId: 'slot_8' },
    { day: 'Fri', slotId: 'slot_9' },
  ],
  F: [
    { day: 'Tue', slotId: 'slot_9' },
    { day: 'Wed', slotId: 'slot_9' },
    { day: 'Fri', slotId: 'slot_8' },
  ],
  G: [
    { day: 'Mon', slotId: 'slot_9' },
    { day: 'Thu', slotId: 'slot_6' },
    { day: 'Fri', slotId: 'slot_6' },
  ],
  H: [
    { day: 'Mon', slotId: 'slot_8' },
    { day: 'Thu', slotId: 'slot_7' },
    { day: 'Fri', slotId: 'slot_7' },
  ],
};

// Clean human-readable course catalog from Pages 6–8
export const VNIT_COURSE_CATALOG = {
  ECLA101: { name: 'Basics of Electronics Engineering', short: 'BEE' },
  MALA112: { name: 'Digital Circuit and Computer Architecture', short: 'DCCA' },
  MALA110: { name: 'Data Structure and Applications', short: 'DSA' },
  MAPA110: { name: 'Data Structures Laboratory', short: 'DSA Lab' },
  MALA102: { name: 'Mathematics II', short: 'Math-II' },
  MALA106: { name: 'Complex Variables, Integral Transforms & PDE', short: 'Math (CIPE)' },
  MALA107: { name: 'Mathematical Methods for Engineers', short: 'Math (MME)' },
  MALA109: { name: 'Introduction to Linear Algebra', short: 'Linear Alg' },
  MALA111: { name: 'Discrete Structures and Graph Theory', short: 'DSGT' },
  CSLA102: { name: 'Data Structures and Program Design - I', short: 'DSPD-I' },
  CSLA103: { name: 'Digital Circuits and Microprocessors', short: 'DCMP' },
  CSLA104: { name: 'Discrete Mathematics and Graph Theory', short: 'DMGT' },
  ENLA102: { name: 'Introduction to Electronics Engineering', short: 'IEE' },
  ENLA103: { name: 'Linux and Scripting', short: 'Linux & Script' },
  ENLA105: { name: 'Numerical Techniques', short: 'Num Tech' },
  ENLA104: { name: 'Network Theory', short: 'Net Theory' },
  ICLA101: { name: 'Environmental Studies', short: 'Env Studies' },
  CSLA101: { name: 'Computer Programming', short: 'Comp Prog' },
  'OC/HM': { name: 'Open / Humanities Elective (OC/HM)', short: 'OC/HM' },
  HULA101: { name: 'English and Corporate Communication', short: 'Eng Comm' },
  PHLA101: { name: 'Physics', short: 'Physics' },
  PHLA103: { name: 'Physics', short: 'Physics' },
  PHPA103: { name: 'Physics Laboratory', short: 'Physics Lab' },
  PHP1XX: { name: 'Physics Lab for Mechanical Engineering', short: 'Physics Lab' },
  CMLA102: { name: 'General Biology', short: 'Gen Biology' },
  EELA101: { name: 'Electrical Engineering', short: 'Elec Engg' },
  EELA102: { name: 'Electrical Engineering', short: 'Elec Engg' },
  EEPA101: { name: 'Electrical Engineering Laboratory', short: 'Elec Lab' },
  EEPA102: { name: 'Electrical Engineering Laboratory', short: 'Elec Lab' },
  PHLA106: { name: 'Optics', short: 'Optics' },
  AMLA102: { name: 'Engineering Mechanics', short: 'Engg Mech' },
  AMPA102: { name: 'Engineering Mechanics Laboratory', short: 'Mech Lab' },
  PHLA105: { name: 'Classical Mechanics', short: 'Class Mech' },
  ECLA102: { name: 'Electronic Circuits', short: 'Elec Ckts' },
  ECLA103: { name: 'Networks and Systems', short: 'Net & Sys' },
  CHLA103: { name: 'Chemical Science for Energy Components', short: 'Chem Energy' },
  CMLA101: { name: 'Introduction to Chemical Engineering', short: 'Intro Chem' },
  CHLA101: { name: 'Chemical Science for Materials & Energy', short: 'Chem Mat' },
  CHPA102: { name: 'Chemistry Laboratory', short: 'Chem Lab' },
  MELA101: { name: 'Basic Engineering Graphics', short: 'Engg Graphics' },
  MELA102: { name: 'Basic Engineering Graphics Laboratory', short: 'Graphics Lab' },
  MEPA103: { name: 'Workshop', short: 'Workshop' },
  MEPA104: { name: 'Computer Aided Drafting and Modelling', short: 'CADM' },
  EELA103: { name: 'Digital Circuits', short: 'Dig Circuits' },
  EEPA103: { name: 'Digital Circuit Laboratory', short: 'Dig Ckt Lab' },
  EEPA104: { name: 'Electrical Workshop - I', short: 'Elec Wksp' },
  EELA105: { name: 'Measurement & Instrumentation', short: 'Meas & Inst' },
  EEPA105: { name: 'Measurement & Instrumentation Laboratory', short: 'Meas Lab' },
  'IE-XXX': { name: 'Institute Elective (IE-XXX)', short: 'Inst Elective' },
  CELA103: { name: 'Engineering Geology', short: 'Engg Geology' },
  MNLA101: { name: 'Principles and Concepts of Mining Tech', short: 'Mining Tech' },
  MNLA102: { name: 'Mine Surveying', short: 'Mine Surv' },
  MNPA102: { name: 'Mine Surveying Laboratory', short: 'Surv Lab' },
  MMLA102: { name: 'Engineering Physical Metallurgy', short: 'Phys Metal' },
  MMPA102: { name: 'Engineering Physical Metallurgy Lab', short: 'Metal Lab' },
  SAA102: { name: 'Health Info & Sports II', short: 'Sports II' },
  SAA103: { name: 'Life Skill Management', short: 'Life Skills' },
};

// All 13 VNIT B.Tech 1st-Year Branches
export const VNIT_S2027_BRANCHES = [
  {
    code: 'CSE',
    fullName: 'Computer Science and Engineering',
    sections: ['R1', 'R2'],
    batchCount: 4,
    hasTutorials: true,
    hasElective: false,
    electiveCode: null,
  },
  {
    code: 'ECE',
    fullName: 'Electronics and Communication Engineering',
    sections: ['S1', 'S2'],
    batchCount: 4,
    hasTutorials: true,
    hasElective: true,
    electiveCode: 'IE-XXX',
  },
  {
    code: 'EEE',
    fullName: 'Electrical and Electronics Engineering',
    sections: ['T1', 'T2'],
    batchCount: 4,
    hasTutorials: true,
    hasElective: true,
    electiveCode: 'IE-XXX',
  },
  {
    code: 'MEC',
    fullName: 'Mechanical Engineering',
    sections: ['U1', 'U2'],
    batchCount: 4,
    hasTutorials: true,
    hasElective: true,
    electiveCode: 'IE-XXX',
  },
  {
    code: 'CIV',
    fullName: 'Civil Engineering',
    sections: ['W1', 'W2'],
    batchCount: 4,
    hasTutorials: true,
    hasElective: true,
    electiveCode: 'IE-XXX',
  },
  {
    code: 'CME',
    fullName: 'Chemical Engineering',
    sections: ['X1', 'X2'],
    batchCount: 4,
    hasTutorials: true,
    hasElective: true,
    electiveCode: 'IE-XXX',
  },
  {
    code: 'MIN',
    fullName: 'Mining Engineering',
    sections: ['Y'],
    batchCount: 2,
    hasTutorials: true,
    hasElective: false,
    electiveCode: null,
  },
  {
    code: 'MME',
    fullName: 'Metallurgical and Materials Engineering',
    sections: ['Z1', 'Z2'],
    batchCount: 4,
    hasTutorials: true,
    hasElective: true,
    electiveCode: 'IE-XXX',
  },
  {
    code: 'MTC',
    fullName: 'Mathematics and Computing',
    sections: ['A'],
    batchCount: 1,
    hasTutorials: true,
    hasElective: false,
    electiveCode: null,
  },
  {
    code: 'AID',
    fullName: 'CSE (Artificial Intelligence & Data Science)',
    sections: ['B'],
    batchCount: 2,
    hasTutorials: true,
    hasElective: false,
    electiveCode: null,
  },
  {
    code: 'VDT',
    fullName: 'Electronics Engg. (VLSI Design & Technology)',
    sections: ['C'],
    batchCount: 2,
    hasTutorials: true,
    hasElective: false,
    electiveCode: null,
  },
  {
    code: 'BPT',
    fullName: 'Chemical Technology (Bioprocess Tech)',
    sections: ['D'],
    batchCount: 1,
    hasTutorials: false,
    hasElective: true,
    electiveCode: 'IE-XXX',
  },
  {
    code: 'EGP',
    fullName: 'Engineering Physics',
    sections: ['E'],
    batchCount: 1,
    hasTutorials: true,
    hasElective: true,
    electiveCode: 'IE-XXX',
  },
];

export function getBranchMeta(branchCode) {
  return VNIT_S2027_BRANCHES.find((b) => b.code === branchCode) || null;
}

export function getBatchOptionsForBranch(branchCode) {
  const meta = getBranchMeta(branchCode);
  if (!meta) return [];
  if (meta.batchCount === 4) {
    const [sec1, sec2] = meta.sections;
    return [
      { batch: 1, section: sec1, label: `Batch 1 (${sec1} · P1/T1)` },
      { batch: 2, section: sec1, label: `Batch 2 (${sec1} · P2/T2)` },
      { batch: 3, section: sec2, label: `Batch 3 (${sec2} · P3/T3)` },
      { batch: 4, section: sec2, label: `Batch 4 (${sec2} · P4/T4)` },
    ];
  }
  if (meta.batchCount === 2) {
    const sec = meta.sections[0];
    return [
      { batch: 1, section: sec, label: `Batch 1 (P1/T1)` },
      { batch: 2, section: sec, label: `Batch 2 (P2/T2)` },
    ];
  }
  const sec = meta.sections[0];
  return [
    {
      batch: 1,
      section: sec,
      label: meta.hasTutorials ? `Single Batch (P1/T1)` : `Single Batch (P1)`,
    },
  ];
}

// Per-branch Lecture slot assignments (Page 6)
const BRANCH_LECTURES = {
  CSE: { A: 'MALA102', B: 'CSLA102', D: 'CSLA104', E: 'ECLA101', H: 'CSLA103' },
  ECE: { A: 'IE-XXX', B: 'MALA102', C: 'AMLA102', D: 'HULA101', E: 'ECLA103', G: 'ECLA102' },
  EEE: { B: 'IE-XXX', C: 'MALA102', D: 'MELA101', E: 'EELA103', F: 'CHLA103', G: 'EELA105', H: 'ICLA101' },
  MEC: { A: 'MALA106', B: 'IE-XXX', C: 'ICLA101', D: 'EELA101', E: 'PHLA101', F: 'CSLA101' },
  CIV: { A: 'IE-XXX', B: 'HULA101', C: 'PHLA103', D: 'MALA102', G: 'CELA103', H: 'CSLA101' },
  CME: { A: 'IE-XXX', B: 'AMLA102', C: 'ICLA101', E: 'MALA102', F: 'HULA101', G: 'PHLA103', H: 'CMLA101' },
  MIN: { C: 'HULA101', D: 'ICLA101', E: 'MNLA101', F: 'MALA102', G: 'CSLA101', H: 'MNLA102' },
  MME: { A: 'MALA107', B: 'IE-XXX', C: 'CSLA101', D: 'CHLA101', E: 'EELA101', G: 'AMLA102', H: 'MMLA102' },
  MTC: { A: 'ECLA101', B: 'MALA111', C: 'MALA109', D: 'HULA101', G: 'MALA110', H: 'MALA112' },
  AID: { A: 'ECLA101', B: 'MALA102', C: 'CSLA102', G: 'CSLA103', H: 'CSLA104' },
  VDT: { B: 'MALA102', D: 'ENLA104', F: 'ENLA102', G: 'ENLA105', H: 'ICLA101' },
  BPT: { A: 'OC/HM', B: 'IE-XXX', C: 'ICLA101', D: 'CMLA102', E: 'CSLA101', G: 'HULA101', H: 'PHLA103' },
  EGP: { A: 'IE-XXX', B: 'EELA102', C: 'MALA102', D: 'CSLA101', G: 'PHLA105', H: 'PHLA106' },
};

// Day+Slot exceptions where the official PDF weekday grid omits a slot occurrence
const BRANCH_LECTURE_EXCLUSIONS = {
  VDT: new Set(['Fri:slot_7']),
};

// Helpers for compact session declarations
const lab = (day, slotId, code, batches, span = 2) => ({ day, slotId, code, batches, span });
const tut = (day, slotId, code, batches) => ({ day, slotId, code, batches });

// Per-branch Practical (2h lab blocks) & Tutorial (1h slots) schedules verified from Pages 1–5 & 7–8
const BRANCH_PRACTICALS_TUTORIALS = {
  CSE: {
    practicals: [
      lab('Mon', 'slot_3', 'CSLA103', [1]),
      lab('Mon', 'slot_3', 'ECLA101', [2]),
      lab('Mon', 'slot_3', 'CSLA102', [4]),
      lab('Tue', 'slot_3', 'ECLA101', [1]),
      lab('Tue', 'slot_3', 'CSLA102', [2]),
      lab('Tue', 'slot_3', 'CSLA103', [3]),
      lab('Wed', 'slot_3', 'CSLA102', [1]),
      lab('Wed', 'slot_3', 'ECLA101', [3]),
      lab('Wed', 'slot_3', 'CSLA103', [4]),
      lab('Thu', 'slot_3', 'SAA102', [1, 2, 3, 4]),
      lab('Fri', 'slot_3', 'CSLA103', [2]),
      lab('Fri', 'slot_3', 'CSLA102', [3]),
      lab('Fri', 'slot_3', 'ECLA101', [4]),
    ],
    tutorials: [
      tut('Mon', 'slot_5', 'CSLA104', [1]),
      tut('Mon', 'slot_9', 'CSLA102', [1]),
      tut('Tue', 'slot_6', 'MALA102', [2]),
      tut('Tue', 'slot_6', 'CSLA102', [3]),
      tut('Tue', 'slot_9', 'CSLA104', [3]),
      tut('Wed', 'slot_9', 'CSLA104', [2]),
      tut('Wed', 'slot_9', 'CSLA102', [4]),
      tut('Thu', 'slot_6', 'MALA102', [1, 3]),
      tut('Fri', 'slot_6', 'CSLA102', [2]),
      tut('Fri', 'slot_6', 'CSLA104', [4]),
      tut('Fri', 'slot_8', 'MALA102', [4]),
    ],
  },
  ECE: {
    practicals: [
      lab('Mon', 'slot_3', 'SAA103', [1, 2, 3, 4]),
      lab('Tue', 'slot_3', 'ECLA102', [2]),
      lab('Tue', 'slot_3', 'MEPA104', [4]),
      lab('Wed', 'slot_3', 'ECLA102', [1]),
      lab('Wed', 'slot_3', 'HULA101', [2, 4]),
      lab('Wed', 'slot_3', 'MEPA104', [3]),
      lab('Thu', 'slot_3', 'MEPA104', [1]),
      lab('Thu', 'slot_3', 'HULA101', [3]),
      lab('Thu', 'slot_3', 'ECLA102', [4]),
      lab('Fri', 'slot_3', 'HULA101', [1]),
      lab('Fri', 'slot_3', 'MEPA104', [2]),
      lab('Fri', 'slot_3', 'ECLA102', [3]),
    ],
    tutorials: [
      tut('Mon', 'slot_8', 'MEPA104', [2, 3]),
      tut('Tue', 'slot_9', 'ECLA102', [1]),
      tut('Tue', 'slot_9', 'MALA102', [3]),
      tut('Wed', 'slot_9', 'MEPA104', [1]),
      tut('Wed', 'slot_9', 'ECLA102', [4]),
      tut('Thu', 'slot_7', 'MALA102', [2, 4]),
      tut('Fri', 'slot_7', 'ECLA102', [2]),
      tut('Fri', 'slot_7', 'MEPA104', [4]),
      tut('Fri', 'slot_8', 'MALA102', [1]),
      tut('Fri', 'slot_8', 'ECLA102', [3]),
    ],
  },
  EEE: {
    practicals: [
      lab('Mon', 'slot_1', 'SAA103', [1, 2, 3, 4]),
      lab('Mon', 'slot_3', 'EEPA103', [1]),
      lab('Mon', 'slot_3', 'EEPA104', [2]),
      lab('Mon', 'slot_3', 'EEPA105', [3]),
      lab('Mon', 'slot_3', 'MELA102', [4]),
      lab('Tue', 'slot_1', 'EEPA105', [1]),
      lab('Tue', 'slot_1', 'MELA102', [2]),
      lab('Tue', 'slot_1', 'EEPA103', [3]),
      lab('Tue', 'slot_1', 'EEPA104', [4]),
      lab('Tue', 'slot_3', 'MELA102', [1]),
      lab('Tue', 'slot_3', 'EEPA103', [2]),
      lab('Tue', 'slot_3', 'EEPA104', [3]),
      lab('Tue', 'slot_3', 'EEPA105', [4]),
      lab('Wed', 'slot_3', 'EEPA104', [1]),
      lab('Wed', 'slot_3', 'EEPA105', [2]),
      lab('Wed', 'slot_3', 'MELA102', [3]),
      lab('Wed', 'slot_3', 'EEPA103', [4]),
    ],
    tutorials: [
      tut('Mon', 'slot_6', 'MALA102', [4]),
      tut('Wed', 'slot_6', 'MALA102', [2]),
      tut('Fri', 'slot_5', 'MALA102', [1, 3]),
    ],
  },
  MEC: {
    practicals: [
      lab('Mon', 'slot_1', 'EEPA101', [1]),
      lab('Mon', 'slot_1', 'CSLA101', [2, 3]),
      lab('Mon', 'slot_1', 'PHP1XX', [4]),
      lab('Mon', 'slot_8', 'PHP1XX', [1]),
      lab('Wed', 'slot_1', 'CSLA101', [1]),
      lab('Wed', 'slot_1', 'EEPA101', [2]),
      lab('Wed', 'slot_3', 'SAA102', [1, 2, 3, 4]),
      lab('Thu', 'slot_6', 'PHP1XX', [3]),
      lab('Fri', 'slot_1', 'EEPA101', [3]),
      lab('Fri', 'slot_1', 'CSLA101', [4]),
      lab('Fri', 'slot_3', 'EEPA101', [4]),
      lab('Fri', 'slot_6', 'PHP1XX', [2]),
    ],
    tutorials: [
      tut('Thu', 'slot_6', 'MALA106', [2]),
      tut('Thu', 'slot_7', 'MALA106', [1]),
      tut('Fri', 'slot_6', 'MALA106', [4]),
      tut('Fri', 'slot_7', 'MALA106', [3]),
    ],
  },
  CIV: {
    practicals: [
      lab('Mon', 'slot_1', 'HULA101', [1, 2]),
      lab('Mon', 'slot_1', 'MEPA103', [3]),
      lab('Mon', 'slot_3', 'PHPA103', [1]),
      lab('Mon', 'slot_3', 'CSLA101', [2]),
      lab('Mon', 'slot_3', 'MEPA103', [3]),
      lab('Tue', 'slot_3', 'SAA102', [1, 2, 3, 4]),
      lab('Wed', 'slot_1', 'MEPA103', [1]),
      lab('Wed', 'slot_1', 'PHPA103', [2]),
      lab('Wed', 'slot_1', 'HULA101', [3]),
      lab('Wed', 'slot_3', 'MEPA103', [1]),
      lab('Wed', 'slot_3', 'PHPA103', [4]),
      lab('Thu', 'slot_1', 'CSLA101', [1, 4]),
      lab('Thu', 'slot_1', 'MEPA103', [2]),
      lab('Thu', 'slot_3', 'MEPA103', [2]),
      lab('Thu', 'slot_3', 'PHPA103', [3]),
      lab('Thu', 'slot_3', 'HULA101', [4]),
      lab('Fri', 'slot_1', 'MEPA103', [4]),
      lab('Fri', 'slot_3', 'CSLA101', [3]),
      lab('Fri', 'slot_3', 'MEPA103', [4]),
    ],
    tutorials: [
      tut('Tue', 'slot_8', 'MALA102', [1]),
      tut('Tue', 'slot_8', 'CELA103', [3]),
      tut('Tue', 'slot_9', 'CELA103', [4]),
      tut('Wed', 'slot_8', 'MALA102', [2, 4]),
      tut('Fri', 'slot_8', 'CELA103', [1]),
      tut('Fri', 'slot_8', 'MALA102', [3]),
      tut('Fri', 'slot_9', 'CELA103', [2]),
    ],
  },
  CME: {
    practicals: [
      lab('Tue', 'slot_1', 'HULA101', [2]),
      lab('Tue', 'slot_1', 'AMPA102', [3]),
      lab('Tue', 'slot_1', 'PHPA103', [4]),
      lab('Tue', 'slot_3', 'AMPA102', [1]),
      lab('Tue', 'slot_3', 'PHPA103', [2]),
      lab('Tue', 'slot_3', 'HULA101', [3, 4]),
      lab('Thu', 'slot_1', 'SAA102', [1, 2, 3, 4]),
      lab('Fri', 'slot_1', 'HULA101', [1]),
      lab('Fri', 'slot_1', 'AMPA102', [2]),
      lab('Fri', 'slot_1', 'PHPA103', [3]),
      lab('Fri', 'slot_3', 'PHPA103', [1]),
      lab('Fri', 'slot_3', 'AMPA102', [4]),
    ],
    tutorials: [
      tut('Tue', 'slot_7', 'MALA102', [4]),
      tut('Wed', 'slot_5', 'MALA102', [1]),
      tut('Thu', 'slot_9', 'MALA102', [2, 3]),
    ],
  },
  MIN: {
    practicals: [
      lab('Wed', 'slot_1', 'HULA101', [1]),
      lab('Wed', 'slot_1', 'SAA102', [2]),
      lab('Wed', 'slot_3', 'CSLA101', [1]),
      lab('Wed', 'slot_3', 'MNPA102', [2]),
      lab('Fri', 'slot_1', 'MNPA102', [1]),
      lab('Fri', 'slot_1', 'CSLA101', [2]),
      lab('Fri', 'slot_3', 'SAA102', [1]),
      lab('Fri', 'slot_3', 'HULA101', [2]),
    ],
    tutorials: [
      tut('Mon', 'slot_7', 'MNLA101', [1]),
      tut('Tue', 'slot_5', 'MNLA102', [2]),
      tut('Wed', 'slot_6', 'MALA102', [1]),
      tut('Wed', 'slot_7', 'MNLA101', [2]),
      tut('Thu', 'slot_5', 'MNLA102', [1]),
      tut('Fri', 'slot_5', 'MALA102', [2]),
    ],
  },
  MME: {
    practicals: [
      lab('Mon', 'slot_3', 'MMPA102', [1]),
      lab('Mon', 'slot_3', 'CSLA101', [2]),
      lab('Mon', 'slot_3', 'CHPA102', [3]),
      lab('Tue', 'slot_3', 'CSLA101', [1]),
      lab('Tue', 'slot_3', 'CHPA102', [2]),
      lab('Tue', 'slot_3', 'MMPA102', [4]),
      lab('Thu', 'slot_3', 'MMPA102', [2]),
      lab('Thu', 'slot_3', 'CSLA101', [3]),
      lab('Thu', 'slot_3', 'CHPA102', [4]),
      lab('Fri', 'slot_1', 'SAA102', [1, 2, 3, 4]),
      lab('Fri', 'slot_3', 'CHPA102', [1]),
      lab('Fri', 'slot_3', 'MMPA102', [3]),
      lab('Fri', 'slot_3', 'CSLA101', [4]),
    ],
    tutorials: [
      tut('Mon', 'slot_2', 'MALA107', [2]),
      tut('Tue', 'slot_9', 'MALA107', [1, 3]),
      tut('Wed', 'slot_4', 'MALA107', [4]),
      tut('Wed', 'slot_9', 'AMLA102', [2, 3]),
      tut('Fri', 'slot_8', 'AMLA102', [1, 4]),
    ],
  },
  MTC: {
    practicals: [
      lab('Mon', 'slot_3', 'HULA101', [1]),
      lab('Tue', 'slot_1', 'SAA103', [1]),
      lab('Wed', 'slot_1', 'SAA102', [1]),
      lab('Thu', 'slot_3', 'MAPA110', [1]),
      lab('Fri', 'slot_1', 'ECLA101', [1]),
    ],
    tutorials: [
      tut('Tue', 'slot_8', 'MALA112', [1]),
      tut('Wed', 'slot_8', 'MALA111', [1]),
      tut('Fri', 'slot_8', 'MALA109', [1]),
    ],
  },
  AID: {
    practicals: [
      lab('Mon', 'slot_1', 'CSLA103', [1]),
      lab('Mon', 'slot_1', 'ECLA101', [2]),
      lab('Wed', 'slot_1', 'CSLA102', [2]),
      lab('Thu', 'slot_1', 'ECLA101', [1]),
      lab('Thu', 'slot_3', 'CSLA102', [1]),
      lab('Thu', 'slot_3', 'CSLA103', [2]),
      lab('Fri', 'slot_3', 'SAA102', [1, 2]),
    ],
    tutorials: [
      tut('Tue', 'slot_8', 'MALA102', [1]),
      tut('Tue', 'slot_9', 'CSLA104', [2]),
      tut('Wed', 'slot_8', 'CSLA104', [1]),
      tut('Wed', 'slot_9', 'CSLA102', [1]),
      tut('Thu', 'slot_9', 'MALA102', [2]),
      tut('Fri', 'slot_8', 'CSLA102', [2]),
    ],
  },
  VDT: {
    practicals: [
      lab('Mon', 'slot_1', 'ENLA104', [1]),
      lab('Mon', 'slot_3', 'ENLA104', [2]),
      lab('Mon', 'slot_5', 'ENLA103', [1]),
      lab('Tue', 'slot_1', 'SAA102', [1]),
      lab('Tue', 'slot_1', 'ENLA102', [2]),
      lab('Tue', 'slot_3', 'ENLA103', [1]),
      lab('Wed', 'slot_3', 'ENLA103', [2]),
      lab('Thu', 'slot_3', 'ENLA103', [2]),
      lab('Fri', 'slot_3', 'ENLA102', [1]),
      lab('Fri', 'slot_3', 'SAA102', [2]),
    ],
    tutorials: [
      tut('Tue', 'slot_6', 'ENLA103', [2]),
      tut('Tue', 'slot_8', 'ENLA105', [1]),
      tut('Wed', 'slot_6', 'MALA102', [2]),
      tut('Wed', 'slot_8', 'ENLA105', [2]),
      tut('Thu', 'slot_8', 'ENLA103', [2]),
      tut('Fri', 'slot_5', 'ENLA103', [1]),
      tut('Fri', 'slot_7', 'MALA102', [1]),
      tut('Fri', 'slot_9', 'ENLA103', [1]),
    ],
  },
  BPT: {
    practicals: [
      lab('Wed', 'slot_1', 'SAA102', [1]),
      lab('Thu', 'slot_1', 'PHPA103', [1]),
      lab('Thu', 'slot_3', 'CSLA101', [1]),
      lab('Fri', 'slot_1', 'HULA101', [1]),
    ],
    tutorials: [],
  },
  EGP: {
    practicals: [
      lab('Tue', 'slot_8', 'PHLA106', [1]),
      lab('Wed', 'slot_1', 'SAA102', [1]),
      lab('Wed', 'slot_3', 'CSLA101', [1]),
      lab('Thu', 'slot_1', 'EEPA102', [1]),
    ],
    tutorials: [
      tut('Wed', 'slot_8', 'PHLA105', [1]),
      tut('Wed', 'slot_9', 'MALA102', [1]),
      tut('Fri', 'slot_8', 'EELA102', [1]),
      tut('Fri', 'slot_9', 'PHLA106', [1]),
    ],
  },
};

function getDisplayCourseName(code, componentType, electiveName = '') {
  const cleanElective = String(electiveName || '').trim();
  if (code === 'IE-XXX' && cleanElective) {
    return cleanElective;
  }
  const cat = VNIT_COURSE_CATALOG[code];
  const baseName = cat?.name || code;
  if (componentType === 'lab') {
    if (baseName.toLowerCase().includes('lab') || baseName.toLowerCase().includes('workshop')) {
      return baseName;
    }
    return `${baseName} Lab`;
  }
  return baseName;
}

function getShortPillLabel(code, componentType, electiveName = '') {
  const cleanElective = String(electiveName || '').trim();
  if (code === 'IE-XXX' && cleanElective) {
    return cleanElective.length > 14 ? cleanElective.slice(0, 14).trim() : cleanElective;
  }
  const cat = VNIT_COURSE_CATALOG[code];
  const shortBase = cat?.short || code;
  const suffix = componentType === 'lab' ? 'Lab' : componentType === 'tutorial' ? 'Tut' : 'L';
  if (componentType === 'lab' && shortBase.endsWith('Lab')) return shortBase;
  return `${shortBase} · ${suffix}`;
}

/**
 * Deterministic VNIT S2027 schedule builder.
 * Filters Lectures by branch, Practicals strictly by P{batchNumber}, Tutorials strictly by T{batchNumber},
 * and creates independent Subject entries for each componentType ("lecture" | "lab" | "tutorial").
 */
export function buildVnitSchedule({ branch, batchNumber = 1, electiveName = '' }) {
  const branchMeta = getBranchMeta(branch);
  if (!branchMeta) {
    throw new Error(`Unsupported VNIT branch: ${branch}`);
  }

  const batchNum = Math.min(Math.max(1, Number(batchNumber) || 1), branchMeta.batchCount);
  const batchOptions = getBatchOptionsForBranch(branchMeta.code);
  const matchedOption = batchOptions.find((opt) => opt.batch === batchNum) || batchOptions[0];
  const section = matchedOption?.section || branchMeta.sections[0];

  const lectureMap = BRANCH_LECTURES[branchMeta.code] || {};
  const ptData = BRANCH_PRACTICALS_TUTORIALS[branchMeta.code] || { practicals: [], tutorials: [] };

  const subjectById = new Map();
  const timetable = {
    Mon: [],
    Tue: [],
    Wed: [],
    Thu: [],
    Fri: [],
    Sat: [],
  };

  const slotIndexMap = Object.fromEntries(VNIT_TIME_SLOTS.map((s, idx) => [s.id, idx]));

  const ensureSubject = ({ code, componentType, weight }) => {
    const typeSuffix = componentType === 'lab' ? 'P' : componentType === 'tutorial' ? 'T' : 'L';
    const id = `${code}-${typeSuffix}`;
    const existing = subjectById.get(id);
    if (existing) {
      if (weight > existing.weight) existing.weight = weight;
      return existing;
    }

    const typeTitle =
      componentType === 'lab'
        ? 'Lab'
        : componentType === 'tutorial'
        ? 'Tutorial'
        : 'Lecture';
    const baseDisplay = getDisplayCourseName(code, componentType, electiveName);
    const shortLabel = getShortPillLabel(code, componentType, electiveName);

    const subject = {
      id,
      code,
      baseName: baseDisplay,
      name: baseDisplay,
      shortLabel,
      type: typeTitle,
      componentType,
      weight,
      initialAttended: 0,
      initialTotal: 0,
      hasMultipleComponents: false,
    };
    subjectById.set(id, subject);
    return subject;
  };

  // 1. Add all Lectures for this branch
  const exclusions = BRANCH_LECTURE_EXCLUSIONS[branchMeta.code];
  Object.entries(lectureMap).forEach(([slotLetter, code]) => {
    const occurrences = LECTURE_SLOT_GRID[slotLetter] || [];
    const sub = ensureSubject({ code, componentType: 'lecture', weight: 1 });
    occurrences.forEach(({ day, slotId }) => {
      if (exclusions?.has(`${day}:${slotId}`)) return;
      const slot = VNIT_TIME_SLOTS[slotIndexMap[slotId]];
      timetable[day].push({
        id: `vnit_${day}_${slotId}_${sub.id}`,
        slotId,
        subjectId: sub.id,
        span: 1,
        durationSlots: 1,
        startTime: slot.startTime,
        endTime: slot.endTime,
        slotLabel: slot.label,
        mergedLabel: slot.label,
        lectureSlotLetter: slotLetter,
      });
    });
  });

  // 2. Add ONLY Practicals matching P{batchNum}
  ptData.practicals
    .filter((item) => item.batches.includes(batchNum))
    .forEach((item) => {
      const span = Math.max(2, Number(item.span) || 2);
      const sub = ensureSubject({ code: item.code, componentType: 'lab', weight: span });
      const startIdx = slotIndexMap[item.slotId] ?? 0;
      const endIdx = Math.min(startIdx + span - 1, VNIT_TIME_SLOTS.length - 1);
      const startSlot = VNIT_TIME_SLOTS[startIdx];
      const endSlot = VNIT_TIME_SLOTS[endIdx];
      const mergedRange = `${startSlot.startTime} – ${endSlot.endTime}`;

      timetable[item.day].push({
        id: `vnit_${item.day}_${item.slotId}_${sub.id}`,
        slotId: item.slotId,
        subjectId: sub.id,
        span,
        durationSlots: span,
        customWeight: span,
        startTime: startSlot.startTime,
        endTime: endSlot.endTime,
        slotLabel: startSlot.label,
        mergedLabel: mergedRange,
        batchTag: `P${batchNum}`,
      });
    });

  // 3. Add ONLY Tutorials matching T{batchNum}
  ptData.tutorials
    .filter((item) => item.batches.includes(batchNum))
    .forEach((item) => {
      const sub = ensureSubject({ code: item.code, componentType: 'tutorial', weight: 1 });
      const slot = VNIT_TIME_SLOTS[slotIndexMap[item.slotId]];
      timetable[item.day].push({
        id: `vnit_${item.day}_${item.slotId}_${sub.id}`,
        slotId: item.slotId,
        subjectId: sub.id,
        span: 1,
        durationSlots: 1,
        startTime: slot.startTime,
        endTime: slot.endTime,
        slotLabel: slot.label,
        mergedLabel: slot.label,
        batchTag: `T${batchNum}`,
      });
    });

  // 4. Mark multi-component course codes and format clear display names
  const componentsByCode = new Map();
  subjectById.forEach((sub) => {
    if (!componentsByCode.has(sub.code)) componentsByCode.set(sub.code, new Set());
    componentsByCode.get(sub.code).add(sub.componentType);
  });

  const subjects = [...subjectById.values()]
    .map((sub) => {
      const count = componentsByCode.get(sub.code)?.size || 1;
      const hasMultipleComponents = count > 1;
      let formattedName = sub.baseName;
      if (hasMultipleComponents) {
        if (sub.componentType === 'lab' && formattedName.endsWith(' Lab')) {
          formattedName = `${formattedName.slice(0, -4)} (Lab)`;
        } else {
          formattedName = `${formattedName} (${sub.type})`;
        }
      }
      return {
        id: sub.id,
        code: sub.code,
        name: formattedName,
        shortLabel: sub.shortLabel,
        type: sub.type,
        componentType: sub.componentType,
        weight: sub.weight,
        initialAttended: 0,
        initialTotal: 0,
      };
    })
    .sort((a, b) => {
      const typeOrder = { lecture: 0, tutorial: 1, lab: 2 };
      if (a.code !== b.code) return a.code.localeCompare(b.code);
      return (typeOrder[a.componentType] ?? 9) - (typeOrder[b.componentType] ?? 9);
    });

  // Sort every day chronologically by slot index
  Object.keys(timetable).forEach((day) => {
    timetable[day].sort((a, b) => (slotIndexMap[a.slotId] ?? 99) - (slotIndexMap[b.slotId] ?? 99));
  });

  // Build Holidays + Mid-Semester Exam Break
  const holidays = [
    ...VNIT_S2027_CALENDAR.holidays.map((h) => ({
      id: `vnit_hol_${h.date}`,
      label: h.label,
      startDate: h.date,
      endDate: h.date,
      category: 'holiday',
    })),
    {
      id: 'vnit_midsem_exam_break',
      label: VNIT_S2027_CALENDAR.midSemRange.label,
      startDate: VNIT_S2027_CALENDAR.midSemRange.start,
      endDate: VNIT_S2027_CALENDAR.midSemRange.end,
      category: 'exam_break',
    },
  ];

  // Build Working Saturday dayOverrides (Mon..Fri keys matching scheduleEngine)
  const dayTokenMap = {
    monday: 'Mon',
    tuesday: 'Tue',
    wednesday: 'Wed',
    thursday: 'Thu',
    friday: 'Fri',
  };
  const dayOverrides = {};
  Object.entries(VNIT_S2027_CALENDAR.dayOverrides).forEach(([dateIso, rawDay]) => {
    const followDay = dayTokenMap[String(rawDay).toLowerCase()] || rawDay;
    dayOverrides[dateIso] = {
      followDay,
      label: `Working Saturday (${followDay} Timetable)`,
      confidence: 'high',
      reason: 'VNIT S2027 Revised Academic Calendar',
    };
  });

  const calendarEvents = [
    ...VNIT_S2027_CALENDAR.campusEvents.map((ev, idx) => ({
      id: `vnit_ev_${idx + 1}`,
      label: ev.label,
      startDate: ev.startDate,
      endDate: ev.endDate,
      kind: ev.kind || 'campus_event',
    })),
    {
      id: 'vnit_ev_midsem',
      label: VNIT_S2027_CALENDAR.midSemRange.label,
      startDate: VNIT_S2027_CALENDAR.midSemRange.start,
      endDate: VNIT_S2027_CALENDAR.midSemRange.end,
      kind: 'exam_break',
    },
    {
      id: 'vnit_ev_endsem',
      label: VNIT_S2027_CALENDAR.endSemRange.label,
      startDate: VNIT_S2027_CALENDAR.endSemRange.start,
      endDate: VNIT_S2027_CALENDAR.endSemRange.end,
      kind: 'exam_break',
    },
  ];

  return {
    meta: {
      branch: branchMeta.code,
      fullName: branchMeta.fullName,
      section,
      batchNumber: batchNum,
      batchLabel: matchedOption?.label || `Batch ${batchNum}`,
      practicalTag: `P${batchNum}`,
      tutorialTag: branchMeta.hasTutorials ? `T${batchNum}` : null,
      semesterLabel: VNIT_S2027_CALENDAR.semesterLabel,
      hasElective: branchMeta.hasElective,
      electiveCode: branchMeta.electiveCode,
    },
    profilePatch: {
      branch: `${branchMeta.code} (${section})`,
      semesterStart: VNIT_S2027_CALENDAR.semesterStart,
      semesterEnd: VNIT_S2027_CALENDAR.lastTeachingDate,
      trackingStartDate: VNIT_S2027_CALENDAR.semesterStart,
      targetPercentage: 75,
      onboardingCompleted: true,
    },
    subjects,
    timeSlots: VNIT_TIME_SLOTS,
    timetable,
    holidays,
    dayOverrides,
    calendarEvents,
  };
}
