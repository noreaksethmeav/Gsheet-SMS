import { SUBJECT_ALIAS_MAP } from '../constants/moeys';
import {
  DEFAULT_TEACHER_PASSWORD_HASH,
  normalizePhoneUsername,
} from './passwordHash';
import type {
  SchoolClass,
  Student,
  SubjectDef,
  TeacherAccountMismatch,
  TeacherProfile,
  UserAccountRecord,
} from '../types/school';

/** Normalize a single class code while preserving parentheses like 10G(CL1) */
export function normalizeClassCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

/** Deduplicate, sort, and strip stale 'ALL' when explicit classes exist */
export function normalizeClassList(classes: string[], validClassCodes?: Set<string>): string[] {
  const cleaned = classes
    .map(normalizeClassCode)
    .filter(Boolean)
    .filter((c) => c !== 'ALL');

  const filtered = validClassCodes
    ? cleaned.filter((c) => validClassCodes.has(c))
    : cleaned;

  return Array.from(new Set(filtered)).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
  );
}

/** Normalize Khmer or English subject name/code into canonical code */
export function normalizeSubjectCode(raw: string, subjects?: SubjectDef[]): string {
  const key = raw.trim().toLowerCase();
  if (!key) return '';
  if (SUBJECT_ALIAS_MAP[key]) return SUBJECT_ALIAS_MAP[key];

  // Try matching primary part before '/' or '(' (e.g. "ភូមិវិទ្យា / ផែនដីវិទ្យា" or "គណិតវិទ្យា(Math)")
  const primary = key.split('/')[0].split('(')[0].trim();
  if (primary && SUBJECT_ALIAS_MAP[primary]) return SUBJECT_ALIAS_MAP[primary];

  if (subjects) {
    const found = subjects.find(
      (s) =>
        s.code.toLowerCase() === key ||
        s.englishName.toLowerCase() === key ||
        s.khmerName.trim().toLowerCase() === key ||
        s.khmerName.trim().toLowerCase() === primary
    );
    if (found) return found.code;
  }
  return primary || key;
}

export function normalizeName(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

/** Normalize a subject -> classCodes map, merging duplicate normalized subject keys */
export function normalizeSubjectClassMap(
  rawMap: Record<string, string[]> | undefined,
  subjects: SubjectDef[],
  validClassCodes?: Set<string>
): Record<string, string[]> {
  if (!rawMap || typeof rawMap !== 'object') return {};
  const merged = new Map<string, string[]>();
  for (const [rawKey, rawClasses] of Object.entries(rawMap)) {
    const code = normalizeSubjectCode(rawKey, subjects);
    if (!code) continue;
    const prev = merged.get(code) ?? [];
    const next = Array.isArray(rawClasses) ? rawClasses : [];
    merged.set(code, normalizeClassList([...prev, ...next], validClassCodes));
  }
  const out: Record<string, string[]> = {};
  for (const key of Array.from(merged.keys()).sort()) {
    out[key] = merged.get(key) ?? [];
  }
  return out;
}

/** Flatten all unique sorted class codes across a subject -> classCodes map */
export function unionClassesFromSubjectMap(map: Record<string, string[]>): string[] {
  const all: string[] = [];
  for (const list of Object.values(map)) {
    all.push(...list);
  }
  return normalizeClassList(all);
}

/** Resolve linked Active & Pre-Auth accounts for a Teacher Profile (teacherId first, then normalized name) */
export function findLinkedAccountsForTeacher(
  teacher: TeacherProfile,
  accounts: UserAccountRecord[]
): { activeAccount: UserAccountRecord | null; preAuthAccount: UserAccountRecord | null; matchType: 'teacherId' | 'name' | 'unlinked' } {
  const byIdActive = accounts.find(
    (a) => a.role !== 'STUDENT' && a.source === 'ACTIVE' && a.teacherId && a.teacherId === teacher.teacherId
  );
  const byIdPre = accounts.find(
    (a) => a.role !== 'STUDENT' && a.source === 'PRE_AUTH' && a.teacherId && a.teacherId === teacher.teacherId
  );
  if (byIdActive || byIdPre) {
    return {
      activeAccount: byIdActive ?? null,
      preAuthAccount: byIdPre ?? null,
      matchType: 'teacherId',
    };
  }

  const tKm = normalizeName(teacher.khmerName);
  const tEn = normalizeName(teacher.englishName);
  const matchName = (a: UserAccountRecord) => {
    const aName = normalizeName(a.displayName);
    if (!aName) return false;
    return (tKm && aName === tKm) || (tEn && aName === tEn);
  };

  const byNameActive = accounts.find((a) => a.role !== 'STUDENT' && a.source === 'ACTIVE' && !a.teacherId && matchName(a));
  const byNamePre = accounts.find((a) => a.role !== 'STUDENT' && a.source === 'PRE_AUTH' && !a.teacherId && matchName(a));

  if (byNameActive || byNamePre) {
    return {
      activeAccount: byNameActive ?? null,
      preAuthAccount: byNamePre ?? null,
      matchType: 'name',
    };
  }

  return { activeAccount: null, preAuthAccount: null, matchType: 'unlinked' };
}

/** Resolve linked Teacher Profile for a User Account */
export function findLinkedTeacherForAccount(
  account: UserAccountRecord,
  teachers: TeacherProfile[]
): TeacherProfile | null {
  if (account.teacherId) {
    const byId = teachers.find((t) => t.teacherId === account.teacherId);
    if (byId) return byId;
  }
  const aName = normalizeName(account.displayName);
  if (!aName) return null;
  return (
    teachers.find(
      (t) => normalizeName(t.khmerName) === aName || normalizeName(t.englishName) === aName
    ) ?? null
  );
}

/**
 * In-memory mismatch detection between Teacher Directory profiles and User Accounts.
 * Reconciliation Priority: Teacher Profile is primary whenever it has explicit classes;
 * otherwise pulls from the User Account.
 */
export function detectTeacherAccountMismatches(
  teachers: TeacherProfile[],
  accounts: UserAccountRecord[],
  subjects: SubjectDef[],
  validClasses: SchoolClass[]
): TeacherAccountMismatch[] {
  const validSet = new Set(validClasses.map((c) => normalizeClassCode(c.classCode)));
  const mismatches: TeacherAccountMismatch[] = [];

  for (const teacher of teachers) {
    const { activeAccount, preAuthAccount, matchType } = findLinkedAccountsForTeacher(
      teacher,
      accounts
    );
    const expectedUsername = normalizePhoneUsername(teacher.phone, teacher.teacherId);
    const tMap = normalizeSubjectClassMap(teacher.subjectClassMap, subjects, validSet);
    const tMapKeys = Object.keys(tMap);
    const tClasses =
      tMapKeys.length > 0
        ? normalizeClassList([...teacher.teachingClasses, ...unionClassesFromSubjectMap(tMap)], validSet)
        : normalizeClassList(teacher.teachingClasses, validSet);
    const tSub = normalizeSubjectCode(teacher.subject, subjects);
    const tSubs = tMapKeys.length > 0 ? tMapKeys : tSub ? [tSub] : [];

    // Flag teachers who exist in Teachers DB but do not yet have an auto-created login account
    if (!activeAccount && !preAuthAccount) {
      mismatches.push({
        key: teacher.teacherId,
        teacher,
        activeAccount: null,
        preAuthAccount: null,
        matchType: 'unlinked',
        sourceOfTruth: 'teacher',
        currentTeacherClasses: tClasses,
        currentAccountClasses: [],
        currentTeacherSubject: tSub,
        currentAccountSubjects: [],
        targetClasses: tClasses,
        targetSubjects: tSubs,
        reasons: [
          `No login account yet (will auto-create username: ${expectedUsername || teacher.teacherId}, default pwd: 123)`,
        ],
      });
      continue;
    }

    const primaryAccount = activeAccount ?? preAuthAccount!;
    const aClasses = normalizeClassList(primaryAccount.assignedClasses, validSet);
    const rawHasAll = primaryAccount.assignedClasses.some((c) => normalizeClassCode(c) === 'ALL');

    const aSubs = Array.from(
      new Set(
        [
          ...(primaryAccount.assignedSubjects ?? []),
          ...(primaryAccount.assignedSubject ? [primaryAccount.assignedSubject] : []),
        ]
          .map((s) => normalizeSubjectCode(s, subjects))
          .filter(Boolean)
      )
    ).sort();

    const sourceOfTruth: 'teacher' | 'account' =
      tClasses.length > 0 ? 'teacher' : aClasses.length > 0 ? 'account' : 'teacher';

    const targetClasses = sourceOfTruth === 'teacher' ? tClasses : aClasses;
    const targetSubjects =
      sourceOfTruth === 'teacher'
        ? aSubs.length > 1 && tSub && aSubs.includes(tSub)
          ? aSubs
          : tSubs
        : aSubs.length > 0
          ? aSubs
          : tSubs;

    const reasons: string[] = [];
    if (!arraysEqual(tClasses, aClasses)) {
      reasons.push(`Classes differ (Profile: ${tClasses.length} vs Account: ${aClasses.length})`);
    }
    if (rawHasAll && targetClasses.length > 0) {
      reasons.push('Stale "ALL" class override on account');
    }
    const missingSubs = tSubs.filter((s) => !aSubs.includes(s));
    if (missingSubs.length > 0) {
      reasons.push(
        `Subject differs (Profile: ${tSubs.join(', ')} vs Account: ${aSubs.join(', ') || 'none'})`
      );
    }
    if (preAuthAccount && activeAccount) {
      const pClasses = normalizeClassList(preAuthAccount.assignedClasses, validSet);
      if (!arraysEqual(targetClasses, pClasses)) {
        reasons.push('Pre-auth invite classes out of sync');
      }
    }
    if (!primaryAccount.teacherId) {
      reasons.push('Missing explicit Teacher ID link');
    }
    if (expectedUsername && primaryAccount.username !== expectedUsername) {
      reasons.push(
        `Login username differs (${primaryAccount.username || 'empty'} → ${expectedUsername})`
      );
    }
    if (!primaryAccount.passwordHash) {
      reasons.push('Missing default password hash (123)');
    }

    if (reasons.length > 0) {
      mismatches.push({
        key: teacher.teacherId,
        teacher,
        activeAccount,
        preAuthAccount,
        matchType,
        sourceOfTruth,
        currentTeacherClasses: tClasses,
        currentAccountClasses: aClasses,
        currentTeacherSubject: tSub,
        currentAccountSubjects: aSubs,
        targetClasses,
        targetSubjects,
        reasons,
      });
    }
  }

  return mismatches;
}

/**
 * Sync Teacher Profile save -> returns updated teachers & accounts arrays.
 * Preserves multi-subject mappings when only classes are edited.
 * Role-safe: Pre-Auth invite accounts are only updated when actorRole === 'SUPER_ADMIN'.
 */
export function applyTeacherSaveWithSync(params: {
  updatedTeacher: TeacherProfile;
  teachers: TeacherProfile[];
  accounts: UserAccountRecord[];
  subjects: SubjectDef[];
  validClasses: SchoolClass[];
  actorRole: UserAccountRecord['role'];
}): {
  teachers: TeacherProfile[];
  accounts: UserAccountRecord[];
  syncedActive: boolean;
  syncedPreAuth: boolean;
  skippedPreAuthDueToRole: boolean;
} {
  const { updatedTeacher, teachers, accounts, subjects, validClasses, actorRole } = params;
  const validSet = new Set(validClasses.map((c) => normalizeClassCode(c.classCode)));
  const normalizedMap = normalizeSubjectClassMap(updatedTeacher.subjectClassMap, subjects, validSet);
  const mapSubjects = Object.keys(normalizedMap);
  const hasExplicitMap = mapSubjects.length > 0;

  const cleanClasses = hasExplicitMap
    ? normalizeClassList(unionClassesFromSubjectMap(normalizedMap), validSet)
    : normalizeClassList(updatedTeacher.teachingClasses, validSet);
  const canonicalSubject = hasExplicitMap
    ? mapSubjects[0]
    : normalizeSubjectCode(updatedTeacher.subject, subjects);

  const primaryGrade =
    cleanClasses.length > 0
      ? Number(cleanClasses[0].match(/^(\d+)/)?.[1]) || updatedTeacher.grade
      : updatedTeacher.grade;

  const cleanHomeroom =
    updatedTeacher.homeroomClass && cleanClasses.includes(normalizeClassCode(updatedTeacher.homeroomClass))
      ? normalizeClassCode(updatedTeacher.homeroomClass)
      : '';

  const normalizedTeacher: TeacherProfile = {
    ...updatedTeacher,
    subject: canonicalSubject || updatedTeacher.subject,
    teachingClasses: cleanClasses,
    subjectClassMap: hasExplicitMap ? normalizedMap : updatedTeacher.subjectClassMap,
    homeroomClass: cleanHomeroom,
    grade: primaryGrade,
  };

  const exists = teachers.some((t) => t.teacherId === normalizedTeacher.teacherId);
  const nextTeachers = exists
    ? teachers.map((t) => (t.teacherId === normalizedTeacher.teacherId ? normalizedTeacher : t))
    : [...teachers, normalizedTeacher];

  const { activeAccount, preAuthAccount } = findLinkedAccountsForTeacher(normalizedTeacher, accounts);

  let syncedActive = false;
  let syncedPreAuth = false;
  let skippedPreAuthDueToRole = false;

  const expectedUsername = normalizePhoneUsername(normalizedTeacher.phone, normalizedTeacher.teacherId);
  const displayName = normalizedTeacher.fullName || normalizedTeacher.khmerName || normalizedTeacher.teacherId;

  const syncAccountRecord = (acc: UserAccountRecord): UserAccountRecord => {
    let nextSubs: string[];
    let nextSubjectMap: Record<string, string[]>;

    if (hasExplicitMap) {
      nextSubs = mapSubjects;
      nextSubjectMap = { ...normalizedMap };
    } else {
      const existingSubs = (acc.assignedSubjects ?? [])
        .map((s) => normalizeSubjectCode(s, subjects))
        .filter(Boolean);
      const keepMulti =
        existingSubs.length > 1 && canonicalSubject && existingSubs.includes(canonicalSubject);

      nextSubs = keepMulti
        ? Array.from(new Set(existingSubs))
        : canonicalSubject
          ? [canonicalSubject]
          : existingSubs;

      nextSubjectMap = { ...(acc.subjectClassMap ?? {}) };
      if (nextSubs.length === 1 && nextSubs[0]) {
        nextSubjectMap[nextSubs[0]] = cleanClasses;
      } else if (nextSubs.length > 1) {
        for (const s of nextSubs) {
          if (s === canonicalSubject) {
            nextSubjectMap[s] = cleanClasses;
          } else {
            nextSubjectMap[s] = normalizeClassList(nextSubjectMap[s] ?? [], validSet).filter((c) =>
              cleanClasses.includes(c)
            );
          }
        }
      }
    }

    return {
      ...acc,
      teacherId: normalizedTeacher.teacherId,
      username: expectedUsername || acc.username || normalizedTeacher.teacherId,
      // Keep any custom changed password; assign hashed default '123' only when missing
      passwordHash: acc.passwordHash || DEFAULT_TEACHER_PASSWORD_HASH,
      mustChangePassword: acc.passwordHash ? Boolean(acc.mustChangePassword) : true,
      displayName: displayName || acc.displayName,
      email: normalizedTeacher.email || acc.email,
      assignedClasses: cleanClasses, // removes stale 'ALL'
      assignedSubjects: nextSubs,
      assignedSubject: nextSubs[0] ?? '',
      subjectClassMap: nextSubjectMap,
      status: normalizedTeacher.status === 'inactive' ? 'DISABLED' : acc.status === 'INVITED' ? 'ACTIVE' : acc.status,
    };
  };

  let nextAccounts = accounts.map((acc) => {
    if (activeAccount && acc.uid === activeAccount.uid) {
      syncedActive = true;
      return syncAccountRecord(acc);
    }
    if (preAuthAccount && acc.uid === preAuthAccount.uid) {
      if (actorRole === 'SUPER_ADMIN') {
        syncedPreAuth = true;
        return syncAccountRecord(acc);
      } else {
        skippedPreAuthDueToRole = true;
      }
    }
    return acc;
  });

  // Auto-create a new teacher login account if none exists yet (phone as username + default pwd '123' hashed)
  if (!activeAccount && !preAuthAccount) {
    const newAccount = buildAutoLoginAccountForTeacher(normalizedTeacher, subjects);
    nextAccounts = [...nextAccounts, { ...newAccount, assignedClasses: cleanClasses }];
    syncedActive = true;
  }

  return {
    teachers: nextTeachers,
    accounts: nextAccounts,
    syncedActive,
    syncedPreAuth,
    skippedPreAuthDueToRole,
  };
}

/** Build a brand-new Active login account for a Teacher (username = phone, default password = '123' hashed) */
export function buildAutoLoginAccountForTeacher(
  teacher: TeacherProfile,
  subjects: SubjectDef[]
): UserAccountRecord {
  const normalizedMap = normalizeSubjectClassMap(teacher.subjectClassMap, subjects);
  const mapSubjects = Object.keys(normalizedMap);
  const canonicalSubject =
    mapSubjects.length > 0 ? mapSubjects[0] : normalizeSubjectCode(teacher.subject, subjects);
  const subList = mapSubjects.length > 0 ? mapSubjects : canonicalSubject ? [canonicalSubject] : [];
  const cleanClasses =
    mapSubjects.length > 0
      ? unionClassesFromSubjectMap(normalizedMap)
      : Array.from(new Set(teacher.teachingClasses.map(normalizeClassCode).filter(Boolean)));
  const username = normalizePhoneUsername(teacher.phone, teacher.teacherId);
  const subjectClassMap =
    mapSubjects.length > 0
      ? normalizedMap
      : canonicalSubject
        ? { [canonicalSubject]: cleanClasses }
        : {};
  return {
    uid: `u-${teacher.teacherId}`,
    email: teacher.email || '',
    username,
    passwordHash: DEFAULT_TEACHER_PASSWORD_HASH,
    mustChangePassword: true,
    displayName: teacher.fullName || teacher.khmerName || teacher.teacherId,
    role: teacher.role || 'TEACHER',
    teacherId: teacher.teacherId,
    assignedClasses: cleanClasses,
    assignedSubjects: subList,
    assignedSubject: canonicalSubject,
    subjectClassMap,
    status: teacher.status === 'inactive' ? 'DISABLED' : 'ACTIVE',
    source: 'ACTIVE',
  };
}

/**
 * Ensure EVERY teacher in the Teachers directory has a linked login account with phone username
 * and hashed default password '123' (never overwrites existing custom passwords).
 */
export function ensureAllTeachersHaveLogins(
  teachers: TeacherProfile[],
  accounts: UserAccountRecord[],
  subjects: SubjectDef[]
): { accounts: UserAccountRecord[]; createdCount: number; updatedCount: number } {
  const nextAccounts = [...accounts];
  let createdCount = 0;
  let updatedCount = 0;

  for (const teacher of teachers) {
    const { activeAccount, preAuthAccount } = findLinkedAccountsForTeacher(teacher, nextAccounts);
    const expectedUsername = normalizePhoneUsername(teacher.phone, teacher.teacherId);
    const canonicalSubject = normalizeSubjectCode(teacher.subject, subjects);
    const displayName = teacher.fullName || teacher.khmerName || teacher.teacherId;

    if (!activeAccount && !preAuthAccount) {
      nextAccounts.push(buildAutoLoginAccountForTeacher(teacher, subjects));
      createdCount++;
      continue;
    }

    const idx = nextAccounts.findIndex(
      (a) => (activeAccount && a.uid === activeAccount.uid) || (preAuthAccount && a.uid === preAuthAccount.uid)
    );
    if (idx >= 0) {
      const existing = nextAccounts[idx];
      const needsUpdate =
        !existing.teacherId ||
        existing.username !== expectedUsername ||
        !existing.passwordHash;
      if (needsUpdate) {
        nextAccounts[idx] = {
          ...existing,
          teacherId: teacher.teacherId,
          displayName: existing.displayName || displayName,
          username: expectedUsername,
          passwordHash: existing.passwordHash || DEFAULT_TEACHER_PASSWORD_HASH,
          mustChangePassword: existing.passwordHash ? Boolean(existing.mustChangePassword) : true,
          assignedSubjects:
            existing.assignedSubjects?.length > 0
              ? existing.assignedSubjects
              : canonicalSubject
                ? [canonicalSubject]
                : [],
          assignedSubject: existing.assignedSubject || canonicalSubject,
        };
        updatedCount++;
      }
    }
  }

  return { accounts: nextAccounts, createdCount, updatedCount };
}

/** Build a Google Sheets Accounts row for a Student (username = studentId, default password = '123' hashed) */
export function buildAutoLoginAccountForStudent(student: Student): UserAccountRecord {
  const sid = student.studentId.trim().toUpperCase();
  const classCode = normalizeClassCode(student.classCode);
  return {
    uid: `st-${sid}`,
    email: '',
    username: sid,
    passwordHash: DEFAULT_TEACHER_PASSWORD_HASH,
    mustChangePassword: true,
    displayName: student.khmerName || student.englishName || sid,
    role: 'STUDENT',
    teacherId: '',
    assignedClasses: classCode ? [classCode] : [],
    assignedSubjects: [],
    assignedSubject: '',
    subjectClassMap: {},
    status: student.status === 'ACTIVE' ? 'ACTIVE' : 'DISABLED',
    source: 'ACTIVE',
  };
}

/**
 * Ensure EVERY student in the Students tab has a linked STUDENT login row in the Google Sheets Accounts tab.
 * Preserves any existing custom passwordHash and mustChangePassword state.
 */
export function ensureAllStudentsHaveLogins(
  students: Student[],
  accounts: UserAccountRecord[]
): { accounts: UserAccountRecord[]; createdCount: number; updatedCount: number } {
  const nextAccounts = [...accounts];
  const indexByUid = new Map<string, number>();
  const indexByUsername = new Map<string, number>();

  nextAccounts.forEach((a, idx) => {
    indexByUid.set(a.uid.toUpperCase(), idx);
    if (a.role === 'STUDENT' && a.username) {
      indexByUsername.set(a.username.trim().toUpperCase(), idx);
    }
  });

  let createdCount = 0;
  let updatedCount = 0;

  for (const student of students) {
    const sid = student.studentId.trim().toUpperCase();
    if (!sid) continue;
    const uid = `st-${sid}`;
    const classCode = normalizeClassCode(student.classCode);
    const existingIdx = indexByUid.get(uid.toUpperCase()) ?? indexByUsername.get(sid);

    if (existingIdx === undefined) {
      const created = buildAutoLoginAccountForStudent(student);
      indexByUid.set(created.uid.toUpperCase(), nextAccounts.length);
      indexByUsername.set(sid, nextAccounts.length);
      nextAccounts.push(created);
      createdCount++;
      continue;
    }

    const existing = nextAccounts[existingIdx];
    const desiredStatus: UserAccountRecord['status'] = student.status === 'ACTIVE' ? 'ACTIVE' : 'DISABLED';
    const desiredClasses = classCode ? [classCode] : existing.assignedClasses;
    const needsUpdate =
      existing.role !== 'STUDENT' ||
      existing.username !== sid ||
      !existing.passwordHash ||
      !arraysEqual(existing.assignedClasses, desiredClasses) ||
      (student.khmerName && existing.displayName !== student.khmerName) ||
      existing.status !== desiredStatus;

    if (needsUpdate) {
      nextAccounts[existingIdx] = {
        ...existing,
        role: 'STUDENT',
        username: sid,
        displayName: student.khmerName || student.englishName || existing.displayName || sid,
        assignedClasses: desiredClasses,
        passwordHash: existing.passwordHash || DEFAULT_TEACHER_PASSWORD_HASH,
        mustChangePassword: existing.passwordHash ? Boolean(existing.mustChangePassword) : true,
        status: desiredStatus,
      };
      updatedCount++;
    }
  }

  return { accounts: nextAccounts, createdCount, updatedCount };
}

/**
 * Sync User Account save -> returns updated accounts & teachers arrays.
 */
export function applyAccountSaveWithSync(params: {
  updatedAccount: UserAccountRecord;
  teachers: TeacherProfile[];
  accounts: UserAccountRecord[];
  subjects: SubjectDef[];
  validClasses: SchoolClass[];
}): {
  teachers: TeacherProfile[];
  accounts: UserAccountRecord[];
  syncedTeacher: boolean;
} {
  const { updatedAccount, teachers, accounts, subjects, validClasses } = params;
  const validSet = new Set(validClasses.map((c) => normalizeClassCode(c.classCode)));

  const cleanClasses =
    updatedAccount.role === 'TEACHER'
      ? normalizeClassList(updatedAccount.assignedClasses, validSet)
      : updatedAccount.assignedClasses.includes('ALL')
        ? ['ALL']
        : normalizeClassList(updatedAccount.assignedClasses, validSet);

  const cleanSubs = Array.from(
    new Set(
      [...(updatedAccount.assignedSubjects ?? []), updatedAccount.assignedSubject]
        .map((s) => normalizeSubjectCode(s, subjects))
        .filter(Boolean)
    )
  );

  const normalizedAccount: UserAccountRecord = {
    ...updatedAccount,
    assignedClasses: cleanClasses,
    assignedSubjects: cleanSubs,
    assignedSubject: cleanSubs[0] ?? '',
  };

  const exists = accounts.some((a) => a.uid === normalizedAccount.uid);
  const nextAccounts = exists
    ? accounts.map((a) => (a.uid === normalizedAccount.uid ? normalizedAccount : a))
    : [...accounts, normalizedAccount];

  const linkedTeacher = findLinkedTeacherForAccount(normalizedAccount, teachers);
  let syncedTeacher = false;
  const nextTeachers = teachers.map((t) => {
    if (linkedTeacher && t.teacherId === linkedTeacher.teacherId && normalizedAccount.role === 'TEACHER') {
      syncedTeacher = true;
      const primaryGrade =
        cleanClasses.length > 0
          ? Number(cleanClasses[0].match(/^(\d+)/)?.[1]) || t.grade
          : t.grade;
      const homeroomClass =
        t.homeroomClass && cleanClasses.includes(normalizeClassCode(t.homeroomClass))
          ? t.homeroomClass
          : '';
      const nextMap = normalizeSubjectClassMap(normalizedAccount.subjectClassMap, subjects, validSet);
      return {
        ...t,
        teachingClasses: cleanClasses,
        subjectClassMap: Object.keys(nextMap).length > 0 ? nextMap : t.subjectClassMap,
        grade: primaryGrade,
        homeroomClass,
        subject: cleanSubs.length === 1 ? cleanSubs[0] : t.subject,
      };
    }
    return t;
  });

  return { teachers: nextTeachers, accounts: nextAccounts, syncedTeacher };
}

/**
 * Reconcile ALL detected mismatches in a single batch respecting role permissions.
 */
export function reconcileAllMismatches(params: {
  mismatches: TeacherAccountMismatch[];
  teachers: TeacherProfile[];
  accounts: UserAccountRecord[];
  subjects: SubjectDef[];
  validClasses: SchoolClass[];
  actorRole: UserAccountRecord['role'];
}): {
  teachers: TeacherProfile[];
  accounts: UserAccountRecord[];
  syncedCount: number;
} {
  let currTeachers = [...params.teachers];
  let currAccounts = [...params.accounts];
  let syncedCount = 0;

  for (const m of params.mismatches) {
    if (!m.teacher) continue;
    const nextTeacher: TeacherProfile = {
      ...m.teacher,
      teachingClasses: m.targetClasses,
      subject: m.targetSubjects[0] ?? m.teacher.subject,
    };
    const res = applyTeacherSaveWithSync({
      updatedTeacher: nextTeacher,
      teachers: currTeachers,
      accounts: currAccounts,
      subjects: params.subjects,
      validClasses: params.validClasses,
      actorRole: params.actorRole,
    });
    currTeachers = res.teachers;
    currAccounts = res.accounts;
    syncedCount++;
  }

  return { teachers: currTeachers, accounts: currAccounts, syncedCount };
}

/**
 * Strict Score Input scope resolver:
 * Teachers see ONLY their synced assigned classes (respecting linked Teacher Profile directly — NO stale unioning).
 */
export function resolveScoreInputScope(params: {
  role: UserAccountRecord['role'];
  activeTeacherId: string | null;
  teachers: TeacherProfile[];
  accounts: UserAccountRecord[];
  allClasses: SchoolClass[];
  subjects: SubjectDef[];
}): {
  allowedClasses: SchoolClass[];
  allowedSubjects: string[];
  subjectClassMap: Record<string, string[]>;
  isScopedTeacher: boolean;
} {
  const { role, activeTeacherId, teachers, accounts, allClasses, subjects } = params;

  if (role !== 'TEACHER') {
    return {
      allowedClasses: allClasses,
      allowedSubjects: subjects.filter((s) => s.isActive).map((s) => s.code),
      subjectClassMap: {},
      isScopedTeacher: false,
    };
  }

  const teacher = activeTeacherId
    ? teachers.find((t) => t.teacherId === activeTeacherId) ?? null
    : teachers[0] ?? null;

  const validSet = new Set(allClasses.map((c) => normalizeClassCode(c.classCode)));

  if (teacher) {
    const linked = findLinkedAccountsForTeacher(teacher, accounts).activeAccount;
    const tMap = normalizeSubjectClassMap(teacher.subjectClassMap, subjects, validSet);
    const aMap = normalizeSubjectClassMap(linked?.subjectClassMap, subjects, validSet);
    const effectiveMap = Object.keys(tMap).length > 0 ? tMap : aMap;
    const effectiveMapKeys = Object.keys(effectiveMap);

    const classSet = new Set(
      effectiveMapKeys.length > 0
        ? normalizeClassList([...teacher.teachingClasses, ...unionClassesFromSubjectMap(effectiveMap)], validSet)
        : normalizeClassList(teacher.teachingClasses, validSet)
    );
    const allowedClasses = allClasses.filter((c) => classSet.has(normalizeClassCode(c.classCode)));
    const rawSubs =
      effectiveMapKeys.length > 0
        ? effectiveMapKeys
        : linked?.assignedSubjects?.length
          ? linked.assignedSubjects
          : teacher.subject
            ? [teacher.subject]
            : [];
    const allowedSubjects = Array.from(
      new Set(rawSubs.map((s) => normalizeSubjectCode(s, subjects)).filter(Boolean))
    );
    return { allowedClasses, allowedSubjects, subjectClassMap: effectiveMap, isScopedTeacher: true };
  }

  const fallbackAcc = accounts.find((a) => a.role === 'TEACHER' && a.source === 'ACTIVE');
  if (fallbackAcc) {
    const fallbackMap = normalizeSubjectClassMap(fallbackAcc.subjectClassMap, subjects, validSet);
    const classSet = new Set(normalizeClassList(fallbackAcc.assignedClasses, validSet));
    const allowedClasses = allClasses.filter((c) => classSet.has(normalizeClassCode(c.classCode)));
    const allowedSubjects = Array.from(
      new Set(
        (fallbackAcc.assignedSubjects ?? [fallbackAcc.assignedSubject])
          .map((s) => normalizeSubjectCode(s, subjects))
          .filter(Boolean)
      )
    );
    return { allowedClasses, allowedSubjects, subjectClassMap: fallbackMap, isScopedTeacher: true };
  }

  return { allowedClasses: [], allowedSubjects: [], subjectClassMap: {}, isScopedTeacher: true };
}
