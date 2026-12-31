import {
  DEFAULT_CONFIG,
  DEFAULT_SUBJECTS,
  buildDefaultCurriculumProfiles,
} from '../constants/moeys';
import { getOfficialTeachersRoster } from '../data/officialTeachers';
import type {
  SchoolClass,
  SchoolDatabase,
  Student,
  TeacherProfile,
  UserAccountRecord,
  UserRole,
} from '../types/school';
import {
  DEFAULT_TEACHER_PASSWORD_HASH,
  hashPassword,
  normalizePhoneUsername,
  phoneMatchKey,
} from './passwordHash';
import { ensureAllTeachersHaveLogins } from './teacherSync';

const AUTH_INDEX_KEY = 'satkhs_teacher_auth_index_v1';
const STUDENT_AUTH_INDEX_KEY = 'satkhs_student_auth_index_v1';

export interface TeacherAuthEntry {
  uid: string;
  teacherId: string;
  username: string;
  phone: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: 'ACTIVE' | 'INVITED' | 'DISABLED';
  passwordHash: string;
  mustChangePassword: boolean;
  assignedClasses: string[];
  assignedSubjects: string[];
  assignedSubject: string;
}

interface StoredTeacherAuthIndex {
  spreadsheetId: string;
  spreadsheetTitle: string;
  syncedAt: string;
  entries: TeacherAuthEntry[];
}

export interface StudentAuthEntry {
  uid: string;
  studentId: string;
  khmerName: string;
  englishName: string;
  classCode: string;
  phone: string;
  passwordHash: string;
  mustChangePassword: boolean;
  status: 'ACTIVE' | 'INACTIVE';
}

interface StoredStudentAuthIndex {
  spreadsheetId: string;
  spreadsheetTitle: string;
  syncedAt: string;
  entries: StudentAuthEntry[];
}

export interface TeacherLocalSession {
  uid: string;
  teacherId: string;
  username: string;
  phone: string;
  email: string;
  displayName: string;
  role: UserRole;
  mustChangePassword: boolean;
  source: 'sheets-cache' | 'official-roster';
  spreadsheetTitle: string;
}

export interface StudentLocalSession {
  uid: string;
  studentId: string;
  khmerName: string;
  englishName: string;
  classCode: string;
  phone: string;
  mustChangePassword: boolean;
  spreadsheetTitle: string;
}

export type TeacherLoginResult =
  | { ok: true; session: TeacherLocalSession; teacher: TeacherProfile | null }
  | { ok: false; error: string };

export type StudentLoginResult =
  | { ok: true; session: StudentLocalSession }
  | { ok: false; error: string };

/** Build official 39-section class list without fake students or scores */
function buildOfficialClassShell(): SchoolClass[] {
  const year = DEFAULT_CONFIG.activeAcademicYear;
  const defs: Array<{
    grade: number;
    sections: string[];
    shift: 'AM' | 'PM' | 'BOTH';
    trackFor: (sec: string) => 'general' | 'science' | 'social';
  }> = [
    { grade: 7, sections: ['A', 'B', 'C', 'D', 'E', 'F'], shift: 'BOTH', trackFor: () => 'general' },
    { grade: 8, sections: ['A', 'B', 'C', 'D', 'E', 'F'], shift: 'BOTH', trackFor: () => 'general' },
    { grade: 9, sections: ['A', 'B', 'C', 'D', 'E', 'F'], shift: 'BOTH', trackFor: () => 'general' },
    { grade: 10, sections: ['A', 'B', 'C', 'D', 'E', 'F', 'G(CL1)'], shift: 'BOTH', trackFor: () => 'general' },
    {
      grade: 11,
      sections: ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
      shift: 'BOTH',
      trackFor: (s) => (['A', 'B', 'C', 'D'].includes(s) ? 'science' : 'social'),
    },
    {
      grade: 12,
      sections: ['A', 'B', 'C', 'D', 'E', 'F(CL2)', 'G'],
      shift: 'BOTH',
      trackFor: (s) => (['A', 'B', 'C', 'D'].includes(s) ? 'science' : 'social'),
    },
  ];
  const classes: SchoolClass[] = [];
  let room = 101;
  for (const d of defs) {
    for (const sec of d.sections) {
      classes.push({
        classCode: `${d.grade}${sec}`,
        grade: d.grade,
        section: sec,
        track: d.trackFor(sec),
        shift: d.shift,
        status: 'ACTIVE',
        homeroomTeacherId: '',
        maxStudents: 45,
        academicYear: year,
        roomName: `RM-${room++}`,
      });
    }
  }
  return classes;
}

function readStoredAuthIndex(): StoredTeacherAuthIndex | null {
  try {
    const raw = localStorage.getItem(AUTH_INDEX_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredTeacherAuthIndex;
    if (!parsed || !Array.isArray(parsed.entries)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function readStoredStudentAuthIndex(): StoredStudentAuthIndex | null {
  try {
    const raw = localStorage.getItem(STUDENT_AUTH_INDEX_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredStudentAuthIndex;
    if (!parsed || !Array.isArray(parsed.entries)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Save non-secret, salted-hash-only teacher & student login indices from a live Google Sheets DB */
export function syncTeacherAuthIndex(
  db: Pick<
    SchoolDatabase,
    'spreadsheetId' | 'spreadsheetTitle' | 'teachers' | 'accounts' | 'subjects' | 'students'
  >
): void {
  try {
    const teacherById = new Map<string, TeacherProfile>();
    for (const t of db.teachers) teacherById.set(t.teacherId, t);

    const syncedAccounts = ensureAllTeachersHaveLogins(db.teachers, db.accounts, db.subjects).accounts;

    const existing = readStoredAuthIndex();
    const existingByTid = new Map<string, TeacherAuthEntry>();
    if (existing && !db.spreadsheetId) {
      for (const e of existing.entries) {
        if (e.teacherId) existingByTid.set(e.teacherId, e);
      }
    }

    const entries: TeacherAuthEntry[] = syncedAccounts
      .filter((a) => a.role !== 'STUDENT')
      .map((a) => {
        const linked = a.teacherId ? teacherById.get(a.teacherId) : undefined;
        const prev = a.teacherId ? existingByTid.get(a.teacherId) : undefined;
        const username = a.username || normalizePhoneUsername(linked?.phone ?? '', a.teacherId || a.uid);
        return {
          uid: a.uid,
          teacherId: a.teacherId,
          username,
          phone: linked?.phone ?? username,
          email: a.email || linked?.email || '',
          displayName: a.displayName || linked?.fullName || linked?.khmerName || a.teacherId,
          role: a.role,
          status: a.status,
          passwordHash: a.passwordHash || prev?.passwordHash || DEFAULT_TEACHER_PASSWORD_HASH,
          mustChangePassword: a.passwordHash
            ? Boolean(a.mustChangePassword)
            : prev
              ? prev.mustChangePassword
              : true,
          assignedClasses: linked?.teachingClasses?.length ? linked.teachingClasses : a.assignedClasses,
          assignedSubjects: a.assignedSubjects,
          assignedSubject: a.assignedSubject,
        };
      });

    const payload: StoredTeacherAuthIndex = {
      spreadsheetId: db.spreadsheetId,
      spreadsheetTitle: db.spreadsheetTitle,
      syncedAt: new Date().toISOString(),
      entries,
    };
    localStorage.setItem(AUTH_INDEX_KEY, JSON.stringify(payload));

    // Also sync student login index directly from Google Sheets Accounts + Students tabs
    syncStudentAuthIndex(db.spreadsheetId, db.spreadsheetTitle, db.students, db.accounts);
  } catch {
    // Ignore storage quota errors in restricted browsers
  }
}

export function syncStudentAuthIndex(
  spreadsheetId: string,
  spreadsheetTitle: string,
  students: Student[],
  accounts: UserAccountRecord[] = []
): void {
  try {
    const existing = readStoredStudentAuthIndex();
    const existingMap = new Map<string, StudentAuthEntry>();
    if (existing) {
      for (const e of existing.entries) {
        existingMap.set(e.studentId.toUpperCase(), e);
      }
    }

    const accountBySid = new Map<string, UserAccountRecord>();
    for (const a of accounts) {
      if (a.role === 'STUDENT') {
        const key = (a.username || a.uid.replace(/^st-/i, '')).trim().toUpperCase();
        if (key) accountBySid.set(key, a);
      }
    }

    const seen = new Set<string>();
    const entries: StudentAuthEntry[] = [];

    for (const st of students) {
      const sid = st.studentId.trim().toUpperCase();
      if (!sid) continue;
      seen.add(sid);
      const sheetAcc = accountBySid.get(sid);
      const prev = existingMap.get(sid);
      entries.push({
        uid: sheetAcc?.uid || `st-${sid}`,
        studentId: st.studentId,
        khmerName: st.khmerName || sheetAcc?.displayName || st.studentId,
        englishName: st.englishName,
        classCode: st.classCode || sheetAcc?.assignedClasses[0] || '',
        phone: st.phone || prev?.phone || '',
        passwordHash: sheetAcc?.passwordHash || prev?.passwordHash || DEFAULT_TEACHER_PASSWORD_HASH,
        mustChangePassword: sheetAcc?.passwordHash
          ? Boolean(sheetAcc.mustChangePassword)
          : prev
            ? prev.mustChangePassword
            : true,
        status:
          sheetAcc?.status === 'DISABLED'
            ? 'INACTIVE'
            : st.status === 'ACTIVE'
              ? 'ACTIVE'
              : 'INACTIVE',
      });
    }

    // Include self-registered STUDENT accounts present in Google Sheets Accounts tab
    // even if their Student row has not been added yet
    for (const [sid, acc] of accountBySid.entries()) {
      if (seen.has(sid)) continue;
      const prev = existingMap.get(sid);
      entries.push({
        uid: acc.uid,
        studentId: acc.username || sid,
        khmerName: acc.displayName || sid,
        englishName: '',
        classCode: acc.assignedClasses[0] || '',
        phone: prev?.phone || '',
        passwordHash: acc.passwordHash || DEFAULT_TEACHER_PASSWORD_HASH,
        mustChangePassword: acc.passwordHash ? Boolean(acc.mustChangePassword) : true,
        status: acc.status === 'DISABLED' ? 'INACTIVE' : 'ACTIVE',
      });
    }

    const payload: StoredStudentAuthIndex = {
      spreadsheetId,
      spreadsheetTitle,
      syncedAt: new Date().toISOString(),
      entries,
    };
    localStorage.setItem(STUDENT_AUTH_INDEX_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

/** Update a teacher's hashed password in the local login index immediately */
export function updateCachedTeacherPassword(teacherId: string, newPasswordHash: string): void {
  const stored = readStoredAuthIndex();
  if (stored) {
    const nextEntries = stored.entries.map((e) =>
      e.teacherId === teacherId
        ? { ...e, passwordHash: newPasswordHash, mustChangePassword: false }
        : e
    );
    try {
      localStorage.setItem(
        AUTH_INDEX_KEY,
        JSON.stringify({ ...stored, syncedAt: new Date().toISOString(), entries: nextEntries })
      );
    } catch {
      // Ignore storage error
    }
    return;
  }

  const teachers = getOfficialTeachersRoster();
  const baseAccounts = ensureAllTeachersHaveLogins(teachers, [], DEFAULT_SUBJECTS).accounts;
  const entries: TeacherAuthEntry[] = baseAccounts.map((a) => {
    const linked = teachers.find((t) => t.teacherId === a.teacherId);
    const isTarget = a.teacherId === teacherId;
    return {
      uid: a.uid,
      teacherId: a.teacherId,
      username: a.username || normalizePhoneUsername(linked?.phone ?? '', a.teacherId),
      phone: linked?.phone ?? '',
      email: a.email,
      displayName: a.displayName,
      role: a.role,
      status: a.status,
      passwordHash: isTarget ? newPasswordHash : a.passwordHash || DEFAULT_TEACHER_PASSWORD_HASH,
      mustChangePassword: isTarget ? false : true,
      assignedClasses: a.assignedClasses,
      assignedSubjects: a.assignedSubjects,
      assignedSubject: a.assignedSubject,
    };
  });
  try {
    localStorage.setItem(
      AUTH_INDEX_KEY,
      JSON.stringify({
        spreadsheetId: '',
        spreadsheetTitle: 'SATKHS_School_Database',
        syncedAt: new Date().toISOString(),
        entries,
      } satisfies StoredTeacherAuthIndex)
    );
  } catch {
    // Ignore storage error
  }
}

/** Update a student's hashed password in the local login index immediately */
export function updateCachedStudentPassword(studentId: string, newPasswordHash: string): void {
  const stored = readStoredStudentAuthIndex();
  if (!stored) return;
  const nextEntries = stored.entries.map((e) =>
    e.studentId.toUpperCase() === studentId.toUpperCase()
      ? { ...e, passwordHash: newPasswordHash, mustChangePassword: false }
      : e
  );
  try {
    localStorage.setItem(
      STUDENT_AUTH_INDEX_KEY,
      JSON.stringify({ ...stored, syncedAt: new Date().toISOString(), entries: nextEntries })
    );
  } catch {
    // Ignore storage error
  }
}

export function buildStudentAccountRecord(params: {
  studentId: string;
  fullName: string;
  classCode: string;
  passwordHash: string;
  mustChangePassword?: boolean;
  status?: UserAccountRecord['status'];
}): UserAccountRecord {
  const sid = params.studentId.trim().toUpperCase();
  const classCode = params.classCode.trim().toUpperCase();
  return {
    uid: `st-${sid}`,
    email: '',
    username: sid,
    passwordHash: params.passwordHash,
    mustChangePassword: Boolean(params.mustChangePassword),
    displayName: params.fullName.trim() || sid,
    role: 'STUDENT',
    teacherId: '',
    assignedClasses: classCode ? [classCode] : [],
    assignedSubjects: [],
    assignedSubject: '',
    subjectClassMap: {},
    status: params.status ?? 'ACTIVE',
    source: 'ACTIVE',
  };
}

/** Generate a unique readable auto User ID (e.g., U264819) avoiding collisions with cached accounts */
export function generateAutoUserId(): string {
  const existing = new Set<string>();
  const stIndex = readStoredStudentAuthIndex();
  if (stIndex) {
    for (const e of stIndex.entries) {
      existing.add(e.studentId.trim().toUpperCase());
    }
  }
  const tIndex = readStoredAuthIndex();
  if (tIndex) {
    for (const e of tIndex.entries) {
      if (e.teacherId) existing.add(e.teacherId.trim().toUpperCase());
      if (e.username) existing.add(e.username.trim().toUpperCase());
    }
  }
  const yy = String(new Date().getFullYear()).slice(-2);
  for (let i = 0; i < 40; i++) {
    const rand = Math.floor(1000 + Math.random() * 9000);
    const candidate = `U${yy}${rand}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `U${Date.now().toString().slice(-6)}`;
}

/** Build the read-only viewer workspace database for self-registered students and other users */
export function buildStudentViewerDatabase(
  session: StudentLocalSession,
  snapshot: SchoolDatabase | null
): SchoolDatabase {
  if (snapshot) {
    return {
      ...snapshot,
      subjects: snapshot.subjects.length > 0 ? snapshot.subjects : DEFAULT_SUBJECTS,
      curriculum:
        snapshot.curriculum.length > 0 ? snapshot.curriculum : buildDefaultCurriculumProfiles(),
    };
  }
  return {
    spreadsheetId: '',
    spreadsheetTitle: session.spreadsheetTitle || 'SATKHS_School_Database',
    lastSyncedAt: '',
    classes: buildOfficialClassShell(),
    students: [],
    subjects: DEFAULT_SUBJECTS,
    curriculum: buildDefaultCurriculumProfiles(),
    teachers: [],
    accounts: [],
    scores: [],
    timetable: [],
    attendance: [],
    config: DEFAULT_CONFIG,
  };
}

/** Self-register / set password for a student or viewer account (returns UserAccountRecord to save directly to Google Sheets Accounts tab) */
export function registerStudentPortalAccount(params: {
  studentId: string;
  fullName: string;
  phone: string;
  classCode: string;
  password: string;
}):
  | { ok: true; message: string; session: StudentLocalSession; account: UserAccountRecord }
  | { ok: false; error: string } {
  const sid = params.studentId.trim().toUpperCase();
  if (!sid) {
    return { ok: false, error: 'សូមបញ្ចូលអត្តលេខសិស្ស។ · Please enter your Student ID.' };
  }
  if (params.password.length < 4) {
    return {
      ok: false,
      error: 'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៤ តួអក្សរ។ · Password must be at least 4 characters.',
    };
  }

  const stored = readStoredStudentAuthIndex();
  const entries = stored ? [...stored.entries] : [];
  const idx = entries.findIndex((e) => e.studentId.toUpperCase() === sid);
  const passwordHash = hashPassword(params.password);

  let entry: StudentAuthEntry;
  if (idx >= 0) {
    entry = {
      ...entries[idx],
      phone: params.phone.trim() || entries[idx].phone,
      passwordHash,
      mustChangePassword: false,
    };
    entries[idx] = entry;
  } else {
    entry = {
      uid: `st-${sid}`,
      studentId: sid,
      khmerName: params.fullName.trim() || sid,
      englishName: '',
      classCode: params.classCode.trim().toUpperCase(),
      phone: params.phone.trim(),
      passwordHash,
      mustChangePassword: false,
      status: 'ACTIVE',
    };
    entries.push(entry);
  }

  const account = buildStudentAccountRecord({
    studentId: entry.studentId,
    fullName: entry.khmerName,
    classCode: entry.classCode,
    passwordHash: entry.passwordHash,
    mustChangePassword: false,
    status: entry.status === 'ACTIVE' ? 'ACTIVE' : 'DISABLED',
  });

  try {
    localStorage.setItem(
      STUDENT_AUTH_INDEX_KEY,
      JSON.stringify({
        spreadsheetId: stored?.spreadsheetId || '',
        spreadsheetTitle: stored?.spreadsheetTitle || 'SATKHS_School_Database',
        syncedAt: new Date().toISOString(),
        entries,
      } satisfies StoredStudentAuthIndex)
    );
  } catch {
    // Ignore storage error
  }

  return {
    ok: true,
    account,
    message:
      idx >= 0
        ? `បានបង្កើតពាក្យសម្ងាត់សម្រាប់គណនីសិស្ស ${entry.khmerName} (${entry.studentId}) ដោយជោគជ័យ!`
        : `បានបង្កើតគណនីសិស្ស ${entry.khmerName} (${entry.studentId})។`,
    session: {
      uid: entry.uid,
      studentId: entry.studentId,
      khmerName: entry.khmerName,
      englishName: entry.englishName,
      classCode: entry.classCode,
      phone: entry.phone,
      mustChangePassword: false,
      spreadsheetTitle: stored?.spreadsheetTitle || 'SATKHS_School_Database',
    },
  };
}

function entryMatchesIdentifier(entry: TeacherAuthEntry, rawInput: string): boolean {
  const input = rawInput.trim();
  if (!input) return false;
  const lower = input.toLowerCase();

  if (entry.email && entry.email.trim().toLowerCase() === lower) return true;
  if (entry.teacherId && entry.teacherId.trim().toLowerCase() === lower) return true;
  if (entry.username && entry.username.trim().toLowerCase() === lower) return true;

  const inputDigits = input.replace(/\D+/g, '');
  if (inputDigits.length >= 6) {
    const inputKey = phoneMatchKey(inputDigits);
    const userKey = phoneMatchKey(entry.username);
    const phoneKey = phoneMatchKey(entry.phone);
    if (inputKey && (inputKey === userKey || inputKey === phoneKey)) {
      return true;
    }
  }
  return false;
}

function studentMatchesIdentifier(entry: StudentAuthEntry, rawInput: string): boolean {
  const input = rawInput.trim();
  if (!input) return false;
  const lower = input.toLowerCase();

  if (entry.studentId && entry.studentId.trim().toLowerCase() === lower) return true;

  const inputDigits = input.replace(/\D+/g, '');
  if (inputDigits.length >= 6 && entry.phone) {
    const inputKey = phoneMatchKey(inputDigits);
    const phoneKey = phoneMatchKey(entry.phone);
    if (inputKey && inputKey === phoneKey) return true;
  }
  return false;
}

/**
 * Verify teacher login using phone number (with or without leading 0 / +855), Teacher ID, or email
 * against the salted SHA-256 hash stored in the synced Google Sheets login index (or official 54-teacher roster).
 */
export function verifyTeacherLogin(identifier: string, password: string): TeacherLoginResult {
  const cleanId = identifier.trim();
  if (!cleanId || !password) {
    return {
      ok: false,
      error: 'សូមបញ្ចូលលេខទូរស័ព្ទ និងពាក្យសម្ងាត់។ · Please enter both phone number and password.',
    };
  }

  const officialTeachers = getOfficialTeachersRoster();
  const stored = readStoredAuthIndex();

  const candidateEntries: Array<{ entry: TeacherAuthEntry; source: 'sheets-cache' | 'official-roster' }> = [];
  if (stored && stored.entries.length > 0) {
    for (const e of stored.entries) {
      if (e.role !== 'STUDENT') {
        candidateEntries.push({ entry: e, source: 'sheets-cache' });
      }
    }
  } else {
    const seededAccounts = ensureAllTeachersHaveLogins(officialTeachers, [], DEFAULT_SUBJECTS).accounts;
    for (const a of seededAccounts) {
      const t = officialTeachers.find((x) => x.teacherId === a.teacherId);
      candidateEntries.push({
        source: 'official-roster',
        entry: {
          uid: a.uid,
          teacherId: a.teacherId,
          username: a.username || normalizePhoneUsername(t?.phone ?? '', a.teacherId),
          phone: t?.phone ?? '',
          email: a.email,
          displayName: a.displayName,
          role: a.role,
          status: a.status,
          passwordHash: a.passwordHash || DEFAULT_TEACHER_PASSWORD_HASH,
          mustChangePassword: true,
          assignedClasses: a.assignedClasses,
          assignedSubjects: a.assignedSubjects,
          assignedSubject: a.assignedSubject,
        },
      });
    }
  }

  const matched = candidateEntries.find(({ entry }) => entryMatchesIdentifier(entry, cleanId));
  if (!matched) {
    return {
      ok: false,
      error:
        'រកមិនឃើញគណនីដែលមានលេខទូរស័ព្ទ ឬអត្តលេខនេះទេ។ សូមពិនិត្យម្តងទៀត ឬចូលដោយគណនី Google ដើម្បី Sync ទិន្នន័យ។',
    };
  }

  if (matched.entry.status === 'DISABLED') {
    return {
      ok: false,
      error: 'គណនីនេះត្រូវបានផ្អាកដំណើរការ។ សូមទាក់ទងអ្នកគ្រប់គ្រងសាលា។ · This account is disabled.',
    };
  }

  const enteredHash = hashPassword(password);
  if (enteredHash !== matched.entry.passwordHash) {
    return {
      ok: false,
      error: 'ពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ (ពាក្យសម្ងាត់ដើមគឺ 123)។ · Incorrect password.',
    };
  }

  const teacher = matched.entry.teacherId
    ? officialTeachers.find((t) => t.teacherId === matched.entry.teacherId) ?? null
    : null;

  return {
    ok: true,
    teacher,
    session: {
      uid: matched.entry.uid,
      teacherId: matched.entry.teacherId,
      username: matched.entry.username,
      phone: matched.entry.phone || matched.entry.username,
      email: matched.entry.email,
      displayName: matched.entry.displayName,
      role: matched.entry.role === 'SUPER_ADMIN' ? 'TEACHER' : matched.entry.role,
      mustChangePassword: matched.entry.mustChangePassword,
      source: matched.source,
      spreadsheetTitle: stored?.spreadsheetTitle || 'SATKHS_School_Database',
    },
  };
}

/** Verify student login by Student ID (e.g. CTCTK0001) or student phone number */
export function verifyStudentLogin(
  identifier: string,
  password: string,
  fallbackSnapshot?: Pick<SchoolDatabase, 'spreadsheetTitle' | 'students' | 'accounts'> | null
): StudentLoginResult {
  const cleanId = identifier.trim();
  if (!cleanId || !password) {
    return {
      ok: false,
      error: 'សូមបញ្ចូលអត្តលេខសិស្ស ឬលេខទូរស័ព្ទ និងពាក្យសម្ងាត់។',
    };
  }

  let stored = readStoredStudentAuthIndex();
  if ((!stored || stored.entries.length === 0) && fallbackSnapshot) {
    const accountBySid = new Map<string, UserAccountRecord>();
    for (const a of fallbackSnapshot.accounts) {
      if (a.role === 'STUDENT') {
        const key = (a.username || a.uid.replace(/^st-/i, '')).trim().toUpperCase();
        if (key) accountBySid.set(key, a);
      }
    }
    const entries: StudentAuthEntry[] = fallbackSnapshot.students
      .filter((st) => Boolean(st.studentId.trim()))
      .map((st) => {
        const sid = st.studentId.trim().toUpperCase();
        const sheetAcc = accountBySid.get(sid);
        return {
          uid: sheetAcc?.uid || `st-${sid}`,
          studentId: st.studentId,
          khmerName: st.khmerName || sheetAcc?.displayName || st.studentId,
          englishName: st.englishName,
          classCode: st.classCode || sheetAcc?.assignedClasses[0] || '',
          phone: st.phone || st.guardianPhone || '',
          passwordHash: sheetAcc?.passwordHash || DEFAULT_TEACHER_PASSWORD_HASH,
          mustChangePassword: sheetAcc?.passwordHash ? Boolean(sheetAcc.mustChangePassword) : true,
          status:
            sheetAcc?.status === 'DISABLED'
              ? 'INACTIVE'
              : st.status === 'ACTIVE'
                ? 'ACTIVE'
                : 'INACTIVE',
        };
      });
    stored = {
      spreadsheetId: '',
      spreadsheetTitle: fallbackSnapshot.spreadsheetTitle || 'SATKHS_School_Database',
      syncedAt: new Date().toISOString(),
      entries,
    };
  }

  if (!stored || stored.entries.length === 0) {
    return {
      ok: false,
      error: 'មិនទាន់មានបញ្ជីសិស្សដែលបាន Sync នៅលើកម្មវិធីនេះទេ។ សូមចូលដោយគណនី Google ម្តងដើម្បីទាញយកទិន្នន័យសិស្ស។',
    };
  }

  const matched = stored.entries.find((e) => studentMatchesIdentifier(e, cleanId));
  if (!matched) {
    return {
      ok: false,
      error: 'រកមិនឃើញគណនីសិស្សដែលមានអត្តលេខ ឬលេខទូរស័ព្ទនេះទេ។',
    };
  }

  if (matched.status === 'INACTIVE') {
    return {
      ok: false,
      error: 'គណនីសិស្សនេះមិនសកម្មទេ។ សូមទាក់ទងអ្នកគ្រប់គ្រងសាលា។',
    };
  }

  if (hashPassword(password) !== matched.passwordHash) {
    return {
      ok: false,
      error: 'ពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ (ពាក្យសម្ងាត់ដើមគឺ 123)។ · Incorrect password.',
    };
  }

  return {
    ok: true,
    session: {
      uid: matched.uid || `st-${matched.studentId.trim().toUpperCase()}`,
      studentId: matched.studentId,
      khmerName: matched.khmerName,
      englishName: matched.englishName,
      classCode: matched.classCode,
      phone: matched.phone,
      mustChangePassword: matched.mustChangePassword,
      spreadsheetTitle: stored.spreadsheetTitle || 'SATKHS_School_Database',
    },
  };
}

/** Unified credential verification: tries Teacher account first, then Student account */
export function verifyPortalLogin(
  identifier: string,
  password: string,
  fallbackSnapshot?: Pick<SchoolDatabase, 'spreadsheetTitle' | 'students' | 'accounts'> | null
):
  | { kind: 'teacher'; session: TeacherLocalSession; teacher: TeacherProfile | null }
  | { kind: 'student'; session: StudentLocalSession }
  | { kind: 'error'; error: string } {
  const tRes = verifyTeacherLogin(identifier, password);
  if (tRes.ok) {
    return { kind: 'teacher', session: tRes.session, teacher: tRes.teacher };
  }
  const sRes = verifyStudentLogin(identifier, password, fallbackSnapshot);
  if (sRes.ok) {
    return { kind: 'student', session: sRes.session };
  }
  // If teacher matched identifier but wrong password, return teacher's specific error
  if (tRes.error.includes('ពាក្យសម្ងាត់') || tRes.error.includes('ផ្អាក')) {
    return { kind: 'error', error: tRes.error };
  }
  if (sRes.error.includes('ពាក្យសម្ងាត់') || sRes.error.includes('មិនសកម្ម')) {
    return { kind: 'error', error: sRes.error };
  }
  return { kind: 'error', error: tRes.error };
}

/**
 * Build the workspace database for a phone-authenticated teacher using the latest cached
 * Google Sheets snapshot (IndexedDB) so they see REAL synced students, scores, classes,
 * teacher profiles, attendance, and timetable. Falls back to the official class/teacher shell
 * if no snapshot has been cached yet on this browser.
 */
export function buildTeacherPortalDatabase(
  session: TeacherLocalSession,
  snapshot: SchoolDatabase | null
): SchoolDatabase {
  const stored = readStoredAuthIndex();

  if (snapshot) {
    const teachers = snapshot.teachers.length > 0 ? snapshot.teachers : getOfficialTeachersRoster();
    const subjects = snapshot.subjects.length > 0 ? snapshot.subjects : DEFAULT_SUBJECTS;
    const syncedAccounts = ensureAllTeachersHaveLogins(teachers, snapshot.accounts, subjects).accounts;
    return {
      ...snapshot,
      subjects,
      teachers,
      accounts: syncedAccounts,
      curriculum:
        snapshot.curriculum.length > 0 ? snapshot.curriculum : buildDefaultCurriculumProfiles(),
    };
  }

  const teachers = getOfficialTeachersRoster();
  const baseAccounts: UserAccountRecord[] =
    stored && stored.entries.length > 0
      ? stored.entries.map((e) => ({
          uid: e.uid,
          email: e.email,
          username: e.username,
          passwordHash: e.passwordHash,
          mustChangePassword: e.mustChangePassword,
          displayName: e.displayName,
          role: e.role,
          teacherId: e.teacherId,
          assignedClasses: e.assignedClasses,
          assignedSubjects: e.assignedSubjects,
          assignedSubject: e.assignedSubject,
          subjectClassMap: e.assignedSubject ? { [e.assignedSubject]: e.assignedClasses } : {},
          status: e.status,
          source: 'ACTIVE',
        }))
      : [];
  const accounts = ensureAllTeachersHaveLogins(teachers, baseAccounts, DEFAULT_SUBJECTS).accounts;

  const hasTeacher = teachers.some((t) => t.teacherId === session.teacherId);
  const matchedAccount = accounts.find((a) => a.teacherId === session.teacherId);
  const effectiveTeachers: TeacherProfile[] = hasTeacher
    ? teachers
    : [
        ...teachers,
        {
          teacherId: session.teacherId,
          familyName: '',
          givenName: '',
          fullName: session.displayName,
          khmerName: session.displayName,
          englishName: session.displayName,
          gender: '',
          dob: '',
          phone: session.phone,
          specialization: matchedAccount?.assignedSubject ?? '',
          subject: matchedAccount?.assignedSubject ?? '',
          position: 'បង្រៀន',
          department: 'បង្រៀន',
          academicYear: DEFAULT_CONFIG.activeAcademicYear,
          teachingClasses: matchedAccount?.assignedClasses ?? [],
          status: 'active',
          email: session.email,
          homeroomClass: '',
          grade: 7,
          workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
          shift: 'AM',
          maxWeeklyHours: 18,
          manualLock: false,
          role: session.role,
        },
      ];

  return {
    spreadsheetId: stored?.spreadsheetId || '',
    spreadsheetTitle: session.spreadsheetTitle || 'SATKHS_School_Database',
    lastSyncedAt: stored?.syncedAt || '',
    classes: buildOfficialClassShell(),
    students: [],
    subjects: DEFAULT_SUBJECTS,
    curriculum: buildDefaultCurriculumProfiles(),
    teachers: effectiveTeachers,
    accounts,
    scores: [],
    timetable: [],
    attendance: [],
    config: DEFAULT_CONFIG,
  };
}
