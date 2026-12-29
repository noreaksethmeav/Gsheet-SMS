import * as XLSX from 'xlsx';
import { MENTION_ORDER, getLocalizedSubjectName } from '../constants/moeys';
import type { AppLang } from '../i18n/translations';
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
        r.subjectScore !== null ? Number(r.subjectScore.toFixed(2)) : '',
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
        return val !== null && val !== undefined ? Number(val.toFixed(2)) : '';
      }),
      r.total !== null ? Number(r.total.toFixed(2)) : '',
      r.average !== null ? Number(r.average.toFixed(2)) : '',
      r.mention ?? '',
      r.status === 'pass' ? 'Passed' : r.status === 'fail' ? 'Failed' : 'No Score',
    ];
  });

  return [[title], [`Filters: ${filterSummary}`], [`Rows: ${rows.length}`], [], header, ...data];
}

export interface PerClassExportGroup {
  classCode: string;
  grade: number;
  trackLabel: string;
  subjects: SubjectDef[];
  rows: EvaluatedStudentRow[];
  totalStudents: number;
  evaluated: number;
  passed: number;
  failed: number;
  passRate: number;
  failRate: number;
  classAverage: number | null;
}

export function buildPerClassExportSheets(params: {
  title: string;
  termLabel: string;
  groups: PerClassExportGroup[];
  focusedSubject: SubjectDef | null;
  lang?: AppLang;
}): Array<{ name: string; rows: (string | number)[][] }> {
  const { title, termLabel, groups, focusedSubject, lang = 'km' } = params;

  const lbl =
    lang === 'en'
      ? { rank: 'Rank', id: 'ID', name: 'Student Name', gender: 'Gender', total: 'Total', avg: 'Avg /50', mention: 'Mention', result: 'Result', m: 'M', f: 'F', pass: 'Pass', fail: 'Fail', none: 'No Score' }
      : lang === 'zh'
        ? { rank: '排名', id: '学号', name: '姓名', gender: '性别', total: '总分', avg: '平均 /50', mention: '等级', result: '结果', m: '男', f: '女', pass: '及格', fail: '不及格', none: '无成绩' }
        : { rank: 'ចំ.ថ្នាក់', id: 'អត្តលេខ', name: 'គោត្តនាម និងនាម', gender: 'ភេទ', total: 'សរុប', avg: 'ម.ភាគ', mention: 'និទ្ទេស', result: 'លទ្ធផល', m: 'ប', f: 'ស', pass: 'ជាប់', fail: 'ធ្លាក់', none: 'គ្មានពិន្ទុ' };

  return groups.map((g) => {
    const header: (string | number)[] = focusedSubject
      ? [
          lbl.rank,
          lbl.id,
          lbl.name,
          lbl.gender,
          `${getLocalizedSubjectName(focusedSubject, lang, true)} (${focusedSubject.maxScore})`,
          lbl.avg,
          lbl.mention,
          lbl.result,
        ]
      : [
          lbl.rank,
          lbl.id,
          lbl.name,
          lbl.gender,
          ...g.subjects.map((s) => getLocalizedSubjectName(s, lang, true)),
          lbl.total,
          lbl.avg,
          lbl.mention,
          lbl.result,
        ];

    const data = g.rows.map((r) => {
      if (focusedSubject) {
        return [
          r.activeRank ?? '',
          r.student.studentId,
          r.student.khmerName,
          r.student.gender === 'F' ? lbl.f : lbl.m,
          r.subjectScore !== null ? Number(r.subjectScore.toFixed(2)) : '',
          r.subjectNormalized50 !== null ? Number(r.subjectNormalized50.toFixed(2)) : '',
          r.subjectMention ?? '',
          r.subjectStatus === 'pass' ? lbl.pass : r.subjectStatus === 'fail' ? lbl.fail : lbl.none,
        ];
      }
      return [
        r.activeRank ?? '',
        r.student.studentId,
        r.student.khmerName,
        r.student.gender === 'F' ? lbl.f : lbl.m,
        ...g.subjects.map((s) => {
          if (!r.enabledSubjects.includes(s.code)) return '—';
          const val = r.subjectScores[s.code];
          return val !== null && val !== undefined ? Number(val.toFixed(2)) : '';
        }),
        r.total !== null ? Number(r.total.toFixed(2)) : '',
        r.average !== null ? Number(r.average.toFixed(2)) : '',
        r.mention ?? '',
        r.status === 'pass' ? lbl.pass : r.status === 'fail' ? lbl.fail : lbl.none,
      ];
    });

    const sheetRows: (string | number)[][] = [
      [`${title} — Class ${g.classCode}`],
      [
        `Period: ${termLabel}`,
        `Grade: ${g.grade}`,
        `Track: ${g.trackLabel}`,
        `Students: ${g.totalStudents}`,
        `Evaluated: ${g.evaluated}`,
        `Passed: ${g.passed} (${g.passRate.toFixed(1)}%)`,
        `Failed: ${g.failed} (${g.failRate.toFixed(1)}%)`,
        `Class Avg (/50): ${g.classAverage !== null ? g.classAverage.toFixed(2) : '—'}`,
      ],
      [],
      header,
      ...data,
    ];

    return {
      name: g.classCode.replace(/[:\\/?*[\]]/g, '-').slice(0, 31) || 'Class',
      rows: sheetRows,
    };
  });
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
          ? Number(r.subjectScore.toFixed(2))
          : ''
        : r.total !== null
          ? Number(r.total.toFixed(2))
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
          b.highestScore !== null ? Number(b.highestScore.toFixed(2)) : '',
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
