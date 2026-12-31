import type { SchoolClass, SchoolDatabase, Student, TrackType } from '../types/school';
import { extractGradeFromClassCode } from './sheetsApi';

/**
 * Exact header row from the MoEYS SLP EdTech student import CSV template.
 * Columns match byte-for-byte including required (*) markers.
 */
export const SLP_EDTECH_HEADERS: readonly string[] = [
  'អត្តលេខសិស្ស (Student ID) *',
  'នាមត្រកូល (Last name) *',
  'នាមខ្លួន (First name) *',
  'ភេទ (Gender) *',
  'ថ្ងៃខែឆ្នាំកំណើត (Date of birth)',
  'ថ្នាក់ទី (Grade) *',
  'ថ្នាក់ (Room) *',
  'គន្លងសិក្សា (Stream)',
];

export type SlpStatusFilter = 'ALL' | 'ACTIVE';

export interface SlpEdtechExportOptions {
  statusFilter?: SlpStatusFilter;
  gradeFilter?: 'ALL' | number;
}

export interface SlpEdtechBuildResult {
  rows: string[][];
  dataRows: string[][];
  totalStudents: number;
  activeCount: number;
  inactiveCount: number;
  missingDobCount: number;
  singleWordNameCount: number;
  missingStreamCount: number;
  gradeCounts: Record<number, number>;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * Split a Khmer (or fallback English) full name into Last name (family name first)
 * and First name (remaining tokens).
 */
export function splitStudentNameForSlp(
  khmerName: string,
  englishName: string
): { lastName: string; firstName: string; isSingleWord: boolean } {
  const source = (khmerName || englishName || '').replace(/\u00A0/g, ' ').trim();
  if (!source) {
    return { lastName: '', firstName: '', isSingleWord: false };
  }
  const normalized = source.replace(/\s+/g, ' ');
  const parts = normalized.split(' ').filter(Boolean);
  if (parts.length === 1) {
    return { lastName: parts[0], firstName: '', isSingleWord: true };
  }
  return {
    lastName: parts[0],
    firstName: parts.slice(1).join(' '),
    isSingleWord: false,
  };
}

/**
 * Normalize date of birth values into DD/MM/YYYY to match the MoEYS SLP EdTech template
 * (e.g. "15/03/2013", "02/11/2012").
 */
export function formatDobForSlp(raw: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';

  // Excel serial number (e.g. 41745)
  if (/^\d{4,6}$/.test(trimmed)) {
    const serial = Number(trimmed);
    if (serial > 15000 && serial < 60000) {
      const ms = Math.round((serial - 25569) * 86400 * 1000);
      const d = new Date(ms);
      if (!Number.isNaN(d.getTime())) {
        return `${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
      }
    }
  }

  // ISO / YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD (with optional time suffix)
  const ymd = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (year >= 1900 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${pad2(day)}/${pad2(month)}/${year}`;
    }
  }

  // D/M/YYYY, D-M-YYYY, D.M.YYYY (assume D/M/YYYY unless second segment > 12)
  const dmy = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    let first = Number(dmy[1]);
    let second = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (year >= 1900 && year <= 2100) {
      let day = first;
      let month = second;
      if (second > 12 && first <= 12) {
        month = first;
        day = second;
      }
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return `${pad2(day)}/${pad2(month)}/${year}`;
      }
    }
  }

  return trimmed;
}

function resolveStreamForSlp(
  grade: number,
  schoolClass: SchoolClass | undefined,
  classCode: string
): string {
  if (grade < 11) return '';
  let track: TrackType | undefined = schoolClass?.track;
  if (!track || track === 'general') {
    const sec = classCode.replace(/^\d+/, '').toUpperCase();
    const lead = sec.charAt(0);
    if (grade >= 11 && ['A', 'B', 'C', 'D', 'E'].includes(lead)) {
      track = 'science';
    } else if (grade >= 11 && lead) {
      track = 'social';
    }
  }
  if (track === 'science') return 'វិទ្យាសាស្ត្រ';
  if (track === 'social') return 'វិទ្យាសាស្ត្រសង្គម';
  return '';
}

function resolveStudentGrade(student: Student, schoolClass: SchoolClass | undefined): number {
  const fromClass = schoolClass?.grade ?? 0;
  if (fromClass >= 7 && fromClass <= 12) return fromClass;
  if (student.grade >= 7 && student.grade <= 12) return student.grade;
  return extractGradeFromClassCode(student.classCode);
}

/**
 * Build rows conforming strictly to the MoEYS SLP EdTech CSV template.
 */
export function buildSlpEdtechStudentExport(
  db: SchoolDatabase,
  options: SlpEdtechExportOptions = {}
): SlpEdtechBuildResult {
  const { statusFilter = 'ALL', gradeFilter = 'ALL' } = options;

  const classMap = new Map<string, SchoolClass>();
  for (const c of db.classes) {
    classMap.set(c.classCode.trim().toUpperCase(), c);
  }

  let activeCount = 0;
  let inactiveCount = 0;
  const gradeCounts: Record<number, number> = {};
  const enriched: Array<{ st: Student; sc: SchoolClass | undefined; classCode: string; grade: number }> = [];

  for (const st of db.students) {
    if (st.status === 'ACTIVE') activeCount++;
    else inactiveCount++;

    if (statusFilter === 'ACTIVE' && st.status !== 'ACTIVE') continue;

    const classCode = st.classCode.trim();
    const sc = classMap.get(classCode.toUpperCase());
    const grade = resolveStudentGrade(st, sc);
    gradeCounts[grade] = (gradeCounts[grade] ?? 0) + 1;

    if (gradeFilter !== 'ALL' && grade !== gradeFilter) continue;
    enriched.push({ st, sc, classCode, grade });
  }

  enriched.sort((a, b) => {
    if (a.grade !== b.grade) return a.grade - b.grade;
    const cCmp = a.classCode.localeCompare(b.classCode, undefined, { numeric: true });
    if (cCmp !== 0) return cCmp;
    const nCmp = (a.st.khmerName || a.st.englishName).localeCompare(
      b.st.khmerName || b.st.englishName,
      'km'
    );
    if (nCmp !== 0) return nCmp;
    return a.st.studentId.localeCompare(b.st.studentId);
  });

  let missingDobCount = 0;
  let singleWordNameCount = 0;
  let missingStreamCount = 0;

  const dataRows: string[][] = enriched.map(({ st, sc, classCode, grade }) => {
    const { lastName, firstName, isSingleWord } = splitStudentNameForSlp(
      st.khmerName,
      st.englishName
    );
    if (isSingleWord) singleWordNameCount++;

    const dob = formatDobForSlp(st.dob);
    if (!dob) missingDobCount++;

    const stream = resolveStreamForSlp(grade, sc, classCode);
    if (grade >= 11 && !stream) missingStreamCount++;

    return [
      st.studentId.trim(),
      lastName,
      firstName,
      st.gender === 'F' ? 'ស្រី' : 'ប្រុស',
      dob,
      grade > 0 ? `ថ្នាក់ទី ${grade}` : '',
      classCode,
      stream,
    ];
  });

  return {
    rows: [[...SLP_EDTECH_HEADERS], ...dataRows],
    dataRows,
    totalStudents: db.students.length,
    activeCount,
    inactiveCount,
    missingDobCount,
    singleWordNameCount,
    missingStreamCount,
    gradeCounts,
  };
}

/**
 * Download UTF-8 BOM comma-delimited CSV with CRLF (\r\n) line endings
 * matching the official MoEYS SLP EdTech CSV template file exactly.
 */
export function downloadSlpEdtechCsv(filename: string, rows: string[][]): void {
  const escape = (v: string) => {
    const str = String(v ?? '');
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const body = rows.map((r) => r.map(escape).join(',')).join('\r\n');
  const blob = new Blob(['\uFEFF' + body + '\r\n'], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
