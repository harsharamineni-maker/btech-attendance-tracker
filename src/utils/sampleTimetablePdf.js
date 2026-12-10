/**
 * Generates a valid, standards-compliant PDF 1.4 File with a realistic 2-column
 * multi-section B.Tech CSE timetable (VNIT CSE layout: LECTURES on left,
 * TUTORIALS & PRACTICALS/LABS on right, shared course codes, wrapped lines,
 * semester dates metadata, and a footer Note:).
 */

function escapePdfText(str) {
  return str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function buildPdfBytes(contentStream) {
  const encoder = new TextEncoder();

  const header = '%PDF-1.4\n';
  const obj1 = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  const obj2 = '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n';
  const obj3 =
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n';
  const obj4 =
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n';
  const obj5 =
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n';
  const streamBytes = encoder.encode(contentStream);
  const obj6 = `6 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`;

  const parts = [header, obj1, obj2, obj3, obj4, obj5, obj6];
  const offsets = [];
  let cursor = 0;

  parts.forEach((part, idx) => {
    if (idx > 0) offsets.push(cursor);
    cursor += encoder.encode(part).length;
  });

  const xrefStart = cursor;
  let xref = `xref\n0 ${parts.length}\n0000000000 65535 f \n`;
  offsets.forEach((off) => {
    xref += `${String(off).padStart(10, '0')} 00000 n \n`;
  });

  const trailer = `trailer\n<< /Size ${parts.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return encoder.encode(parts.join('') + xref + trailer);
}

export function createSampleTimetablePdfFile() {
  const cmds = [];
  const text = (x, y, str, bold = false, size = 9) => {
    cmds.push(
      `BT /${bold ? 'F2' : 'F1'} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${escapePdfText(
        str
      )}) Tj ET`
    );
  };

  // Top Header + Semester Dates
  text(36, 562, 'B.Tech CSE - Weekly Timetable (Section A)', true, 14);
  text(36, 545, 'Semester dates: 4 January 2027 - 10 May 2027', false, 9.5);

  // LEFT COLUMN: LECTURES (4-column table)
  text(36, 518, 'LECTURES', true, 11);
  text(36, 498, 'DAY', true, 8.5);
  text(76, 498, 'TIME', true, 8.5);
  text(165, 498, 'COURSE CODE', true, 8.5);
  text(235, 498, 'SUBJECT', true, 8.5);

  const lectureRows = [
    { day: 'Mon', time: '9:00-9:55 AM', code: 'MALA102', name: 'Mathematics II' },
    { day: 'Mon', time: '10:00-10:55 AM', code: 'CSLA102', name: 'Data Structures and Program', wrap: 'Design - I' },
    { day: 'Mon', time: '11:00-11:55 AM', code: 'CSLA103', name: 'Discrete Mathematics' },
    { day: 'Tue', time: '8:00-8:55 AM', code: 'MALA102', name: 'Mathematics II' },
    { day: 'Tue', time: '10:00-10:55 AM', code: 'CSLA104', name: 'Digital Logic Design' },
    { day: 'Tue', time: '11:00-11:55 AM', code: 'ECLA101', name: 'Basics of Electronics Engineering' },
    { day: 'Wed', time: '8:00-8:55 AM', code: 'CSLA104', name: 'Digital Logic Design' },
    { day: 'Wed', time: '9:00-9:55 AM', code: 'MALA102', name: 'Mathematics II' },
    { day: 'Wed', time: '10:00-10:55 AM', code: 'CSLA102', name: 'Data Structures and Program Design - I' },
    { day: 'Wed', time: '11:00-11:55 AM', code: 'ECLA101', name: 'Basics of Electronics Engineering' },
    { day: 'Thu', time: '8:00-8:55 AM', code: 'CSLA102', name: 'Data Structures and Program Design - I' },
    { day: 'Thu', time: '10:00-10:55 AM', code: 'CSLA103', name: 'Discrete Mathematics' },
    { day: 'Thu', time: '12:00-12:55 PM', code: 'CSLA104', name: 'Digital Logic Design' },
    { day: 'Fri', time: '8:00-8:55 AM', code: 'MALA102', name: 'Mathematics II' },
    { day: 'Fri', time: '10:00-10:55 AM', code: 'CSLA103', name: 'Discrete Mathematics' },
    { day: 'Fri', time: '12:00-12:55 PM', code: 'ECLA101', name: 'Basics of Electronics Engineering' },
  ];

  let ly = 478;
  lectureRows.forEach((row) => {
    text(36, ly, row.day, false, 8.5);
    text(76, ly, row.time, false, 8.5);
    text(165, ly, row.code, true, 8.5);
    text(235, ly, row.name, false, 8.5);
    if (row.wrap) {
      ly -= 12;
      text(235, ly, row.wrap, false, 8.5);
    }
    ly -= 22;
  });

  // RIGHT COLUMN: TUTORIALS & PRACTICALS (3-column tables)
  const rxDay = 455;
  const rxTime = 498;
  const rxCourse = 585;

  text(rxDay, 518, 'TUTORIALS', true, 11);
  text(rxDay, 498, 'DAY', true, 8.5);
  text(rxTime, 498, 'TIME', true, 8.5);
  text(rxCourse, 498, 'CODE + SUBJECT', true, 8.5);

  const tutRows = [
    { day: 'Tue', time: '2:00-2:55 PM', course: 'MALA102-Mathematics II' },
    { day: 'Wed', time: '3:00-3:55 PM', course: 'CSLA102 - Data Structures and Program Design - I' },
    { day: 'Thu', time: '3:00-3:55 PM', course: 'CSLA104 - Digital Logic Design' },
  ];

  let ry = 478;
  tutRows.forEach((row) => {
    text(rxDay, ry, row.day, false, 8.5);
    text(rxTime, ry, row.time, false, 8.5);
    text(rxCourse, ry, row.course, false, 8.5);
    ry -= 24;
  });

  // PRACTICALS / LABS section in Right Column below Tutorials
  ry -= 18;
  text(rxDay, ry, 'PRACTICALS / LABS', true, 11);
  ry -= 20;
  text(rxDay, ry, 'DAY', true, 8.5);
  text(rxTime, ry, 'TIME', true, 8.5);
  text(rxCourse, ry, 'CODE + SUBJECT', true, 8.5);
  ry -= 20;

  const labRows = [
    { day: 'Mon', time: '4:00-5:55 PM', course: 'ECLA101 Basics of Electronics Engineering' },
    { day: 'Tue', time: '4:00-5:55 PM', course: 'CSLA102 - Data Structures and Program Design - I' },
    { day: 'Thu', time: '4:00-5:55 PM', course: 'SAA102 - Engineering Workshop' },
    { day: 'Fri', time: '4:00-5:55 PM', course: 'CSLA103 - Discrete Mathematics' },
  ];

  labRows.forEach((row) => {
    text(rxDay, ry, row.day, false, 8.5);
    text(rxTime, ry, row.time, false, 8.5);
    text(rxCourse, ry, row.course, false, 8.5);
    ry -= 24;
  });

  // Footer Note (must NOT create a false Wednesday lab!)
  text(
    36,
    54,
    'Note: No P2 practical is assigned on Wednesday 4:00-5:55 PM for CSE Section A.',
    false,
    8.5
  );
  text(36, 40, 'Source: Academic Timetable Cell, VNIT CSE', false, 8.5);

  const bytes = buildPdfBytes(cmds.join('\n'));
  return new File([bytes], 'vnit-cse-timetable.pdf', {
    type: 'application/pdf',
  });
}
