import * as XLSX from 'xlsx';
import { EXAM_TERMS } from '../constants/moeys';
import type {
  CurriculumProfile,
  SchoolClass,
  SchoolDatabase,
  ScoreRecord,
  Student,
  SubjectDef,
  TeacherProfile,
  TrackType,
} from '../types/school';
import {
  buildTeachersCsvRows,
  formatDobValue,
  normalizeTeacherGender,
  parseCsvRows,
  parseTeachersCsv,
} from './teacherCsv';
import {
  STUDENT_SHEET_HEADERS,
  extractGradeFromClassCode,
  isValidClassCode,
  normalizeStudentStatus,
  studentToSheetRow,
} from './sheetsApi';
import { normalizeSubjectCode } from './teacherSync';

const MONTH_TO_TERM: Record<string, string> = {
  nov: 'nov',
  november: 'nov',
  'ខែវិច្ឆិកា': 'nov',
  'វិច្ឆិកា': 'nov',
  dec: 'dec',
  december: 'dec',
  'ខែធ្នូ': 'dec',
  'ធ្នូ': 'dec',
  jan: 'jan',
  january: 'jan',
  'ខែមករា': 'jan',
  'មករា': 'jan',
  feb: 'feb',
  february: 'feb',
  'ខែកុម្ភៈ': 'feb',
  'កុម្ភៈ': 'feb',
  s1_exam: 's1_exam',
  'ប្រឡងឆមាសទី១': 's1_exam',
  'ឆមាសទី១': 's1_exam',
  'ឆមាសទី1': 's1_exam',
  apr: 'apr',
  april: 'apr',
  'ខែមេសា': 'apr',
  'មេសា': 'apr',
  may: 'may',
  'ខែឧសភា': 'may',
  'ឧសភា': 'may',
  jun: 'jun',
  june: 'jun',
  'ខែមិថុនា': 'jun',
  'មិថុនា': 'jun',
  jul: 'jul',
  july: 'jul',
  'ខែកក្កដា': 'jul',
  'កក្កដា': 'jul',
  s2_exam: 's2_exam',
  'ប្រឡងឆមាសទី២': 's2_exam',
  'ឆមាសទី២': 's2_exam',
  'ឆមាសទី2': 's2_exam',
};

export function mapExamMonthToTermId(raw: string): string {
  const key = (raw ?? '').trim().toLowerCase().replace(/\s+/g, '');
  if (!key) return 'nov';
  if (MONTH_TO_TERM[key]) return MONTH_TO_TERM[key];
  // Check raw unstripped
  const rawLower = (raw ?? '').trim().toLowerCase();
  if (MONTH_TO_TERM[rawLower]) return MONTH_TO_TERM[rawLower];
  const byTerm = EXAM_TERMS.find(
    (t) => t.id === rawLower || t.labelEn.toLowerCase() === rawLower || t.labelKm === raw.trim()
  );
  return byTerm?.id ?? 'nov';
}

export function formatTermIdToKhmerMonth(termId: string): string {
  return EXAM_TERMS.find((t) => t.id === termId)?.labelKm ?? termId;
}

/** Convert Excel worksheet or CSV text to string[][] */
export function sheetToRows(ws: XLSX.WorkSheet): string[][] {
  const raw = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
  return raw
    .map((r) => (Array.isArray(r) ? r.map((cell) => String(cell ?? '').trim()) : []))
    .filter((r) => r.some((cell) => cell !== ''));
}

export function parseFileToNamedSheets(
  fileName: string,
  buffer: ArrayBuffer
): Array<{ name: string; rows: string[][] }> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const decoder = new TextDecoder('utf-8');
    const text = decoder.decode(buffer);
    return [{ name: fileName.replace(/\.(csv|txt)$/i, ''), rows: parseCsvRows(text) }];
  }
  const wb = XLSX.read(buffer, { type: 'array' });
  return wb.SheetNames.map((name) => ({
    name,
    rows: sheetToRows(wb.Sheets[name]),
  }));
}

export interface ParsedScoresResult {
  scores: ScoreRecord[];
  derivedStudents: Student[];
  derivedClasses: SchoolClass[];
  skippedRows: number;
  duplicateUpdates: number;
  monthsDetected: string[];
}

/**
 * Parse Scores sheet rows supporting BOTH:
 * 1) Official 12-col export: ScoreID,AcademicYear,Semester,ExamMonth,ClassName,StudentID,StudentName,Subject,Score,MaxScore,TeacherID,UpdatedAt
 * 2) Standard 6-8 col format: academicYear,classCode,termId,studentId,subjectCode,score,updatedAt,updatedBy
 */
export function parseScoresSheetRows(
  rows: string[][],
  subjects: SubjectDef[],
  defaultAcademicYear: string
): ParsedScoresResult {
  if (rows.length <= 1) {
    return {
      scores: [],
      derivedStudents: [],
      derivedClasses: [],
      skippedRows: 0,
      duplicateUpdates: 0,
      monthsDetected: [],
    };
  }

  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, ''));
  const isOfficial12 =
    header.includes('scoreid') || header.includes('exammonth') || header.includes('studentname');

  const scoreMap = new Map<string, ScoreRecord>();
  const studentMap = new Map<string, Student>();
  const classMap = new Map<string, SchoolClass>();
  const monthsSet = new Set<string>();
  let skippedRows = 0;
  let duplicateUpdates = 0;

  const col = (r: string[], names: string[], fallback: number): string => {
    for (const n of names) {
      const idx = header.indexOf(n);
      if (idx >= 0) return (r[idx] ?? '').trim();
    }
    return (r[fallback] ?? '').trim();
  };

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.every((c) => !c)) continue;

    let academicYear = defaultAcademicYear;
    let classCode = '';
    let termId = 'nov';
    let studentId = '';
    let studentName = '';
    let subjectRaw = '';
    let scoreNum = NaN;
    let updatedAt = '';
    let updatedBy = '';

    if (isOfficial12) {
      academicYear = col(r, ['academicyear', 'year'], 1) || defaultAcademicYear;
      const monthRaw = col(r, ['exammonth', 'month', 'termid'], 3);
      termId = mapExamMonthToTermId(monthRaw);
      if (monthRaw) monthsSet.add(termId);
      classCode = col(r, ['classname', 'classcode', 'class'], 4).toUpperCase();
      studentId = col(r, ['studentid', 'id'], 5).toUpperCase();
      studentName = col(r, ['studentname', 'khmername', 'fullname'], 6);
      subjectRaw = col(r, ['subject', 'subjectcode'], 7);
      const rawScore = col(r, ['score'], 8);
      scoreNum = rawScore === '' ? NaN : Number(rawScore);
      updatedBy = col(r, ['teacherid', 'updatedby'], 10);
      updatedAt = col(r, ['updatedat'], 11) || new Date().toISOString();
    } else {
      academicYear = col(r, ['academicyear', 'year'], 0) || defaultAcademicYear;
      classCode = col(r, ['classcode', 'classname', 'class'], 1).toUpperCase();
      const termRaw = col(r, ['termid', 'exammonth', 'month'], 2);
      termId = mapExamMonthToTermId(termRaw);
      if (termRaw) monthsSet.add(termId);
      studentId = col(r, ['studentid', 'id'], 3).toUpperCase();
      subjectRaw = col(r, ['subjectcode', 'subject'], 4);
      const rawScore = col(r, ['score'], 5);
      scoreNum = rawScore === '' ? NaN : Number(rawScore);
      updatedAt = col(r, ['updatedat'], 6) || new Date().toISOString();
      updatedBy = col(r, ['updatedby', 'teacherid'], 7);
    }

    const subjectCode = normalizeSubjectCode(subjectRaw, subjects);
    if (!classCode || !isValidClassCode(classCode) || !studentId || !subjectCode || Number.isNaN(scoreNum)) {
      skippedRows++;
      continue;
    }

    // Track derived student & class metadata for optional sync
    if (!studentMap.has(studentId)) {
      studentMap.set(studentId, {
        studentId,
        khmerName: studentName || studentId,
        englishName: '',
        gender: 'M',
        dob: '',
        grade: extractGradeFromClassCode(classCode),
        classCode,
        guardianName: '',
        guardianPhone: '',
        status: 'ACTIVE',
        phone: '',
      });
    }
    if (!classMap.has(classCode)) {
      const grade = Number(classCode.match(/^(\d+)/)?.[1]) || 10;
      const section = classCode.replace(/^\d+/, '') || 'A';
      const track: TrackType =
        grade >= 11
          ? ['A', 'B', 'C', 'D'].includes(section.charAt(0))
            ? 'science'
            : 'social'
          : 'general';
      classMap.set(classCode, {
        classCode,
        grade,
        section,
        track,
        shift: grade <= 9 ? 'AM' : 'BOTH',
        status: 'ACTIVE',
        homeroomTeacherId: '',
        maxStudents: 45,
        academicYear,
        roomName: classCode,
      });
    }

    // Deduplicate keeping the latest UpdatedAt record
    const key = `${academicYear}|${classCode}|${termId}|${studentId}|${subjectCode}`;
    const existing = scoreMap.get(key);
    if (existing) {
      duplicateUpdates++;
      if ((updatedAt || '') >= (existing.updatedAt || '')) {
        scoreMap.set(key, {
          academicYear,
          classCode,
          termId,
          studentId,
          subjectCode,
          score: scoreNum,
          updatedAt,
          updatedBy,
        });
      }
    } else {
      scoreMap.set(key, {
        academicYear,
        classCode,
        termId,
        studentId,
        subjectCode,
        score: scoreNum,
        updatedAt,
        updatedBy,
      });
    }
  }

  return {
    scores: Array.from(scoreMap.values()),
    derivedStudents: Array.from(studentMap.values()),
    derivedClasses: Array.from(classMap.values()).sort((a, b) =>
      a.classCode.localeCompare(b.classCode, undefined, { numeric: true })
    ),
    skippedRows,
    duplicateUpdates,
    monthsDetected: Array.from(monthsSet),
  };
}

/** Parse Curriculum / CurriculumProfiles sheet rows */
export function parseCurriculumSheetRows(
  rows: string[][],
  subjects: SubjectDef[]
): CurriculumProfile[] {
  if (rows.length <= 1) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, ''));
  const col = (r: string[], names: string[], fallback: number): string => {
    for (const n of names) {
      const idx = header.indexOf(n);
      if (idx >= 0) return (r[idx] ?? '').trim();
    }
    return (r[fallback] ?? '').trim();
  };

  const out: CurriculumProfile[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const grade = Number(col(r, ['grade', 'level'], 0)) || 0;
    const rawTrack = col(r, ['track', 'stream'], 1).toLowerCase();
    const track: TrackType = rawTrack.includes('sci') || rawTrack.includes('វិទ្យាសាស្ត្រ')
      ? rawTrack.includes('សង្គម')
        ? 'social'
        : 'science'
      : rawTrack.includes('soc')
        ? 'social'
        : 'general';
    const subRaw = col(r, ['subjectcode', 'subject'], 2);
    const subjectCode = normalizeSubjectCode(subRaw, subjects);
    const weeklyHours = Number(col(r, ['weeklyhours', 'hours'], 3)) || 0;
    const maxScore = Number(col(r, ['maxscore', 'max'], 4)) || 50;
    const enabledRaw = col(r, ['isenabled', 'enabled', 'active'], 5).toLowerCase();
    const isEnabled =
      enabledRaw === '' ? weeklyHours > 0 : enabledRaw === 'true' || enabledRaw === '1' || enabledRaw === 'yes';

    if (grade < 7 || grade > 12 || !subjectCode) continue;
    out.push({ grade, track, subjectCode, weeklyHours, maxScore, isEnabled });
  }
  return out;
}

/** Parse Students sheet rows matching exact 10-column attachment CSV OR legacy 8-column headers (BOM-safe) */
export function parseStudentsSheetRows(
  rows: string[][],
  defaultClassCode = '7A'
): Student[] {
  if (rows.length <= 1) return [];
  const header = rows[0].map((h) =>
    String(h ?? '').replace(/^\uFEFF/, '').trim().toLowerCase().replace(/\s+/g, '')
  );
  const col = (r: string[], names: string[], fallback: number): string => {
    for (const n of names) {
      const idx = header.indexOf(n);
      if (idx >= 0) return String(r[idx] ?? '').trim();
    }
    return String(r[fallback] ?? '').trim();
  };
  const isNewSchema =
    header.includes('studentcode') ||
    header.includes('fullnamekh') ||
    header.includes('guardianname') ||
    header.includes('guardianphone');

  const out: Student[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.every((c) => !String(c ?? '').trim())) continue;
    const studentId = col(r, ['studentcode', 'studentid', 'id'], 0).toUpperCase();
    const khmerName = col(r, ['fullnamekh', 'khmername', 'fullname', 'name', 'studentname'], 1);
    const englishName = col(r, ['fullnameen', 'englishname', 'latinname'], 2);
    if (!studentId || (!khmerName && !englishName)) continue;
    const genderRaw = normalizeTeacherGender(col(r, ['gender', 'sex'], 3));
    const classCode = (
      isNewSchema
        ? col(r, ['class', 'classcode', 'classname'], 6)
        : col(r, ['classcode', 'classname', 'class'], 5)
    ).toUpperCase() || defaultClassCode;
    const rawGrade = isNewSchema ? Number(col(r, ['grade'], 5)) : 0;
    const grade = rawGrade >= 7 && rawGrade <= 12 ? rawGrade : extractGradeFromClassCode(classCode);
    const guardianName = isNewSchema ? col(r, ['guardianname', 'parentname'], 7) : '';
    const guardianPhone = isNewSchema
      ? col(r, ['guardianphone', 'parentphone', 'phone', 'tel'], 8)
      : col(r, ['phone', 'tel'], 7);
    const status = normalizeStudentStatus(
      isNewSchema ? col(r, ['status'], 9) : col(r, ['status'], 6)
    );

    out.push({
      studentId,
      khmerName: khmerName || englishName,
      englishName,
      gender: genderRaw === 'F' ? 'F' : 'M',
      dob: formatDobValue(col(r, ['dateofbirth', 'dob', 'birthday'], 4)),
      grade,
      classCode,
      guardianName,
      guardianPhone,
      status,
      phone: guardianPhone,
    });
  }
  return out;
}

/** Convert Teachers sheet rows (Excel or CSV) into TeacherProfile[] */
export function parseTeachersSheetRows(
  rows: string[][],
  defaultAcademicYear: string
): TeacherProfile[] {
  if (rows.length <= 1) return [];
  const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = rows.map((r) => r.map(esc).join(',')).join('\n');
  return parseTeachersCsv(csv, defaultAcademicYear);
}

/** Build official 12-column Scores rows matching uploaded file format */
export function buildOfficialScoresExportRows(db: SchoolDatabase): string[][] {
  const studentNameMap = new Map(db.students.map((s) => [s.studentId, s.khmerName]));
  const subjectNameMap = new Map(db.subjects.map((s) => [s.code, s.khmerName]));
  const currMaxMap = new Map(
    db.curriculum.map((p) => [`${p.grade}|${p.track}|${p.subjectCode}`, p.maxScore])
  );
  const classMap = new Map(db.classes.map((c) => [c.classCode, c]));

  return [
    [
      'ScoreID',
      'AcademicYear',
      'Semester',
      'ExamMonth',
      'ClassName',
      'StudentID',
      'StudentName',
      'Subject',
      'Score',
      'MaxScore',
      'TeacherID',
      'UpdatedAt',
    ],
    ...db.scores.map((sc, idx) => {
      const termMeta = EXAM_TERMS.find((t) => t.id === sc.termId);
      const cls = classMap.get(sc.classCode);
      const maxScore =
        (cls ? currMaxMap.get(`${cls.grade}|${cls.track}|${sc.subjectCode}`) : undefined) ??
        db.subjects.find((s) => s.code === sc.subjectCode)?.maxScore ??
        50;
      return [
        `SC${String(idx + 1).padStart(7, '0')}`,
        sc.academicYear,
        String(termMeta?.semester === 2 ? 2 : 1),
        termMeta?.labelKm ?? sc.termId,
        sc.classCode,
        sc.studentId,
        studentNameMap.get(sc.studentId) ?? '',
        subjectNameMap.get(sc.subjectCode) ?? sc.subjectCode,
        String(sc.score),
        String(maxScore),
        sc.updatedBy ?? '',
        sc.updatedAt ?? '',
      ];
    }),
  ];
}

export function buildCurriculumExportRows(db: SchoolDatabase): string[][] {
  return [
    ['grade', 'track', 'subjectCode', 'subjectNameKm', 'weeklyHours', 'maxScore', 'isEnabled'],
    ...db.curriculum.map((p) => [
      String(p.grade),
      p.track,
      p.subjectCode,
      db.subjects.find((s) => s.code === p.subjectCode)?.khmerName ?? p.subjectCode,
      String(p.weeklyHours),
      String(p.maxScore),
      String(p.isEnabled),
    ]),
  ];
}

export function buildStudentsExportRows(db: SchoolDatabase): string[][] {
  return [
    [...STUDENT_SHEET_HEADERS],
    ...db.students.map(studentToSheetRow),
  ];
}

export function buildFourSheetExportTabs(db: SchoolDatabase) {
  return [
    { name: 'Scores', rows: buildOfficialScoresExportRows(db) },
    { name: 'Curriculum', rows: buildCurriculumExportRows(db) },
    { name: 'Teachers', rows: buildTeachersCsvRows(db.teachers) },
    { name: 'Students', rows: buildStudentsExportRows(db) },
  ];
}

export function buildClassesExportRows(db: SchoolDatabase): string[][] {
  return [
    ['classCode', 'grade', 'section', 'track', 'shift', 'status', 'homeroomTeacherId', 'maxStudents', 'academicYear', 'roomName'],
    ...db.classes.map((c) => [
      c.classCode,
      String(c.grade),
      c.section,
      c.track,
      c.shift,
      c.status,
      c.homeroomTeacherId,
      String(c.maxStudents),
      c.academicYear,
      c.roomName,
    ]),
  ];
}

export function buildAccountsExportRows(db: SchoolDatabase): string[][] {
  return [
    ['uid', 'email', 'displayName', 'role', 'teacherId', 'assignedClasses', 'assignedSubjects', 'assignedSubject', 'status', 'source'],
    ...db.accounts.map((a) => [
      a.uid,
      a.email,
      a.displayName,
      a.role,
      a.teacherId,
      a.assignedClasses.join(';'),
      a.assignedSubjects.join(';'),
      a.assignedSubject,
      a.status,
      a.source,
    ]),
  ];
}

export function buildTimetableExportRows(db: SchoolDatabase): string[][] {
  return [
    ['semester', 'id', 'classCode', 'subjectCode', 'teacherId', 'day', 'period', 'roomId', 'duration', 'isPinned', 'isManualLock'],
    ...db.timetable.map((sl) => [
      String(sl.semester),
      sl.id,
      sl.classCode,
      sl.subjectCode,
      sl.teacherId,
      sl.day,
      sl.period,
      sl.roomId,
      String(sl.duration),
      String(sl.isPinned),
      String(sl.isManualLock),
    ]),
  ];
}

export function buildAttendanceExportRows(db: SchoolDatabase): string[][] {
  return [
    ['date', 'classCode', 'studentId', 'status', 'note', 'updatedBy'],
    ...db.attendance.map((a) => [a.date, a.classCode, a.studentId, a.status, a.note, a.updatedBy]),
  ];
}

export function buildAllEightSheetExportTabs(db: SchoolDatabase) {
  return [
    { name: 'Scores', rows: buildOfficialScoresExportRows(db) },
    { name: 'Curriculum', rows: buildCurriculumExportRows(db) },
    { name: 'Teachers', rows: buildTeachersCsvRows(db.teachers) },
    { name: 'Students', rows: buildStudentsExportRows(db) },
    { name: 'Classes', rows: buildClassesExportRows(db) },
    { name: 'Accounts', rows: buildAccountsExportRows(db) },
    { name: 'Timetable', rows: buildTimetableExportRows(db) },
    { name: 'Attendance', rows: buildAttendanceExportRows(db) },
  ];
}

export function parseClassesSheetRows(rows: string[][], defaultAcademicYear: string): SchoolClass[] {
  if (rows.length <= 1) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, ''));
  const col = (r: string[], names: string[], fb: number) => {
    for (const n of names) {
      const i = header.indexOf(n);
      if (i >= 0) return (r[i] ?? '').trim();
    }
    return (r[fb] ?? '').trim();
  };
  const out: SchoolClass[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const classCode = col(r, ['classcode', 'classname', 'class'], 0).toUpperCase();
    if (!classCode || !isValidClassCode(classCode)) continue;
    const grade = Number(col(r, ['grade'], 1)) || Number(classCode.match(/^(\d+)/)?.[1]) || 10;
    const section = col(r, ['section'], 2) || classCode.replace(/^\d+/, '') || 'A';
    const rawTrack = col(r, ['track', 'stream'], 3).toLowerCase();
    const track: TrackType = rawTrack === 'science' ? 'science' : rawTrack === 'social' ? 'social' : 'general';
    const rawShift = col(r, ['shift'], 4).toUpperCase();
    const shift: SchoolClass['shift'] = rawShift === 'AM' ? 'AM' : rawShift === 'PM' ? 'PM' : 'BOTH';
    const status: SchoolClass['status'] =
      col(r, ['status'], 5).toUpperCase() === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';
    out.push({
      classCode,
      grade,
      section,
      track,
      shift,
      status,
      homeroomTeacherId: col(r, ['homeroomteacherid', 'homeroom'], 6),
      maxStudents: Number(col(r, ['maxstudents'], 7)) || 45,
      academicYear: col(r, ['academicyear'], 8) || defaultAcademicYear,
      roomName: col(r, ['roomname', 'room'], 9) || classCode,
    });
  }
  return out;
}

export function parseAttendanceSheetRows(rows: string[][]) {
  if (rows.length <= 1) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, ''));
  const col = (r: string[], names: string[], fb: number) => {
    for (const n of names) {
      const i = header.indexOf(n);
      if (i >= 0) return (r[i] ?? '').trim();
    }
    return (r[fb] ?? '').trim();
  };
  const out: SchoolDatabase['attendance'] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const date = col(r, ['date'], 0);
    const classCode = col(r, ['classcode', 'classname'], 1).toUpperCase();
    const studentId = col(r, ['studentid'], 2).toUpperCase();
    if (!date || !classCode || !studentId) continue;
    const rawStatus = col(r, ['status'], 3).toUpperCase();
    const status =
      rawStatus === 'ABSENT' || rawStatus === 'EXCUSED' || rawStatus === 'LATE'
        ? rawStatus
        : 'PRESENT';
    out.push({
      date,
      classCode,
      studentId,
      status,
      note: col(r, ['note'], 4),
      updatedBy: col(r, ['updatedby'], 5),
    });
  }
  return out;
}

export function parseAccountsSheetRows(rows: string[][]) {
  if (rows.length <= 1) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, ''));
  const col = (r: string[], names: string[], fb: number) => {
    for (const n of names) {
      const i = header.indexOf(n);
      if (i >= 0) return (r[i] ?? '').trim();
    }
    return (r[fb] ?? '').trim();
  };
  const splitList = (v: string) =>
    v
      .split(v.includes(';') ? ';' : ',')
      .map((s) => s.trim())
      .filter(Boolean);
  const out: SchoolDatabase['accounts'] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const email = col(r, ['email'], 1);
    const uid = col(r, ['uid'], 0) || `acc-${i}`;
    if (!email) continue;
    const rawRole = col(r, ['role'], 3).toUpperCase();
    const role: SchoolDatabase['accounts'][number]['role'] =
      rawRole === 'SUPER_ADMIN' || rawRole === 'CO_ADMIN' || rawRole === 'PRINCIPAL'
        ? rawRole
        : 'TEACHER';
    const rawStatus = col(r, ['status'], 8).toUpperCase();
    const status: SchoolDatabase['accounts'][number]['status'] =
      rawStatus === 'INVITED' || rawStatus === 'DISABLED' ? rawStatus : 'ACTIVE';
    const source: SchoolDatabase['accounts'][number]['source'] =
      col(r, ['source'], 9).toUpperCase() === 'PRE_AUTH' ? 'PRE_AUTH' : 'ACTIVE';
    const assignedSubjects = splitList(col(r, ['assignedsubjects'], 6)).map((s) => s.toLowerCase());
    out.push({
      uid,
      email,
      displayName: col(r, ['displayname', 'name'], 2) || email,
      role,
      teacherId: col(r, ['teacherid'], 4),
      assignedClasses: splitList(col(r, ['assignedclasses'], 5)).map((c) => c.toUpperCase()),
      assignedSubjects,
      assignedSubject: col(r, ['assignedsubject'], 7).toLowerCase() || assignedSubjects[0] || '',
      subjectClassMap: {},
      status,
      source,
    });
  }
  return out;
}

export function parseTimetableSheetRows(rows: string[][]) {
  if (rows.length <= 1) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, ''));
  const col = (r: string[], names: string[], fb: number) => {
    for (const n of names) {
      const i = header.indexOf(n);
      if (i >= 0) return (r[i] ?? '').trim();
    }
    return (r[fb] ?? '').trim();
  };
  const out: SchoolDatabase['timetable'] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const classCode = col(r, ['classcode', 'classname'], 2).toUpperCase();
    const subjectCode = col(r, ['subjectcode', 'subject'], 3).toLowerCase();
    if (!classCode || !subjectCode) continue;
    out.push({
      semester: Number(col(r, ['semester'], 0)) === 2 ? 2 : 1,
      id: col(r, ['id'], 1) || `slot-${i}`,
      classCode,
      subjectCode,
      teacherId: col(r, ['teacherid'], 4),
      day: (col(r, ['day'], 5) || 'Mon') as SchoolDatabase['timetable'][number]['day'],
      period: (col(r, ['period'], 6) || 'M1') as SchoolDatabase['timetable'][number]['period'],
      roomId: col(r, ['roomid', 'room'], 7) || classCode,
      duration: Number(col(r, ['duration'], 8)) === 2 ? 2 : 1,
      isPinned: col(r, ['ispinned'], 9).toLowerCase() === 'true',
      isManualLock: col(r, ['ismanuallock'], 10).toLowerCase() === 'true',
    });
  }
  return out;
}

/** Download UTF-8 BOM CSV using either comma or semicolon delimiter (Excel locale compatibility) */
export function downloadDelimitedCsv(
  filename: string,
  rows: (string | number)[][],
  delimiter: ',' | ';' = ','
): void {
  const escape = (v: string | number) => {
    const str = String(v ?? '');
    if (str.includes('"') || str.includes(delimiter) || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const body = rows.map((r) => r.map(escape).join(delimiter)).join('\n');
  const blob = new Blob(['\uFEFF' + body], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Empty/sample template rows for any of the 8 database tabs */
export function getTemplateRows(tab: string): string[][] {
  switch (tab) {
    case 'scores':
      return [
        ['ScoreID', 'AcademicYear', 'Semester', 'ExamMonth', 'ClassName', 'StudentID', 'StudentName', 'Subject', 'Score', 'MaxScore', 'TeacherID', 'UpdatedAt'],
        ['SC0000001', '2026-2027', '1', 'ខែធ្នូ', '7A', 'CTCTK000001', 'សុខ ចាន់ថន', 'គណិតវិទ្យា', '42', '50', '2400008', '2026-12-25 09:00:00'],
      ];
    case 'curriculum':
      return [
        ['grade', 'track', 'subjectCode', 'subjectNameKm', 'weeklyHours', 'maxScore', 'isEnabled'],
        ['10', 'general', 'math', 'គណិតវិទ្យា', '5', '100', 'true'],
      ];
    case 'teachers':
      return [
        ['TeacherID', 'FamilyName', 'GivenName', 'FullName', 'Gender', 'DOB', 'Phone', 'Specialization', 'Subject', 'Position', 'Department', 'AcademicYear', 'TeachingClasses', 'Status'],
        ['2400002', 'មួង', 'ថៃ', 'មួង ថៃ', 'ប្រុស', '8/3/1988', '098394488', 'អក្សរសាស្ត្រខ្មែរ(Khmer)', 'ភាសាខ្មែរ', 'បង្រៀន', 'បង្រៀន', '2026-2027', '7A;7B;11A;11B', 'active'],
      ];
    case 'students':
      return [
        [...STUDENT_SHEET_HEADERS],
        ['CTCTK000001', 'សុខ ចាន់ថន', 'Sok Chanthon', 'M', '2014-04-16', '7', '7B', 'ខាត់ ធា', '016833131', 'active'],
      ];
    case 'classes':
      return [
        ['classCode', 'grade', 'section', 'track', 'shift', 'status', 'homeroomTeacherId', 'maxStudents', 'academicYear', 'roomName'],
        ['7A', '7', 'A', 'general', 'AM', 'ACTIVE', '', '45', '2026-2027', 'RM-101'],
      ];
    case 'accounts':
      return [
        ['uid', 'email', 'displayName', 'role', 'teacherId', 'assignedClasses', 'assignedSubjects', 'assignedSubject', 'status', 'source'],
        ['u-2400002', 'teacher@school.edu.kh', 'មួង ថៃ', 'TEACHER', '2400002', '7A;7B', 'khmer', 'khmer', 'ACTIVE', 'ACTIVE'],
      ];
    case 'timetable':
      return [
        ['semester', 'id', 'classCode', 'subjectCode', 'teacherId', 'day', 'period', 'roomId', 'duration', 'isPinned', 'isManualLock'],
        ['1', 'slot-1', '7A', 'math', '2400008', 'Mon', 'M1', 'RM-101', '1', 'false', 'false'],
      ];
    case 'attendance':
    default:
      return [
        ['date', 'classCode', 'studentId', 'status', 'note', 'updatedBy'],
        ['2026-12-25', '7A', 'CTCTK000001', 'PRESENT', '', 'teacher@school.edu.kh'],
      ];
  }
}
