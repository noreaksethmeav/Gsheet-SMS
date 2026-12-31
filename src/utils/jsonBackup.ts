import { DEFAULT_CONFIG, DEFAULT_SUBJECTS } from '../constants/moeys';
import type {
  AttendanceRecord,
  AttendanceStatus,
  CurriculumProfile,
  DayOfWeek,
  GenderType,
  PeriodCode,
  SchoolClass,
  SchoolConfig,
  SchoolDatabase,
  ScoreRecord,
  Student,
  SubjectDef,
  TeacherProfile,
  TimetableSlot,
  TrackType,
} from '../types/school';
import { mapExamMonthToTermId } from './dataExchange';
import {
  extractGradeFromClassCode,
  isValidClassCode,
  normalizeStudentStatus,
} from './sheetsApi';
import {
  formatDobValue,
  normalizeTeacherGender,
  normalizeTeacherStatus,
} from './teacherCsv';
import { normalizeSubjectCode } from './teacherSync';

export const JSON_BACKUP_FORMAT = 'satkhs-google-sheet-backup';
export const JSON_BACKUP_VERSION = 1;

export interface FullJsonBackupFile {
  format: string;
  version: number;
  exportedAt: string;
  spreadsheetId: string;
  spreadsheetTitle: string;
  counts: Record<string, number>;
  data: {
    classes: SchoolClass[];
    students: Student[];
    subjects: SubjectDef[];
    curriculum: CurriculumProfile[];
    teachers: TeacherProfile[];
    accounts: SchoolDatabase['accounts'];
    scores: ScoreRecord[];
    timetable: TimetableSlot[];
    attendance: AttendanceRecord[];
    config: SchoolConfig;
  };
}

export interface ParsedJsonBackupResult {
  format: 'native' | 'external_firestore';
  formatLabel: string;
  exportedAt?: string;
  academicYear: string;
  payload: {
    classes?: SchoolClass[];
    students?: Student[];
    subjects?: SubjectDef[];
    curriculum?: CurriculumProfile[];
    teachers?: TeacherProfile[];
    accounts?: SchoolDatabase['accounts'];
    scores?: ScoreRecord[];
    timetable?: TimetableSlot[];
    attendance?: AttendanceRecord[];
    config?: SchoolConfig;
  };
  stats: {
    students: number;
    scores: number;
    matchedStudentsInScores: number;
    classes: number;
    teachers: number;
    timetable: number;
    attendance: number;
    accounts: number;
    skippedScores: number;
    unmappedSubjects: string[];
    termsDetected: string[];
  };
}

/** Build a complete JSON snapshot of the live Google Sheets database */
export function buildFullJsonBackup(db: SchoolDatabase): FullJsonBackupFile {
  return {
    format: JSON_BACKUP_FORMAT,
    version: JSON_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    spreadsheetId: db.spreadsheetId,
    spreadsheetTitle: db.spreadsheetTitle,
    counts: {
      classes: db.classes.length,
      students: db.students.length,
      subjects: db.subjects.length,
      curriculum: db.curriculum.length,
      teachers: db.teachers.length,
      accounts: db.accounts.length,
      scores: db.scores.length,
      timetable: db.timetable.length,
      attendance: db.attendance.length,
    },
    data: {
      classes: db.classes,
      students: db.students,
      subjects: db.subjects,
      curriculum: db.curriculum,
      teachers: db.teachers,
      accounts: db.accounts,
      scores: db.scores,
      timetable: db.timetable,
      attendance: db.attendance,
      config: db.config,
    },
  };
}

/** Trigger browser download of a complete timestamped JSON backup file */
export function downloadJsonBackup(db: SchoolDatabase): string {
  const backup = buildFullJsonBackup(db);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeName = (db.spreadsheetTitle || 'SATKHS_School_Database').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const filename = `${safeName}_Backup_${dateStamp}.json`;
  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return filename;
}

/** Map external backup term codes (e.g. 2026_M1, 2026_M2, 2026_S1) to canonical app termIds */
export function mapBackupTermId(rawTermId: string, rawTermLabel = ''): string {
  const id = String(rawTermId ?? '').trim().toUpperCase();
  const suffixMatch = id.match(/(?:^|[_-])(M[1-8]|S[12])$/);
  if (suffixMatch) {
    switch (suffixMatch[1]) {
      case 'M1':
        return 'nov';
      case 'M2':
        return 'dec';
      case 'M3':
        return 'jan';
      case 'M4':
        return 'feb';
      case 'S1':
        return 's1_exam';
      case 'M5':
        return 'apr';
      case 'M6':
        return 'may';
      case 'M7':
        return 'jun';
      case 'M8':
        return 'jul';
      case 'S2':
        return 's2_exam';
    }
  }
  const lower = String(rawTermId ?? '').trim().toLowerCase();
  if (
    ['nov', 'dec', 'jan', 'feb', 's1_exam', 'apr', 'may', 'jun', 'jul', 's2_exam'].includes(lower)
  ) {
    return lower;
  }
  const labelClean = String(rawTermLabel ?? '').trim();
  if (labelClean) {
    // Handle Khmer/English phrases like "ប្រឡងប្រចាំខែ វិច្ឆិកា" or "December Exam"
    if (/វិច្ឆិកា|nov/i.test(labelClean)) return 'nov';
    if (/ធ្នូ|dec/i.test(labelClean)) return 'dec';
    if (/មករា|jan/i.test(labelClean)) return 'jan';
    if (/កុម្ភៈ|feb/i.test(labelClean)) return 'feb';
    if (/ឆមាសទី\s*[១1]|semester\s*1/i.test(labelClean)) return 's1_exam';
    if (/មេសា|apr/i.test(labelClean)) return 'apr';
    if (/ឧសភា|may/i.test(labelClean)) return 'may';
    if (/មិថុនា|jun/i.test(labelClean)) return 'jun';
    if (/កក្កដា|jul/i.test(labelClean)) return 'jul';
    if (/ឆមាសទី\s*[២2]|semester\s*2/i.test(labelClean)) return 's2_exam';
    return mapExamMonthToTermId(labelClean);
  }
  return 'nov';
}

function timestampToIso(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  if (raw && typeof raw === 'object' && 'seconds' in raw) {
    const sec = Number((raw as { seconds?: number }).seconds);
    if (Number.isFinite(sec) && sec > 0) return new Date(sec * 1000).toISOString();
  }
  return fallback;
}

function mapPeriodNumberToCode(raw: unknown): PeriodCode {
  if (typeof raw === 'string') {
    const up = raw.trim().toUpperCase();
    if (['M1', 'M2', 'M3', 'M4', 'M5', 'A1', 'A2', 'A3'].includes(up)) return up as PeriodCode;
  }
  const n = Number(raw);
  switch (n) {
    case 1:
      return 'M1';
    case 2:
      return 'M2';
    case 3:
      return 'M3';
    case 4:
      return 'M4';
    case 5:
      return 'M5';
    case 6:
      return 'A1';
    case 7:
      return 'A2';
    case 8:
      return 'A3';
    default:
      return 'M1';
  }
}

/**
 * Parse either:
 * 1) Native SATKHS Google Sheet JSON backup
 * 2) External Firestore JSON backup (collections.students, collections.scores, etc.)
 */
export function parseJsonBackup(
  rawText: string,
  currentDb: SchoolDatabase
): ParsedJsonBackupResult {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const parsed = JSON.parse(cleaned) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid JSON backup file.');
  }

  const subjects = currentDb.subjects.length > 0 ? currentDb.subjects : DEFAULT_SUBJECTS;
  const nowIso = new Date().toISOString();

  // Case 1: Native backup format (or raw SchoolDatabase JSON)
  const nativeData =
    parsed.format === JSON_BACKUP_FORMAT && parsed.data && typeof parsed.data === 'object'
      ? (parsed.data as Record<string, unknown>)
      : Array.isArray(parsed.students) || Array.isArray(parsed.scores) || Array.isArray(parsed.classes)
        ? parsed
        : null;

  if (nativeData && !('collections' in parsed)) {
    const students = Array.isArray(nativeData.students)
      ? (nativeData.students as Student[]).map((s) => {
          const classCode = String(s.classCode ?? '').trim().toUpperCase();
          const phoneVal = String(s.guardianPhone || s.phone || '').trim();
          return {
            studentId: String(s.studentId ?? '').trim().toUpperCase(),
            khmerName: String(s.khmerName ?? '').trim(),
            englishName: String(s.englishName ?? '').trim(),
            gender: (String(s.gender ?? 'M').toUpperCase() === 'F' ? 'F' : 'M') as GenderType,
            dob: formatDobValue(String(s.dob ?? '')),
            grade: Number(s.grade) || extractGradeFromClassCode(classCode),
            classCode,
            guardianName: String(s.guardianName ?? '').trim(),
            guardianPhone: phoneVal,
            status: normalizeStudentStatus(s.status),
            phone: phoneVal,
          };
        }).filter((s) => s.studentId && (s.khmerName || s.englishName))
      : undefined;

    const classes = Array.isArray(nativeData.classes)
      ? (nativeData.classes as SchoolClass[]).filter((c) => isValidClassCode(c.classCode))
      : undefined;
    const scores = Array.isArray(nativeData.scores)
      ? (nativeData.scores as ScoreRecord[]).filter(
          (sc) => sc.studentId && sc.subjectCode && isValidClassCode(sc.classCode)
        )
      : undefined;
    const teachers = Array.isArray(nativeData.teachers)
      ? (nativeData.teachers as TeacherProfile[])
      : undefined;
    const accounts = Array.isArray(nativeData.accounts)
      ? (nativeData.accounts as SchoolDatabase['accounts'])
      : undefined;
    const timetable = Array.isArray(nativeData.timetable)
      ? (nativeData.timetable as TimetableSlot[])
      : undefined;
    const attendance = Array.isArray(nativeData.attendance)
      ? (nativeData.attendance as AttendanceRecord[])
      : undefined;
    const curriculum = Array.isArray(nativeData.curriculum)
      ? (nativeData.curriculum as CurriculumProfile[])
      : undefined;
    const nativeSubjects = Array.isArray(nativeData.subjects)
      ? (nativeData.subjects as SubjectDef[])
      : undefined;
    const config =
      nativeData.config && typeof nativeData.config === 'object'
        ? { ...currentDb.config, ...(nativeData.config as Partial<SchoolConfig>) }
        : undefined;

    const studentSet = new Set((students ?? currentDb.students).map((s) => s.studentId));
    const matchedIds = new Set<string>();
    const termSet = new Set<string>();
    (scores ?? []).forEach((sc) => {
      termSet.add(sc.termId);
      if (studentSet.has(sc.studentId)) matchedIds.add(sc.studentId);
    });

    return {
      format: 'native',
      formatLabel: 'SATKHS Google Sheet Backup (.json)',
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : undefined,
      academicYear: config?.activeAcademicYear ?? currentDb.config.activeAcademicYear,
      payload: {
        classes,
        students,
        subjects: nativeSubjects,
        curriculum,
        teachers,
        accounts,
        scores,
        timetable,
        attendance,
        config,
      },
      stats: {
        students: students?.length ?? 0,
        scores: scores?.length ?? 0,
        matchedStudentsInScores: matchedIds.size,
        classes: classes?.length ?? 0,
        teachers: teachers?.length ?? 0,
        timetable: timetable?.length ?? 0,
        attendance: attendance?.length ?? 0,
        accounts: accounts?.length ?? 0,
        skippedScores: 0,
        unmappedSubjects: [],
        termsDetected: Array.from(termSet),
      },
    };
  }

  // Case 2: External Firestore Backup JSON (`collections: { students, scores, classes, ... }`)
  if (!parsed.collections || typeof parsed.collections !== 'object') {
    throw new Error(
      'Unrecognized JSON format. Expected either a SATKHS Google Sheet Backup or a backup with a "collections" object.'
    );
  }

  const col = parsed.collections as Record<string, unknown>;
  const meta = (col.schoolMeta && typeof col.schoolMeta === 'object'
    ? col.schoolMeta
    : {}) as Record<string, unknown>;
  const backupAcademicYear =
    String(meta.academicYear ?? '').trim() || currentDb.config.activeAcademicYear || DEFAULT_CONFIG.activeAcademicYear;

  // Students (10-column schema)
  const rawStudents = Array.isArray(col.students) ? (col.students as Record<string, unknown>[]) : [];
  const students: Student[] = [];
  const studentClassMap = new Map<string, string>();
  for (const s of rawStudents) {
    const studentId = String(s.studentCode ?? s.studentId ?? s.id ?? '').trim().toUpperCase();
    const khmerName = String(s.fullNameKh ?? s.khmerName ?? '').trim();
    const englishName = String(s.fullNameEn ?? s.englishName ?? '').trim();
    if (!studentId || (!khmerName && !englishName)) continue;
    const classCode = String(s.classCode ?? s.class ?? '').trim().toUpperCase();
    const grade = Number(s.grade) || extractGradeFromClassCode(classCode);
    const guardianPhone = String(s.guardianPhone ?? s.fatherPhone ?? s.motherPhone ?? s.phone ?? '').trim();
    const guardianName = String(s.guardianName ?? s.fatherName ?? s.motherName ?? '').trim();
    students.push({
      studentId,
      khmerName: khmerName || englishName,
      englishName,
      gender: String(s.gender ?? 'M').trim().toUpperCase() === 'F' ? 'F' : 'M',
      dob: formatDobValue(String(s.dateOfBirth ?? s.dob ?? '')),
      grade,
      classCode,
      guardianName,
      guardianPhone,
      status: normalizeStudentStatus(String(s.status ?? 'active')),
      phone: guardianPhone,
    });
    studentClassMap.set(studentId, classCode);
  }

  const validStudentIds = new Set<string>([
    ...currentDb.students.map((s) => s.studentId.toUpperCase()),
    ...students.map((s) => s.studentId),
  ]);

  // Scores (flatten `entries[studentCode][subjectCode] = score`)
  const rawScoreDocs = Array.isArray(col.scores) ? (col.scores as Record<string, unknown>[]) : [];
  const scoreMap = new Map<string, ScoreRecord>();
  const unmappedSubjSet = new Set<string>();
  const termSet = new Set<string>();
  const matchedStudentsInScores = new Set<string>();
  let skippedScores = 0;

  for (const doc of rawScoreDocs) {
    const academicYear = String(doc.academicYear ?? backupAcademicYear).trim() || backupAcademicYear;
    const docClassCode = String(doc.classCode ?? '').trim().toUpperCase();
    if (!isValidClassCode(docClassCode)) continue;
    const termId = mapBackupTermId(String(doc.termId ?? ''), String(doc.termLabel ?? ''));
    termSet.add(termId);
    const updatedAt = timestampToIso(doc.updatedAt, nowIso);
    const updatedBy = String(doc.updatedByName ?? doc.updatedBy ?? 'json_import').trim();
    const entries = doc.entries && typeof doc.entries === 'object'
      ? (doc.entries as Record<string, Record<string, unknown>>)
      : {};

    for (const [rawSid, subjObj] of Object.entries(entries)) {
      const studentId = rawSid.trim().toUpperCase();
      if (!studentId || !subjObj || typeof subjObj !== 'object') continue;
      if (validStudentIds.size > 0 && !validStudentIds.has(studentId)) {
        skippedScores++;
        continue;
      }
      const resolvedClass = studentClassMap.get(studentId) || docClassCode;
      for (const [rawSubj, rawVal] of Object.entries(subjObj)) {
        if (rawVal === null || rawVal === undefined || rawVal === '') continue;
        const num = Number(rawVal);
        if (Number.isNaN(num)) {
          skippedScores++;
          continue;
        }
        const subjectCode = normalizeSubjectCode(rawSubj, subjects);
        if (!subjectCode) {
          unmappedSubjSet.add(rawSubj);
          skippedScores++;
          continue;
        }
        matchedStudentsInScores.add(studentId);
        const key = `${academicYear}|${resolvedClass}|${termId}|${studentId}|${subjectCode}`;
        scoreMap.set(key, {
          academicYear,
          classCode: resolvedClass,
          termId,
          studentId,
          subjectCode,
          score: num,
          updatedAt,
          updatedBy,
        });
      }
    }
  }
  const scores = Array.from(scoreMap.values());

  // Classes
  const rawClasses = Array.isArray(col.classes) ? (col.classes as Record<string, unknown>[]) : [];
  const classes: SchoolClass[] = rawClasses
    .map((c) => {
      const classCode = String(c.classCode ?? '').trim().toUpperCase();
      const grade = Number(c.grade) || extractGradeFromClassCode(classCode) || 10;
      const trackRaw = String(c.track ?? 'general').toLowerCase();
      const track: TrackType =
        trackRaw === 'science' ? 'science' : trackRaw === 'social' ? 'social' : 'general';
      return {
        classCode,
        grade,
        section: String(c.section ?? classCode.replace(/^\d+/, '')).trim() || 'A',
        track,
        shift: 'BOTH' as SchoolClass['shift'],
        status: 'ACTIVE' as const,
        homeroomTeacherId: String(c.homeroomTeacherId ?? '').trim(),
        maxStudents: Math.max(45, Number(c.studentCount) || 45),
        academicYear: String(c.academicYear ?? backupAcademicYear).trim(),
        roomName: String(c.roomName ?? `RM-${classCode}`).trim(),
      };
    })
    .filter((c) => isValidClassCode(c.classCode));

  // Teachers
  const rawTeachers = Array.isArray(col.teachers) ? (col.teachers as Record<string, unknown>[]) : [];
  const teachers: TeacherProfile[] = rawTeachers
    .map((t) => {
      const teacherId = String(t.teacherId ?? '').trim();
      const fullName = String(t.name ?? t.fullName ?? '').trim();
      const familyName = String(t.familyName ?? fullName.split(/\s+/)[0] ?? '').trim();
      const givenName = String(t.givenName ?? fullName.split(/\s+/).slice(1).join(' ') ?? '').trim();
      const teachingClasses = Array.isArray(t.teachingClasses)
        ? t.teachingClasses.map((cc) => String(cc).trim().toUpperCase()).filter(Boolean)
        : [];
      return {
        teacherId,
        familyName,
        givenName,
        fullName: fullName || `${familyName} ${givenName}`.trim(),
        khmerName: fullName || `${familyName} ${givenName}`.trim(),
        englishName: String(t.englishName ?? '').trim(),
        gender: normalizeTeacherGender(String(t.gender ?? '')),
        dob: formatDobValue(String(t.dob ?? '')),
        phone: String(t.phone ?? '').trim(),
        specialization: String(t.specialization ?? t.subject ?? '').trim(),
        subject: String(t.subject ?? '').trim(),
        position: String(t.position ?? 'បង្រៀន').trim() || 'បង្រៀន',
        department: String(t.department ?? 'បង្រៀន').trim() || 'បង្រៀន',
        academicYear: String(t.academicYear ?? backupAcademicYear).trim(),
        teachingClasses,
        status: normalizeTeacherStatus(String(t.status ?? 'active')),
        email: String(t.email ?? '').trim(),
        homeroomClass: String(t.homeroomClass ?? '').trim().toUpperCase(),
        grade: Number(t.grade) || extractGradeFromClassCode(teachingClasses[0] ?? '') || 10,
        workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as DayOfWeek[],
        shift: 'BOTH' as const,
        maxWeeklyHours: 18,
        manualLock: false,
        role: 'TEACHER' as const,
      };
    })
    .filter((t) => Boolean(t.teacherId) && Boolean(t.fullName));

  // Timetable
  const rawTimetable = Array.isArray(col.timetable) ? (col.timetable as Record<string, unknown>[]) : [];
  const timetable: TimetableSlot[] = rawTimetable
    .map((sl, idx): TimetableSlot | null => {
      const classCode = String(sl.classCode ?? '').trim().toUpperCase();
      const subjectCode = normalizeSubjectCode(String(sl.subjectCode ?? sl.subject ?? ''), subjects);
      if (!isValidClassCode(classCode) || !subjectCode) return null;
      return {
        semester: Number(sl.semester) === 2 ? 2 : 1,
        id: String(sl.id ?? `slot-${idx}`),
        classCode,
        subjectCode,
        teacherId: String(sl.teacherId ?? '').trim(),
        day: (String(sl.dayOfWeek ?? sl.day ?? 'Mon') as DayOfWeek) || 'Mon',
        period: mapPeriodNumberToCode(sl.period),
        roomId: String(sl.room ?? sl.roomId ?? classCode).trim(),
        duration: Number(sl.duration) === 2 ? 2 : 1,
        isPinned: Boolean(sl.pinned ?? sl.isPinned),
        isManualLock: false,
      };
    })
    .filter((x): x is TimetableSlot => x !== null);

  // Attendance
  const rawAttendance = Array.isArray(col.attendance) ? (col.attendance as Record<string, unknown>[]) : [];
  const attendance: AttendanceRecord[] = rawAttendance
    .map((a) => ({
      date: String(a.date ?? '').trim(),
      classCode: String(a.classCode ?? '').trim().toUpperCase(),
      studentId: String(a.studentId ?? a.studentCode ?? '').trim().toUpperCase(),
      status: (String(a.status ?? 'PRESENT').toUpperCase() as AttendanceStatus) || 'PRESENT',
      note: String(a.note ?? '').trim(),
      updatedBy: String(a.updatedBy ?? '').trim(),
    }))
    .filter((a) => Boolean(a.date && a.classCode && a.studentId));

  // Config updates (academicYear + academicYears + lockedTerms from periodLocks)
  const rawLocks = Array.isArray(col.periodLocks) ? (col.periodLocks as Record<string, unknown>[]) : [];
  const lockedTermsSet = new Set<string>();
  for (const l of rawLocks) {
    if (l.locked === true) {
      const pid = String(l.periodId ?? '');
      // Prefer year-scoped lock entries like 2026-2027_2026_M1
      if (pid.startsWith(backupAcademicYear) || !pid.includes('-')) {
        lockedTermsSet.add(mapBackupTermId(pid.replace(`${backupAcademicYear}_`, '')));
      }
    }
  }
  const academicYears = Array.from(
    new Set([...(currentDb.config.academicYears ?? []), backupAcademicYear])
  ).sort();
  const config: SchoolConfig = {
    ...currentDb.config,
    activeAcademicYear: backupAcademicYear,
    academicYears,
    lockedTerms:
      lockedTermsSet.size > 0 ? Array.from(lockedTermsSet) : currentDb.config.lockedTerms,
    appsScriptUrl: currentDb.config.appsScriptUrl,
  };

  return {
    format: 'external_firestore',
    formatLabel: 'External School System Backup (.json)',
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : undefined,
    academicYear: backupAcademicYear,
    payload: {
      classes: classes.length > 0 ? classes : undefined,
      students: students.length > 0 ? students : undefined,
      teachers: teachers.length > 0 ? teachers : undefined,
      scores: scores.length > 0 ? scores : undefined,
      timetable: timetable.length > 0 ? timetable : undefined,
      attendance: attendance.length > 0 ? attendance : undefined,
      config,
    },
    stats: {
      students: students.length,
      scores: scores.length,
      matchedStudentsInScores: matchedStudentsInScores.size,
      classes: classes.length,
      teachers: teachers.length,
      timetable: timetable.length,
      attendance: attendance.length,
      accounts: 0,
      skippedScores,
      unmappedSubjects: Array.from(unmappedSubjSet),
      termsDetected: Array.from(termSet),
    },
  };
}
