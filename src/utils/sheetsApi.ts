import {
  DEFAULT_CONFIG,
  DEFAULT_SUBJECTS,
  SHEET_TABS,
  buildDefaultCurriculumProfiles,
  normalizeClassType,
} from '../constants/moeys';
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
  ShiftType,
  Student,
  SubjectDef,
  TeacherProfile,
  TimetableSlot,
  TrackType,
  UserAccountRecord,
  UserRole,
} from '../types/school';
import {
  formatDobValue,
  formatTeacherGenderKm,
  normalizeTeacherGender,
  normalizeTeacherStatus,
  parseTeachingClassesString,
} from './teacherCsv';
import {
  buildSheetFormatRequests,
  buildSpreadsheetDefaultFontProperties,
  prepareSheetForFormatting,
} from './sheetFormatting';

const SHEETS_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE_BASE = 'https://www.googleapis.com/drive/v3/files';

export class SheetsAuthError extends Error {
  constructor(message = 'Your Google session has expired. Please sign in again.') {
    super(message);
    this.name = 'SheetsAuthError';
  }
}

async function apiFetch<T>(url: string, token: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  if (res.status === 401) {
    throw new SheetsAuthError();
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let msg = `Google API error (${res.status})`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error?.message) msg = parsed.error.message;
    } catch {
      if (errText) msg = errText.slice(0, 200);
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export interface DriveSpreadsheetFile {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export async function listAppSpreadsheets(token: string): Promise<DriveSpreadsheetFile[]> {
  const q = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false"
  );
  const fields = encodeURIComponent('files(id,name,modifiedTime,webViewLink)');
  const data = await apiFetch<{ files?: DriveSpreadsheetFile[] }>(
    `${DRIVE_BASE}?q=${q}&fields=${fields}&orderBy=modifiedTime desc&pageSize=30`,
    token
  );
  return data.files ?? [];
}

/** Extract Google Sheet ID from either a raw ID or full URL */
export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match?.[1]) return match[1];
  return trimmed;
}

// ---------- Serializers & Deserializers ----------

export const STUDENT_SHEET_HEADERS = [
  'StudentCode',
  'FullNameKh',
  'FullNameEn',
  'Gender',
  'DateOfBirth',
  'Grade',
  'Class',
  'GuardianName',
  'GuardianPhone',
  'Status',
] as const;

export function extractGradeFromClassCode(classCode: string): number {
  const m = String(classCode ?? '').trim().match(/^(\d+)/);
  const n = m ? Number(m[1]) : 0;
  return n >= 7 && n <= 12 ? n : 0;
}

export function normalizeStudentStatus(raw: string | undefined): Student['status'] {
  const s = String(raw ?? '').trim().toUpperCase();
  if (s === 'INACTIVE' || s === 'DISABLED' || s === 'DROPPED') return 'INACTIVE';
  if (s === 'TRANSFERRED' || s === 'TRANSFER') return 'TRANSFERRED';
  return 'ACTIVE';
}

export function studentToSheetRow(s: Student): string[] {
  const gradeVal = s.grade || extractGradeFromClassCode(s.classCode);
  return [
    s.studentId,
    s.khmerName,
    s.englishName,
    s.gender,
    s.dob,
    gradeVal ? String(gradeVal) : '',
    s.classCode,
    s.guardianName || '',
    s.guardianPhone || s.phone || '',
    (s.status || 'ACTIVE').toLowerCase(),
  ];
}

const TAB_HEADERS: Record<(typeof SHEET_TABS)[number], string[]> = {
  Classes: [
    'classCode',
    'grade',
    'section',
    'track',
    'shift',
    'status',
    'homeroomTeacherId',
    'maxStudents',
    'academicYear',
    'roomName',
    'classType',
  ],
  Students: [...STUDENT_SHEET_HEADERS],
  Subjects: ['code', 'khmerName', 'englishName', 'maxScore', 'requiresLab', 'group', 'isActive'],
  CurriculumProfiles: ['grade', 'track', 'subjectCode', 'weeklyHours', 'maxScore', 'isEnabled', 'classType'],
  Teachers: [
    'TeacherID',
    'FamilyName',
    'GivenName',
    'FullName',
    'Gender',
    'DOB',
    'Phone',
    'Specialization',
    'Subject',
    'Position',
    'Department',
    'AcademicYear',
    'TeachingClasses',
    'Status',
    'Email',
    'HomeroomClass',
    'Grade',
    'WorkingDays',
    'Shift',
    'MaxWeeklyHours',
    'ManualLock',
    'Role',
    'SubjectClassMap',
    'CivilServantId',
    'SlpRole',
    'StaffFramework',
    'Specialty1',
    'EnglishName',
    'JoinDate',
    'SalaryRank',
    'Degree',
    'Notes',
  ],
  Accounts: [
    'uid',
    'email',
    'displayName',
    'role',
    'teacherId',
    'assignedClasses',
    'assignedSubjects',
    'assignedSubject',
    'subjectClassMap',
    'status',
    'source',
    'username',
    'passwordHash',
    'mustChangePassword',
  ],
  Scores: [
    'academicYear',
    'classCode',
    'termId',
    'studentId',
    'subjectCode',
    'score',
    'updatedAt',
    'updatedBy',
  ],
  Timetable: [
    'semester',
    'id',
    'classCode',
    'subjectCode',
    'teacherId',
    'day',
    'period',
    'roomId',
    'duration',
    'isPinned',
    'isManualLock',
  ],
  Attendance: ['date', 'classCode', 'studentId', 'status', 'note', 'updatedBy'],
  Config: ['key', 'value'],
};

/** Reject non-class garbage rows such as "40", "75", "125", "150" (Max Score rows) */
export function isValidClassCode(raw: string): boolean {
  const clean = String(raw ?? '').trim().toUpperCase();
  if (!clean) return false;
  return /^(7|8|9|10|11|12)[A-Z]/.test(clean);
}

export const toRows = {
  Classes: (items: SchoolClass[]): string[][] => [
    TAB_HEADERS.Classes,
    ...items.map((c) => [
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
      normalizeClassType(c.classType),
    ]),
  ],
  Students: (items: Student[]): string[][] => [
    TAB_HEADERS.Students,
    ...items.map(studentToSheetRow),
  ],
  Subjects: (items: SubjectDef[]): string[][] => [
    TAB_HEADERS.Subjects,
    ...items.map((s) => [
      s.code,
      s.khmerName,
      s.englishName,
      String(s.maxScore),
      String(s.requiresLab),
      s.group,
      String(s.isActive),
    ]),
  ],
  CurriculumProfiles: (items: CurriculumProfile[]): string[][] => [
    TAB_HEADERS.CurriculumProfiles,
    ...items.map((p) => [
      String(p.grade),
      p.track,
      p.subjectCode,
      String(p.weeklyHours),
      String(p.maxScore),
      String(p.isEnabled),
      normalizeClassType(p.classType),
    ]),
  ],
  Teachers: (items: TeacherProfile[]): string[][] => [
    TAB_HEADERS.Teachers,
    ...items.map((t) => [
      t.teacherId,
      t.familyName || t.fullName.split(/\s+/)[0] || '',
      t.givenName || t.fullName.split(/\s+/).slice(1).join(' ') || '',
      t.fullName || t.khmerName,
      formatTeacherGenderKm(t.gender),
      t.dob,
      t.phone,
      t.specialization || t.subject,
      t.subject,
      t.position || 'បង្រៀន',
      t.department || 'បង្រៀន',
      t.academicYear || DEFAULT_CONFIG.activeAcademicYear,
      t.teachingClasses.join(';'),
      t.status || 'active',
      t.email,
      t.homeroomClass,
      String(t.grade),
      t.workingDays.join(','),
      t.shift,
      String(t.maxWeeklyHours),
      String(t.manualLock),
      t.role,
      JSON.stringify(t.subjectClassMap ?? {}),
      t.civilServantId ?? '',
      t.slpRole ?? '',
      t.staffFramework ?? '',
      t.specialty1 ?? '',
      t.englishName ?? '',
      t.joinDate ?? '',
      t.salaryRank ?? '',
      t.degree ?? '',
      t.notes ?? '',
    ]),
  ],
  Accounts: (items: UserAccountRecord[]): string[][] => [
    TAB_HEADERS.Accounts,
    ...items.map((a) => [
      a.uid,
      a.email,
      a.displayName,
      a.role,
      a.teacherId,
      a.assignedClasses.join(','),
      a.assignedSubjects.join(','),
      a.assignedSubject,
      JSON.stringify(a.subjectClassMap ?? {}),
      a.status,
      a.source,
      a.username ?? '',
      a.passwordHash ?? '',
      String(Boolean(a.mustChangePassword)),
    ]),
  ],
  Scores: (items: ScoreRecord[]): string[][] => [
    TAB_HEADERS.Scores,
    ...items.map((sc) => [
      sc.academicYear,
      sc.classCode,
      sc.termId,
      sc.studentId,
      sc.subjectCode,
      String(sc.score),
      sc.updatedAt,
      sc.updatedBy,
    ]),
  ],
  Timetable: (items: TimetableSlot[]): string[][] => [
    TAB_HEADERS.Timetable,
    ...items.map((sl) => [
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
  ],
  Attendance: (items: AttendanceRecord[]): string[][] => [
    TAB_HEADERS.Attendance,
    ...items.map((a) => [a.date, a.classCode, a.studentId, a.status, a.note, a.updatedBy]),
  ],
  Config: (cfg: SchoolConfig): string[][] => [
    TAB_HEADERS.Config,
    ['activeAcademicYear', cfg.activeAcademicYear],
    ['academicYears', cfg.academicYears.join(',')],
    ['activeSemester', String(cfg.activeSemester)],
    ['lockedTerms', cfg.lockedTerms.join(',')],
    ['morningPeriods', String(cfg.morningPeriods)],
    ['labRooms', cfg.labRooms.join(',')],
    ['allowSplit2h', String(cfg.allowSplit2h)],
    ['restrictIctToHighSchool', String(cfg.restrictIctToHighSchool)],
    ['allowIctTheoryInHomeroom', String(cfg.allowIctTheoryInHomeroom)],
    ['schoolNameKm', cfg.schoolNameKm],
    ['schoolNameEn', cfg.schoolNameEn],
    ['appsScriptUrl', cfg.appsScriptUrl ?? ''],
  ],
};

function parseBool(v: string | undefined, fallback = false): boolean {
  if (!v) return fallback;
  return v.toLowerCase() === 'true' || v === '1' || v.toLowerCase() === 'yes';
}

function parseList(v: string | undefined): string[] {
  if (!v) return [];
  return v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseJsonMap(v: string | undefined): Record<string, string[]> {
  if (!v) return {};
  try {
    const parsed = JSON.parse(v);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, string[]>;
    }
  } catch {
    // ignore malformed JSON
  }
  return {};
}

function dataRows(values: string[][] | undefined): string[][] {
  if (!values || values.length <= 1) return [];
  return values.slice(1).filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''));
}

export async function createSchoolDatabaseSpreadsheet(
  token: string,
  title: string,
  initial: {
    classes: SchoolClass[];
    students: Student[];
    subjects?: SubjectDef[];
    curriculum?: CurriculumProfile[];
    teachers: TeacherProfile[];
    accounts: UserAccountRecord[];
    scores: ScoreRecord[];
    timetable: TimetableSlot[];
    attendance?: AttendanceRecord[];
    config?: SchoolConfig;
  }
): Promise<SchoolDatabase> {
  const created = await apiFetch<{
    spreadsheetId: string;
    properties: { title: string };
  }>(SHEETS_BASE, token, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: SHEET_TABS.map((name, idx) => ({
        properties: {
          title: name,
          index: idx,
          gridProperties: { frozenRowCount: 1 },
        },
      })),
    }),
  });

  const subjects = initial.subjects ?? DEFAULT_SUBJECTS;
  const curriculum = initial.curriculum ?? buildDefaultCurriculumProfiles();
  const attendance = initial.attendance ?? [];
  const config = initial.config ?? DEFAULT_CONFIG;

  const data = [
    { range: 'Classes!A1', values: toRows.Classes(initial.classes) },
    { range: 'Students!A1', values: toRows.Students(initial.students) },
    { range: 'Subjects!A1', values: toRows.Subjects(subjects) },
    { range: 'CurriculumProfiles!A1', values: toRows.CurriculumProfiles(curriculum) },
    { range: 'Teachers!A1', values: toRows.Teachers(initial.teachers) },
    { range: 'Accounts!A1', values: toRows.Accounts(initial.accounts) },
    { range: 'Scores!A1', values: toRows.Scores(initial.scores) },
    { range: 'Timetable!A1', values: toRows.Timetable(initial.timetable) },
    { range: 'Attendance!A1', values: toRows.Attendance(attendance) },
    { range: 'Config!A1', values: toRows.Config(config) },
  ];

  await apiFetch(`${SHEETS_BASE}/${created.spreadsheetId}/values:batchUpdate`, token, {
    method: 'POST',
    body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data }),
  });

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetTitle: created.properties.title,
    classes: initial.classes,
    students: initial.students,
    subjects,
    curriculum,
    teachers: initial.teachers,
    accounts: initial.accounts,
    scores: initial.scores,
    timetable: initial.timetable,
    attendance,
    config,
    lastSyncedAt: new Date().toISOString(),
  };
}

export async function ensureDatabaseTabsExist(
  token: string,
  spreadsheetId: string
): Promise<{ title: string; existingTabs: string[] }> {
  const meta = await apiFetch<{
    properties: { title: string };
    sheets: Array<{ properties: { title: string } }>;
  }>(
    `${SHEETS_BASE}/${spreadsheetId}?fields=properties.title,sheets.properties.title`,
    token
  );
  const existing = meta.sheets.map((s) => s.properties.title);
  const missing = SHEET_TABS.filter((t) => !existing.includes(t));

  if (missing.length > 0) {
    await apiFetch(`${SHEETS_BASE}/${spreadsheetId}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        requests: missing.map((title) => ({
          addSheet: {
            properties: {
              title,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        })),
      }),
    });

    // Write headers for newly created empty tabs
    await apiFetch(`${SHEETS_BASE}/${spreadsheetId}/values:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: missing.map((t) => ({
          range: `${t}!A1`,
          values: [TAB_HEADERS[t]],
        })),
      }),
    });
  }

  return { title: meta.properties.title, existingTabs: [...existing, ...missing] };
}

export async function loadSchoolDatabase(
  token: string,
  spreadsheetId: string
): Promise<SchoolDatabase> {
  const { title } = await ensureDatabaseTabsExist(token, spreadsheetId);

  const rangesQuery = SHEET_TABS.map((t) => `ranges=${encodeURIComponent(`${t}!A1:AZ20000`)}`).join('&');
  const batch = await apiFetch<{
    valueRanges: Array<{ range: string; values?: string[][] }>;
  }>(`${SHEETS_BASE}/${spreadsheetId}/values:batchGet?${rangesQuery}`, token);

  const byTab: Record<string, string[][]> = {};
  SHEET_TABS.forEach((tab, idx) => {
    byTab[tab] = batch.valueRanges[idx]?.values ?? [];
  });

  return parseSchoolDatabaseTabs(spreadsheetId, title, byTab);
}

export function parseSchoolDatabaseTabs(
  spreadsheetId: string,
  title: string,
  byTab: Record<string, string[][]>
): SchoolDatabase {
  const classes: SchoolClass[] = dataRows(byTab.Classes)
    .map((r) => ({
      classCode: (r[0] ?? '').trim().toUpperCase(),
      grade: Number(r[1]) || 7,
      section: (r[2] ?? '').trim(),
      track: ((r[3] ?? 'general').toLowerCase() as TrackType) || 'general',
      shift: ((r[4] ?? 'AM').toUpperCase() as ShiftType) || 'AM',
      status: ((r[5] ?? 'ACTIVE').toUpperCase() === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE') as SchoolClass['status'],
      homeroomTeacherId: (r[6] ?? '').trim(),
      maxStudents: Number(r[7]) || 45,
      academicYear: (r[8] ?? DEFAULT_CONFIG.activeAcademicYear).trim(),
      roomName: (r[9] ?? '').trim(),
      classType:
        normalizeClassType(r[10]) ||
        ((Number(r[1]) || 7) >= 10
          ? normalizeClassType(r[0]) || normalizeClassType(r[2])
          : ''),
    }))
    .filter((c) => isValidClassCode(c.classCode));

  const studentHeader = (byTab.Students?.[0] ?? []).map((h) =>
    String(h ?? '').replace(/^\uFEFF/, '').trim().toLowerCase().replace(/\s+/g, '')
  );
  const sCol = (r: string[], names: string[], fallbackIdx: number): string => {
    for (const n of names) {
      const idx = studentHeader.indexOf(n);
      if (idx >= 0) return String(r[idx] ?? '').trim();
    }
    return String(r[fallbackIdx] ?? '').trim();
  };
  const isNewStudentSchema =
    studentHeader.includes('studentcode') ||
    studentHeader.includes('fullnamekh') ||
    studentHeader.includes('guardianname') ||
    studentHeader.includes('guardianphone');

  const students: Student[] = dataRows(byTab.Students)
    .map((r) => {
      const studentId = isNewStudentSchema
        ? sCol(r, ['studentcode', 'studentid', 'id'], 0).toUpperCase()
        : (r[0] ?? '').trim().toUpperCase();
      const khmerName = isNewStudentSchema
        ? sCol(r, ['fullnamekh', 'khmername', 'fullname', 'studentname', 'name'], 1)
        : (r[1] ?? '').trim();
      const englishName = isNewStudentSchema
        ? sCol(r, ['fullnameen', 'englishname', 'latinname'], 2)
        : (r[2] ?? '').trim();
      const genderRaw = isNewStudentSchema ? sCol(r, ['gender', 'sex'], 3) : (r[3] ?? '').trim();
      const gender: GenderType =
        genderRaw.toUpperCase() === 'F' || genderRaw === 'ស្រី' || genderRaw.toLowerCase() === 'female'
          ? 'F'
          : 'M';
      const dob = isNewStudentSchema
        ? sCol(r, ['dateofbirth', 'dob', 'birthday'], 4)
        : (r[4] ?? '').trim();
      const classCode = (
        isNewStudentSchema
          ? sCol(r, ['class', 'classcode', 'classname'], 6)
          : (r[5] ?? '').trim()
      ).toUpperCase();
      const rawGrade = isNewStudentSchema ? Number(sCol(r, ['grade'], 5)) : 0;
      const grade = rawGrade >= 7 && rawGrade <= 12 ? rawGrade : extractGradeFromClassCode(classCode);
      const guardianName = isNewStudentSchema ? sCol(r, ['guardianname', 'parentname'], 7) : '';
      const guardianPhone = isNewStudentSchema
        ? sCol(r, ['guardianphone', 'parentphone', 'phone', 'tel'], 8)
        : (r[7] ?? '').trim();
      const status = normalizeStudentStatus(
        isNewStudentSchema ? sCol(r, ['status'], 9) : r[6]
      );
      return {
        studentId,
        khmerName,
        englishName,
        gender,
        dob,
        grade,
        classCode,
        guardianName,
        guardianPhone,
        status,
        phone: guardianPhone,
      };
    })
    .filter((st) => Boolean(st.studentId) && (Boolean(st.khmerName) || Boolean(st.englishName)));

  const loadedSubjects: SubjectDef[] = dataRows(byTab.Subjects).map((r) => ({
    code: (r[0] ?? '').trim().toLowerCase(),
    khmerName: (r[1] ?? '').trim(),
    englishName: (r[2] ?? '').trim(),
    maxScore: Number(r[3]) || 50,
    requiresLab: parseBool(r[4], false),
    group: ((r[5] ?? 'core').toLowerCase() as SubjectDef['group']) || 'core',
    isActive: parseBool(r[6], true),
  }));

  const loadedCurriculum: CurriculumProfile[] = dataRows(byTab.CurriculumProfiles).map((r) => ({
    grade: Number(r[0]) || 7,
    track: ((r[1] ?? 'general').toLowerCase() as TrackType) || 'general',
    subjectCode: (r[2] ?? '').trim().toLowerCase(),
    weeklyHours: Number(r[3]) || 0,
    maxScore: Number(r[4]) || 50,
    isEnabled: parseBool(r[5], true),
    classType: normalizeClassType(r[6]),
  }));

  const teacherHeader = (byTab.Teachers?.[0] ?? []).map((h) => h.trim().toLowerCase());
  const isOfficialTeacherTab =
    teacherHeader.includes('familyname') ||
    teacherHeader.includes('specialization') ||
    teacherHeader.includes('position');

  const teachers: TeacherProfile[] = dataRows(byTab.Teachers).map((r) => {
    if (isOfficialTeacherTab) {
      const teachingClasses = parseTeachingClassesString(r[12] ?? '');
      const familyName = (r[1] ?? '').trim();
      const givenName = (r[2] ?? '').trim();
      const fullName = (r[3] ?? '').trim() || `${familyName} ${givenName}`.trim();
      const primaryGrade =
        Number(r[16]) ||
        (teachingClasses.length > 0 ? Number(teachingClasses[0].match(/^(\d+)/)?.[1]) || 10 : 10);
      return {
        teacherId: (r[0] ?? '').trim(),
        familyName,
        givenName,
        fullName,
        khmerName: fullName,
        englishName: (r[27] ?? '').trim(),
        gender: normalizeTeacherGender(r[4] ?? ''),
        dob: formatDobValue(r[5] ?? ''),
        phone: (r[6] ?? '').trim(),
        specialization: (r[7] ?? '').trim(),
        subject: (r[8] ?? '').trim(),
        position: (r[9] ?? '').trim() || 'បង្រៀន',
        department: (r[10] ?? '').trim() || 'បង្រៀន',
        academicYear: (r[11] ?? '').trim() || DEFAULT_CONFIG.activeAcademicYear,
        teachingClasses,
        status: normalizeTeacherStatus(r[13] ?? 'active'),
        email: (r[14] ?? '').trim(),
        homeroomClass: (r[15] ?? '').trim().toUpperCase(),
        grade: primaryGrade,
        workingDays: (parseList(r[17]) as DayOfWeek[]).filter(Boolean).length
          ? ((parseList(r[17]) as DayOfWeek[]).filter(Boolean))
          : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        shift: ((r[18] ?? 'BOTH').toUpperCase() as ShiftType) || 'BOTH',
        maxWeeklyHours: Number(r[19]) || 18,
        manualLock: parseBool(r[20], false),
        role: ((r[21] ?? 'TEACHER').toUpperCase() as UserRole) || 'TEACHER',
        subjectClassMap: parseJsonMap(r[22]),
        civilServantId: (r[23] ?? '').trim(),
        slpRole: (r[24] ?? '').trim(),
        staffFramework: (r[25] ?? '').trim(),
        specialty1: (r[26] ?? '').trim(),
        joinDate: formatDobValue(r[28] ?? ''),
        salaryRank: (r[29] ?? '').trim(),
        degree: (r[30] ?? '').trim(),
        notes: (r[31] ?? '').trim(),
      };
    }

    // Legacy 15-column fallback reader
    const khmerName = (r[1] ?? '').trim();
    const parts = khmerName.split(/\s+/);
    const teachingClasses = parseTeachingClassesString(r[6] ?? '');
    return {
      teacherId: (r[0] ?? '').trim(),
      familyName: parts[0] ?? '',
      givenName: parts.slice(1).join(' '),
      fullName: khmerName,
      khmerName,
      englishName: (r[2] ?? '').trim(),
      gender: normalizeTeacherGender(r[3] ?? ''),
      dob: '',
      phone: (r[13] ?? '').trim(),
      specialization: (r[5] ?? '').trim(),
      subject: (r[5] ?? '').trim(),
      position: 'បង្រៀន',
      department: 'បង្រៀន',
      academicYear: DEFAULT_CONFIG.activeAcademicYear,
      teachingClasses,
      status: 'active',
      email: (r[4] ?? '').trim(),
      homeroomClass: (r[7] ?? '').trim().toUpperCase(),
      grade: Number(r[8]) || 10,
      workingDays: (parseList(r[9]) as DayOfWeek[]).filter(Boolean).length
        ? (parseList(r[9]) as DayOfWeek[]).filter(Boolean)
        : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      shift: ((r[10] ?? 'BOTH').toUpperCase() as ShiftType) || 'BOTH',
      maxWeeklyHours: Number(r[11]) || 18,
      manualLock: parseBool(r[12], false),
      role: ((r[14] ?? 'TEACHER').toUpperCase() as UserRole) || 'TEACHER',
    };
  });

  const accounts: UserAccountRecord[] = dataRows(byTab.Accounts).map((r) => ({
    uid: (r[0] ?? '').trim(),
    email: (r[1] ?? '').trim(),
    displayName: (r[2] ?? '').trim(),
    role: ((r[3] ?? 'TEACHER').toUpperCase() as UserRole) || 'TEACHER',
    teacherId: (r[4] ?? '').trim(),
    assignedClasses: parseList(r[5]).map((c) => c.toUpperCase()),
    assignedSubjects: parseList(r[6]).map((s) => s.toLowerCase()),
    assignedSubject: (r[7] ?? '').trim().toLowerCase(),
    subjectClassMap: parseJsonMap(r[8]),
    status: ((r[9] ?? 'ACTIVE').toUpperCase() as UserAccountRecord['status']) || 'ACTIVE',
    source: (r[10] ?? 'ACTIVE').toUpperCase() === 'PRE_AUTH' ? 'PRE_AUTH' : 'ACTIVE',
    username: (r[11] ?? '').trim(),
    passwordHash: (r[12] ?? '').trim(),
    mustChangePassword: parseBool(r[13], false),
  }));

  const scores: ScoreRecord[] = dataRows(byTab.Scores)
    .map((r) => ({
      academicYear: (r[0] ?? DEFAULT_CONFIG.activeAcademicYear).trim(),
      classCode: (r[1] ?? '').trim().toUpperCase(),
      termId: (r[2] ?? 'nov').trim().toLowerCase(),
      studentId: (r[3] ?? '').trim(),
      subjectCode: (r[4] ?? '').trim().toLowerCase(),
      score: Number(r[5]) || 0,
      updatedAt: (r[6] ?? '').trim(),
      updatedBy: (r[7] ?? '').trim(),
    }))
    .filter(
      (sc) =>
        isValidClassCode(sc.classCode) &&
        Boolean(sc.studentId) &&
        !sc.academicYear.toLowerCase().includes('max score')
    );

  const timetable: TimetableSlot[] = dataRows(byTab.Timetable)
    .map((r) => ({
      semester: (Number(r[0]) === 2 ? 2 : 1) as 1 | 2,
      id: (r[1] ?? '').trim(),
      classCode: (r[2] ?? '').trim().toUpperCase(),
      subjectCode: (r[3] ?? '').trim().toLowerCase(),
      teacherId: (r[4] ?? '').trim(),
      day: ((r[5] ?? 'Mon').trim() as DayOfWeek) || 'Mon',
      period: ((r[6] ?? 'M1').trim().toUpperCase() as PeriodCode) || 'M1',
      roomId: (r[7] ?? '').trim(),
      duration: (Number(r[8]) === 2 ? 2 : 1) as 1 | 2,
      isPinned: parseBool(r[9], false),
      isManualLock: parseBool(r[10], false),
    }))
    .filter((sl) => Boolean(sl.id) && isValidClassCode(sl.classCode) && Boolean(sl.subjectCode));

  const attendance: AttendanceRecord[] = dataRows(byTab.Attendance).map((r) => ({
    date: (r[0] ?? '').trim(),
    classCode: (r[1] ?? '').trim().toUpperCase(),
    studentId: (r[2] ?? '').trim(),
    status: ((r[3] ?? 'PRESENT').toUpperCase() as AttendanceStatus) || 'PRESENT',
    note: (r[4] ?? '').trim(),
    updatedBy: (r[5] ?? '').trim(),
  }));

  const cfgMap: Record<string, string> = {};
  dataRows(byTab.Config).forEach((r) => {
    if (r[0]) cfgMap[r[0].trim()] = (r[1] ?? '').trim();
  });

  const config: SchoolConfig = {
    activeAcademicYear: cfgMap.activeAcademicYear || DEFAULT_CONFIG.activeAcademicYear,
    academicYears: cfgMap.academicYears
      ? parseList(cfgMap.academicYears)
      : DEFAULT_CONFIG.academicYears,
    activeSemester: Number(cfgMap.activeSemester) === 2 ? 2 : 1,
    lockedTerms: cfgMap.lockedTerms ? parseList(cfgMap.lockedTerms) : [],
    morningPeriods: Number(cfgMap.morningPeriods) === 5 ? 5 : 4,
    labRooms: cfgMap.labRooms ? parseList(cfgMap.labRooms) : DEFAULT_CONFIG.labRooms,
    allowSplit2h: cfgMap.allowSplit2h ? parseBool(cfgMap.allowSplit2h, true) : DEFAULT_CONFIG.allowSplit2h,
    restrictIctToHighSchool: cfgMap.restrictIctToHighSchool
      ? parseBool(cfgMap.restrictIctToHighSchool, true)
      : DEFAULT_CONFIG.restrictIctToHighSchool,
    allowIctTheoryInHomeroom: cfgMap.allowIctTheoryInHomeroom
      ? parseBool(cfgMap.allowIctTheoryInHomeroom, false)
      : DEFAULT_CONFIG.allowIctTheoryInHomeroom,
    schoolNameKm: cfgMap.schoolNameKm || DEFAULT_CONFIG.schoolNameKm,
    schoolNameEn: cfgMap.schoolNameEn || DEFAULT_CONFIG.schoolNameEn,
    appsScriptUrl: cfgMap.appsScriptUrl || '',
  };

  // Reconcile any valid classes present in Students or Scores that are missing from the Classes tab
  // (protects against truncated/partially-cleared Classes tabs in Google Sheets without overriding existing rows).
  const existingClassCodes = new Set(classes.map((c) => c.classCode.toUpperCase()));
  const inferTrackForMissing = (classCode: string, grade: number): TrackType => {
    if (grade <= 10) return 'general';
    const hasPhysicsScore = scores.some(
      (sc) => sc.classCode === classCode && sc.subjectCode === 'physics'
    );
    if (hasPhysicsScore) return 'science';
    const cleanSec = classCode.slice(String(grade).length).toUpperCase();
    if (grade === 12) return cleanSec.startsWith('A') ? 'science' : 'social';
    // Grade 11 default: A-E science, F+ social (matches official SATKHS roster)
    return /^[A-E]\b/.test(cleanSec) ? 'science' : 'social';
  };

  const discoveredCodes = new Set<string>();
  for (const st of students) {
    if (isValidClassCode(st.classCode)) discoveredCodes.add(st.classCode.toUpperCase());
  }
  for (const sc of scores) {
    if (isValidClassCode(sc.classCode)) discoveredCodes.add(sc.classCode.toUpperCase());
  }

  for (const code of discoveredCodes) {
    if (existingClassCodes.has(code)) continue;
    const match = code.match(/^(7|8|9|10|11|12)(.*)$/);
    if (!match) continue;
    const grade = Number(match[1]);
    const section = (match[2] ?? '').trim();
    classes.push({
      classCode: code,
      grade,
      section,
      track: inferTrackForMissing(code, grade),
      shift: 'BOTH',
      status: 'ACTIVE',
      homeroomTeacherId: '',
      maxStudents: 45,
      academicYear: config.activeAcademicYear,
      roomName: code,
      classType: grade >= 10 ? normalizeClassType(code) || normalizeClassType(section) : '',
    });
    existingClassCodes.add(code);
  }

  // Normalize missing section & invalid academicYear values on existing rows, then sort Grades 7-12
  for (const c of classes) {
    if (!c.section) {
      c.section = c.classCode.slice(String(c.grade).length);
    }
    if (!/^\d{4}-\d{4}$/.test(c.academicYear)) {
      c.academicYear = config.activeAcademicYear;
    }
  }
  classes.sort(
    (a, b) =>
      a.grade - b.grade || a.classCode.localeCompare(b.classCode, undefined, { numeric: true })
  );

  return {
    spreadsheetId,
    spreadsheetTitle: title,
    classes,
    students,
    subjects: loadedSubjects.length > 0 ? loadedSubjects : DEFAULT_SUBJECTS,
    curriculum: loadedCurriculum.length > 0 ? loadedCurriculum : buildDefaultCurriculumProfiles(),
    teachers,
    accounts,
    scores,
    timetable,
    attendance,
    config,
    lastSyncedAt: new Date().toISOString(),
  };
}

/** Save one or more tabs cleanly by clearing old range and writing updated values */
export async function saveDatabaseTabs(
  token: string,
  spreadsheetId: string,
  updates: Partial<{
    Classes: SchoolClass[];
    Students: Student[];
    Subjects: SubjectDef[];
    CurriculumProfiles: CurriculumProfile[];
    Teachers: TeacherProfile[];
    Accounts: UserAccountRecord[];
    Scores: ScoreRecord[];
    Timetable: TimetableSlot[];
    Attendance: AttendanceRecord[];
    Config: SchoolConfig;
  }>
): Promise<void> {
  const tabKeys = Object.keys(updates) as Array<keyof typeof updates>;
  if (tabKeys.length === 0) return;

  await apiFetch(`${SHEETS_BASE}/${spreadsheetId}/values:batchClear`, token, {
    method: 'POST',
    body: JSON.stringify({
      ranges: tabKeys.map((t) => `${t}!A1:AZ25000`),
    }),
  });

  const data: Array<{ range: string; values: string[][] }> = [];
  if (updates.Classes) data.push({ range: 'Classes!A1', values: toRows.Classes(updates.Classes) });
  if (updates.Students) data.push({ range: 'Students!A1', values: toRows.Students(updates.Students) });
  if (updates.Subjects) data.push({ range: 'Subjects!A1', values: toRows.Subjects(updates.Subjects) });
  if (updates.CurriculumProfiles)
    data.push({
      range: 'CurriculumProfiles!A1',
      values: toRows.CurriculumProfiles(updates.CurriculumProfiles),
    });
  if (updates.Teachers) data.push({ range: 'Teachers!A1', values: toRows.Teachers(updates.Teachers) });
  if (updates.Accounts) data.push({ range: 'Accounts!A1', values: toRows.Accounts(updates.Accounts) });
  if (updates.Scores) data.push({ range: 'Scores!A1', values: toRows.Scores(updates.Scores) });
  if (updates.Timetable) data.push({ range: 'Timetable!A1', values: toRows.Timetable(updates.Timetable) });
  if (updates.Attendance) data.push({ range: 'Attendance!A1', values: toRows.Attendance(updates.Attendance) });
  if (updates.Config) data.push({ range: 'Config!A1', values: toRows.Config(updates.Config) });

  await apiFetch(`${SHEETS_BASE}/${spreadsheetId}/values:batchUpdate`, token, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data,
    }),
  });
}

/** Export any filtered report to a brand-new, professionally formatted Google Spreadsheet */
export async function exportReportToNewGoogleSheet(
  token: string,
  title: string,
  sheetTabs: Array<{ name: string; rows: (string | number)[][] }>
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const prepared = sheetTabs.map((t) => ({
    tabTitle: t.name.slice(0, 95),
    layout: prepareSheetForFormatting(t.rows),
  }));

  const created = await apiFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    sheets?: Array<{ properties: { sheetId: number; title: string } }>;
  }>(SHEETS_BASE, token, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title,
        ...buildSpreadsheetDefaultFontProperties(),
      },
      sheets: prepared.map((p, idx) => ({
        properties: { title: p.tabTitle, index: idx },
      })),
    }),
  });

  // 1. Write cell values (preserving numeric values so number formats work natively)
  await apiFetch(`${SHEETS_BASE}/${created.spreadsheetId}/values:batchUpdate`, token, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: prepared.map((p) => {
        const safeTab = p.tabTitle.replace(/'/g, "''");
        return {
          range: `'${safeTab}'!A1`,
          values: p.layout.rows.map((row) =>
            row.map((v) => (typeof v === 'number' ? v : String(v ?? '')))
          ),
        };
      }),
    }),
  });

  // 2. Apply cell styling, borders, Khmer OS Battambang size 10, widths, and colors
  const createdSheets = created.sheets ?? [];
  const allRequests: Record<string, unknown>[] = [];
  prepared.forEach((p, idx) => {
    const sheetMeta =
      createdSheets[idx] ?? createdSheets.find((s) => s.properties.title === p.tabTitle);
    const sheetId = sheetMeta?.properties.sheetId;
    if (sheetId === undefined) return;
    allRequests.push(...buildSheetFormatRequests(sheetId, p.layout));
  });

  // Execute batchUpdate in safe chunks so multi-class exports (20+ tabs) stay fast and reliable
  const CHUNK_SIZE = 200;
  for (let i = 0; i < allRequests.length; i += CHUNK_SIZE) {
    const chunk = allRequests.slice(i, i + CHUNK_SIZE);
    await apiFetch(`${SHEETS_BASE}/${created.spreadsheetId}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({ requests: chunk }),
    });
  }

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl ?? `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
  };
}

/** List tab titles and row counts from any accessible Google Spreadsheet */
export async function listExternalSpreadsheetTabs(
  token: string,
  spreadsheetId: string
): Promise<{ title: string; tabNames: string[] }> {
  const meta = await apiFetch<{
    properties: { title: string };
    sheets: Array<{ properties: { title: string } }>;
  }>(`${SHEETS_BASE}/${spreadsheetId}?fields=properties.title,sheets.properties.title`, token);
  return {
    title: meta.properties.title,
    tabNames: meta.sheets.map((s) => s.properties.title),
  };
}

/** Read raw string[][] rows for selected tabs from any accessible Google Spreadsheet */
export async function readExternalSpreadsheetTabs(
  token: string,
  spreadsheetId: string,
  tabNames: string[]
): Promise<Array<{ name: string; rows: string[][] }>> {
  if (tabNames.length === 0) return [];
  const rangesQuery = tabNames
    .map((t) => `ranges=${encodeURIComponent(`'${t.replace(/'/g, "''")}'!A1:AZ25000`)}`)
    .join('&');
  const batch = await apiFetch<{
    valueRanges: Array<{ range: string; values?: string[][] }>;
  }>(`${SHEETS_BASE}/${spreadsheetId}/values:batchGet?${rangesQuery}`, token);
  return tabNames.map((name, idx) => ({
    name,
    rows: (batch.valueRanges[idx]?.values ?? []).map((r) => r.map((c) => String(c ?? '').trim())),
  }));
}
