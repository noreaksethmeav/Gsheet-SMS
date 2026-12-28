import * as XLSX from 'xlsx';
import { MENTION_ORDER } from '../constants/moeys';
import type {
  ClassBreakdownRow,
  EvaluatedStudentRow,
  SubjectAFSummaryRow,
  SubjectDef,
} from '../types/school';

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const escaped = rows
    .map((row) =>
      row
        .map((cell) => {
          const s = String(cell ?? '');
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(',')
    )
    .join('\r\n');
  // UTF-8 BOM ensures Khmer script renders properly in Excel
  const blob = new Blob(['\uFEFF' + escaped], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function downloadWorkbook(filename: string, sheets: Array<{ name: string; rows: (string | number)[][] }>) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}

export function buildScoresMatrixExportRows(params: {
  title: string;
  filterSummary: string;
  rows: EvaluatedStudentRow[];
  subjects: SubjectDef[];
  isMultiClass: boolean;
  focusedSubject: SubjectDef | null;
}): (string | number)[][] {
  const { title, filterSummary, rows, subjects, isMultiClass, focusedSubject } = params;
  const header: (string | number)[] = focusedSubject
    ? ['Rank', ...(isMultiClass ? ['Class'] : []), 'Student ID', 'Khmer Name', 'English Name', 'Gender', `${focusedSubject.englishName} (${focusedSubject.maxScore})`, 'Mention', 'Result']
    : [
        'Rank',
        ...(isMultiClass ? ['Class'] : []),
        'Student ID',
        'Khmer Name',
        'English Name',
        'Gender',
        ...subjects.map((s) => s.englishName),
        'Total',
        'Average (/50)',
        'Mention',
        'Result',
      ];

  const data = rows.map((r) => {
    if (focusedSubject) {
      return [
        r.activeRank ?? '',
        ...(isMultiClass ? [r.classCode] : []),
        r.student.studentId,
        r.student.khmerName,
        r.student.englishName,
        r.student.gender,
        r.subjectScore !== null ? Math.round(r.subjectScore) : '',
        r.subjectMention ?? '',
        r.subjectStatus === 'pass' ? 'Passed' : r.subjectStatus === 'fail' ? 'Failed' : 'No Score',
      ];
    }
    return [
      r.activeRank ?? '',
      ...(isMultiClass ? [r.classCode] : []),
      r.student.studentId,
      r.student.khmerName,
      r.student.englishName,
      r.student.gender,
      ...subjects.map((s) => {
        if (!r.enabledSubjects.includes(s.code)) return '—';
        const val = r.subjectScores[s.code];
        return val !== null && val !== undefined ? Math.round(val) : '';
      }),
      r.total !== null ? Math.round(r.total) : '',
      r.average !== null ? Number(r.average.toFixed(2)) : '',
      r.mention ?? '',
      r.status === 'pass' ? 'Passed' : r.status === 'fail' ? 'Failed' : 'No Score',
    ];
  });

  return [[title], [`Filters: ${filterSummary}`], [`Rows: ${rows.length}`], [], header, ...data];
}

export function buildRankingExportSheets(params: {
  filterSummary: string;
  rows: EvaluatedStudentRow[];
  classBreakdown: ClassBreakdownRow[];
  isMultiClass: boolean;
  focusedSubject: SubjectDef | null;
}) {
  const { filterSummary, rows, classBreakdown, isMultiClass, focusedSubject } = params;
  const rankRows: (string | number)[][] = [
    [focusedSubject ? `Ranking Report — ${focusedSubject.englishName}` : 'Combined Ranking Report'],
    [`Filters: ${filterSummary}`],
    [],
    [
      'Rank',
      ...(isMultiClass ? ['Class', 'Track'] : []),
      'Student ID',
      'Khmer Name',
      'Gender',
      focusedSubject ? `${focusedSubject.englishName} Score` : 'Total Score',
      focusedSubject ? 'Scaled (/50)' : 'Average (/50)',
      'Mention',
      'Result',
    ],
    ...rows.map((r) => [
      r.activeRank ?? '',
      ...(isMultiClass ? [r.classCode, r.track] : []),
      r.student.studentId,
      r.student.khmerName,
      r.student.gender,
      focusedSubject
        ? r.subjectScore !== null
          ? Math.round(r.subjectScore)
          : ''
        : r.total !== null
          ? Math.round(r.total)
          : '',
      focusedSubject
        ? r.subjectNormalized50 !== null
          ? Number(r.subjectNormalized50.toFixed(2))
          : ''
        : r.average !== null
          ? Number(r.average.toFixed(2))
          : '',
      r.activeMention ?? '',
      r.activeStatus === 'pass' ? 'Passed' : r.activeStatus === 'fail' ? 'Failed' : 'No Score',
    ]),
  ];

  const sheets: Array<{ name: string; rows: (string | number)[][] }> = [
    { name: 'Ranking', rows: rankRows },
  ];

  if (isMultiClass) {
    sheets.push({
      name: 'Class Breakdown',
      rows: [
        ['Per-Class Comparison Breakdown'],
        [`Filters: ${filterSummary}`],
        [],
        ['Class', 'Track', 'Total', 'Females', 'Evaluated', 'Passed', 'Failed', 'Pass Rate %', 'Avg', 'Highest', 'Top Student'],
        ...classBreakdown.map((b) => [
          b.classCode,
          b.track,
          b.totalStudents,
          b.females,
          b.evaluated,
          b.passed,
          b.failed,
          Number(b.passRate.toFixed(1)),
          b.avgScore !== null ? Number(b.avgScore.toFixed(2)) : '',
          b.highestScore !== null ? Math.round(b.highestScore) : '',
          b.topStudentName,
        ]),
      ],
    });
  }

  return sheets;
}

export function buildSummaryAFExportSheets(params: {
  filterSummary: string;
  subjectSummaries: SubjectAFSummaryRow[];
  classBreakdown: ClassBreakdownRow[];
  isMultiClass: boolean;
}) {
  const { filterSummary, subjectSummaries, classBreakdown, isMultiClass } = params;
  const subRows: (string | number)[][] = [
    ['Summary A–F Matrix'],
    [`Filters: ${filterSummary}`],
    [],
    [
      'Subject',
      'Evaluated',
      'Mean Score',
      'Pass Rate %',
      ...MENTION_ORDER.flatMap((m) => [`${m} (Total)`, `${m} (Female)`]),
    ],
    ...subjectSummaries.map((s) => [
      `${s.subject.khmerName} (${s.subject.englishName})`,
      s.evaluated,
      s.meanScore !== null ? Number(s.meanScore.toFixed(2)) : '',
      Number(s.passRate.toFixed(1)),
      ...MENTION_ORDER.flatMap((m) => [s.mentions[m].total, s.mentions[m].female]),
    ]),
  ];

  const sheets: Array<{ name: string; rows: (string | number)[][] }> = [
    { name: 'Subject A-F', rows: subRows },
  ];

  if (isMultiClass) {
    sheets.push({
      name: 'Class A-F',
      rows: [
        ['Per-Class A–F Breakdown'],
        [`Filters: ${filterSummary}`],
        [],
        [
          'Class',
          'Evaluated',
          ...MENTION_ORDER.map((m) => `${m} (Tot/F)`),
          'Pass Rate %',
        ],
        ...classBreakdown.map((b) => [
          b.classCode,
          b.evaluated,
          ...MENTION_ORDER.map((m) => `${b.mentions[m].total}/${b.mentions[m].female}`),
          Number(b.passRate.toFixed(1)),
        ]),
      ],
    });
  }

  return sheets;
}

export { downloadCsv, downloadWorkbook };
