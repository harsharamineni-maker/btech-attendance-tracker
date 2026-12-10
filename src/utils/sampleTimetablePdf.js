/**
 * Generates a valid, standards-compliant PDF 1.4 File containing a realistic
 * B.Tech CSE Weekly Timetable grid + Course Legend so users can test the
 * AI PDF Timetable Detector in one click or download a sample PDF.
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
  const fullString = parts.join('') + xref + trailer;
  return encoder.encode(fullString);
}

export function createSampleTimetablePdfFile() {
  const cmds = [];
  const text = (x, y, str, bold = false, size = 10) => {
    cmds.push(
      `BT /${bold ? 'F2' : 'F1'} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${escapePdfText(
        str
      )}) Tj ET`
    );
  };

  // Title
  text(40, 550, 'B.Tech CSE Semester 4 - Official Weekly Timetable', true, 16);
  text(40, 530, 'Department of Computer Science & Engineering', false, 10);

  // Header Time Slots (x coordinates spaced cleanly for spatial grid detection)
  const colX = {
    day: 40,
    s1: 120,
    s2: 225,
    s3: 330,
    lunch: 435,
    s4: 530,
    s5: 635,
    s6: 735,
  };

  const headerY = 490;
  text(colX.day, headerY, 'Day', true, 10);
  text(colX.s1, headerY, '09:00 - 10:00', true, 9.5);
  text(colX.s2, headerY, '10:00 - 11:00', true, 9.5);
  text(colX.s3, headerY, '11:15 - 12:15', true, 9.5);
  text(colX.lunch, headerY, '12:15 - 13:15', true, 9.5);
  text(colX.s4, headerY, '13:15 - 14:15', true, 9.5);
  text(colX.s5, headerY, '14:15 - 15:15', true, 9.5);
  text(colX.s6, headerY, '15:15 - 16:15', true, 9.5);

  // Rows Mon-Sat
  const rows = [
    {
      day: 'Monday',
      y: 452,
      cells: [
        [colX.s1, 'CS201'],
        [colX.s2, 'MA203'],
        [colX.s3, 'EC204'],
        [colX.lunch, 'LUNCH'],
        [colX.s4, 'CS205'],
        [colX.s5 + 35, 'CS201L (2h Lab)'], // Spans s5 & s6
      ],
    },
    {
      day: 'Tuesday',
      y: 416,
      cells: [
        [colX.s1, 'EC204'],
        [colX.s2, 'CS205'],
        [colX.s3, 'CS201'],
        [colX.lunch, 'LUNCH'],
        [colX.s4, 'MA203'],
        [colX.s5, 'CS201'],
      ],
    },
    {
      day: 'Wednesday',
      y: 380,
      cells: [
        [colX.s1, 'MA203'],
        [colX.s2, 'EC204'],
        [colX.s3, 'CS205'],
        [colX.lunch, 'LUNCH'],
        [colX.s4, 'CS201'],
        [colX.s5 + 35, 'CS201L (2h Lab)'],
      ],
    },
    {
      day: 'Thursday',
      y: 344,
      cells: [
        [colX.s1, 'CS201'],
        [colX.s2, 'CS205'],
        [colX.s3, 'MA203'],
        [colX.lunch, 'LUNCH'],
        [colX.s4, 'EC204'],
        [colX.s5 + 35, 'EC204L (2h Lab)'],
      ],
    },
    {
      day: 'Friday',
      y: 308,
      cells: [
        [colX.s1, 'CS205'],
        [colX.s2, 'MA203'],
        [colX.s3, 'CS201'],
        [colX.lunch, 'LUNCH'],
        [colX.s4, 'EC204'],
        [colX.s5 + 35, 'CS201L (2h Lab)'],
      ],
    },
    {
      day: 'Saturday',
      y: 272,
      cells: [
        [colX.s1, 'CS201'],
        [colX.s2, 'EC204'],
        [colX.lunch, 'LUNCH'],
      ],
    },
  ];

  rows.forEach((row) => {
    text(colX.day, row.y, row.day, true, 10);
    row.cells.forEach(([x, label]) => {
      text(x, row.y, label, false, 9.5);
    });
  });

  // Course Legend at bottom
  text(40, 215, 'Course Legend:', true, 11);
  text(40, 195, 'CS201 - Data Structures & Algorithms (Lecture)', false, 9.5);
  text(40, 178, 'CS201L - DSA Programming Lab (Lab, 2h)', false, 9.5);
  text(40, 161, 'MA203 - Discrete Mathematics (Tutorial)', false, 9.5);
  text(40, 144, 'EC204 - Digital Logic Design (Lecture)', false, 9.5);
  text(40, 127, 'EC204L - Digital Logic Lab (Lab, 2h)', false, 9.5);
  text(40, 110, 'CS205 - Operating Systems (Lecture)', false, 9.5);

  const bytes = buildPdfBytes(cmds.join('\n'));
  return new File([bytes], 'btech-cse-sem4-timetable.pdf', {
    type: 'application/pdf',
  });
}
