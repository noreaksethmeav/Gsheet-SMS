import type { SchoolClass, TeacherProfile } from '../types/school';

export interface OfficialHomeroomAssignment {
  classCode: string;
  teacherNameKm: string;
  sourceFileId: string;
  level: 'LOWER' | 'UPPER';
}

/**
 * Duplicate conflicts found in the two attached teaching-duty CSV files.
 * Kept out of OFFICIAL_HOMEROOM_ASSIGNMENTS to enforce strict 1-to-1 (1 teacher ↔ 1 class).
 */
export const HOMEROOM_CONFLICT_NOTES: Array<{
  classCode: string;
  teacherNameKm: string;
  keptClassCode: string;
  reason: string;
}> = [
  {
    classCode: '9D',
    teacherNameKm: 'ណេង ចាន់សុភារី',
    keptClassCode: '10A',
    reason: 'Listed on both 9D (no subjects taught) and 10A (teaches Chemistry); kept 10A for 1-to-1.',
  },
];

/**
 * Strictly 1-to-1 បន្ទុកថ្នាក់ (Homeroom Teacher) registry extracted from both
 * attached official teaching-duty CSV files (32 unique teachers ↔ 32 unique classes).
 * Note: 9D is left unassigned pending a unique teacher choice (see HOMEROOM_CONFLICT_NOTES).
 */
export const OFFICIAL_HOMEROOM_ASSIGNMENTS: OfficialHomeroomAssignment[] = [
  // Lower Secondary (Grades 7–9) — 14 unique assignments (9D unassigned due to 1-to-1 rule)
  { classCode: '7A', teacherNameKm: 'មួង ថៃ', sourceFileId: '2400040', level: 'LOWER' },
  { classCode: '7B', teacherNameKm: 'ភោគ សំណាង', sourceFileId: '2400032', level: 'LOWER' },
  { classCode: '7C', teacherNameKm: 'លុយ សុភា', sourceFileId: '2400045', level: 'LOWER' },
  { classCode: '7D', teacherNameKm: 'ម៉ី ស៊ីនឿន', sourceFileId: '2400036', level: 'LOWER' },
  { classCode: '7E', teacherNameKm: 'យូ ស្រីនិច្ច', sourceFileId: '2400043', level: 'LOWER' },
  { classCode: '7F', teacherNameKm: 'កែវ ផល្លី', sourceFileId: '2400003', level: 'LOWER' },
  { classCode: '8A', teacherNameKm: 'បូ សម្បត្តិ', sourceFileId: '2400026', level: 'LOWER' },
  { classCode: '8B', teacherNameKm: 'អ៊ូ ស៊ុយ', sourceFileId: '2400067', level: 'LOWER' },
  { classCode: '8C', teacherNameKm: 'ស៊ឹង ចន្ធូ', sourceFileId: '2400049', level: 'LOWER' },
  { classCode: '8D', teacherNameKm: 'កែវ លុយម៉ារ៉ាឌី', sourceFileId: '2400002', level: 'LOWER' },
  { classCode: '8E', teacherNameKm: 'ស៊ឹម វណ្ណារ៉ា', sourceFileId: '2400050', level: 'LOWER' },
  { classCode: '9A', teacherNameKm: 'តាង ចន្នី', sourceFileId: '2400016', level: 'LOWER' },
  { classCode: '9B', teacherNameKm: 'វ៉ន ប្រុស', sourceFileId: '2400046', level: 'LOWER' },
  { classCode: '9C', teacherNameKm: 'សុខ សុខុម', sourceFileId: '2400054', level: 'LOWER' },

  // Upper Secondary (Grades 10–12) — 18 unique assignments
  { classCode: '10A', teacherNameKm: 'ណេង ចាន់សុភារី', sourceFileId: '2400015', level: 'UPPER' },
  { classCode: '10B', teacherNameKm: 'រឿង សុភាព', sourceFileId: '2400044', level: 'UPPER' },
  { classCode: '10C', teacherNameKm: 'អៀ ថាច', sourceFileId: '2400068', level: 'UPPER' },
  { classCode: '10D', teacherNameKm: 'ភួង ស្រីតូច', sourceFileId: '2400031', level: 'UPPER' },
  { classCode: '10E', teacherNameKm: 'សឿង ប៊ុនធឿន', sourceFileId: '2400058', level: 'UPPER' },
  { classCode: '10F', teacherNameKm: 'ជុំ ភក្តី', sourceFileId: '2400010', level: 'UPPER' },
  { classCode: '11A', teacherNameKm: 'នួន រិនដា', sourceFileId: '2400022', level: 'UPPER' },
  { classCode: '11B', teacherNameKm: 'អ៊ឹម ចំណាន', sourceFileId: '2400066', level: 'UPPER' },
  { classCode: '11C', teacherNameKm: 'ពិន ប៊ុនថង', sourceFileId: '2400029', level: 'UPPER' },
  { classCode: '11D', teacherNameKm: 'ចិន សារ៉េម', sourceFileId: '2400008', level: 'UPPER' },
  { classCode: '11E', teacherNameKm: 'ញឹម សុខហន', sourceFileId: '2400012', level: 'UPPER' },
  { classCode: '11F', teacherNameKm: 'គិត វួចគីម', sourceFileId: '2400005', level: 'UPPER' },
  { classCode: '12A', teacherNameKm: 'ឌុច សុផល', sourceFileId: '2400014', level: 'UPPER' },
  { classCode: '12B', teacherNameKm: 'អ៊ិត សុផាន់ណា', sourceFileId: '2400064', level: 'UPPER' },
  { classCode: '12C', teacherNameKm: 'សុខ គីម', sourceFileId: '2400055', level: 'UPPER' },
  { classCode: '12D', teacherNameKm: 'ឡូង ចិន្តា', sourceFileId: '2400062', level: 'UPPER' },
  { classCode: '12E', teacherNameKm: 'ធី ចិត្រ', sourceFileId: '2400019', level: 'UPPER' },
  { classCode: '12F', teacherNameKm: 'ផែន ភឿន', sourceFileId: '2400028', level: 'UPPER' },
];

export function normalizeKhmerTeacherName(raw: string): string {
  return (raw || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Parse a raw homeroomClass string into unique uppercase tokens. */
export function parseHomeroomClasses(raw?: string): string[] {
  if (!raw) return [];
  const parts = raw
    .split(/[,;\s]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  return Array.from(new Set(parts));
}

/** Strictly enforce 1-to-1: return at most ONE normalized uppercase classCode. */
export function normalizeSingleHomeroomClass(raw?: string): string {
  return parseHomeroomClasses(raw)[0] ?? '';
}

/** Format a homeroom class value as a single class code (strict 1-to-1). */
export function formatHomeroomClasses(codes: string[]): string {
  return normalizeSingleHomeroomClass(codes.join(','));
}

/** Check if a teacher is assigned as homeroom teacher of a given classCode (matches exact or base code like 11F <-> 11F(CL2)). */
export function isTeacherHomeroomOf(
  teacher: Pick<TeacherProfile, 'homeroomClass'>,
  classCode: string
): boolean {
  const assigned = normalizeSingleHomeroomClass(teacher.homeroomClass);
  const target = (classCode || '').trim().toUpperCase();
  if (!assigned || !target) return false;
  if (assigned === target) return true;
  const baseTarget = target.replace(/\(CL\d+\)$/i, '');
  const baseAssigned = assigned.replace(/\(CL\d+\)$/i, '');
  return baseTarget === baseAssigned;
}

/** Resolve the homeroom teacher for a class (prefers class.homeroomTeacherId, falls back to teacher.homeroomClass). */
export function findHomeroomTeacherForClass(
  cls: Pick<SchoolClass, 'classCode' | 'homeroomTeacherId'>,
  teachers: TeacherProfile[]
): TeacherProfile | null {
  if (cls.homeroomTeacherId) {
    const byId = teachers.find((t) => t.teacherId === cls.homeroomTeacherId);
    if (byId) return byId;
  }
  return teachers.find((t) => isTeacherHomeroomOf(t, cls.classCode)) ?? null;
}

function findTeacherByKhmerName(name: string, teachers: TeacherProfile[]): TeacherProfile | null {
  const target = normalizeKhmerTeacherName(name);
  if (!target) return null;

  const exact = teachers.find((t) => {
    const candidates = [
      t.fullName,
      t.khmerName,
      `${t.familyName ?? ''} ${t.givenName ?? ''}`,
    ].map(normalizeKhmerTeacherName);
    return candidates.includes(target);
  });
  if (exact) return exact;

  const targetNoSpace = target.replace(/\s+/g, '');
  return (
    teachers.find((t) => {
      const candidates = [
        t.fullName,
        t.khmerName,
        `${t.familyName ?? ''} ${t.givenName ?? ''}`,
      ].map((c) => normalizeKhmerTeacherName(c).replace(/\s+/g, ''));
      return candidates.includes(targetNoSpace);
    }) ?? null
  );
}

function resolveMatchingClassCode(targetCode: string, classes: SchoolClass[]): string {
  const upper = targetCode.trim().toUpperCase();
  const exact = classes.find((c) => c.classCode.trim().toUpperCase() === upper);
  if (exact) return exact.classCode;
  const variant = classes.find(
    (c) => c.classCode.trim().toUpperCase().replace(/\(CL\d+\)$/i, '') === upper
  );
  if (variant) return variant.classCode;
  return upper;
}

export interface HomeroomSyncResult {
  nextTeachers: TeacherProfile[];
  nextClasses: SchoolClass[];
  matchedCount: number;
  updatedTeacherCount: number;
  updatedClassCount: number;
  unmatchedTeachers: Array<{ classCode: string; teacherNameKm: string }>;
  unmatchedClasses: Array<{ classCode: string; teacherNameKm: string }>;
  conflictNotes: typeof HOMEROOM_CONFLICT_NOTES;
}

/**
 * Apply all 32 strictly 1-to-1 official បន្ទុកថ្នាក់ assignments across both Teachers and Classes.
 * Guarantees each teacher has at most 1 homeroomClass and each class has at most 1 homeroomTeacherId.
 */
export function applyOfficialHomeroomSync(
  teachers: TeacherProfile[],
  classes: SchoolClass[]
): HomeroomSyncResult {
  const homeroomByTeacherId = new Map<string, string>();
  const teacherIdByClassUpper = new Map<string, string>();
  const unmatchedTeachers: Array<{ classCode: string; teacherNameKm: string }> = [];
  const unmatchedClasses: Array<{ classCode: string; teacherNameKm: string }> = [];
  let matchedCount = 0;

  for (const row of OFFICIAL_HOMEROOM_ASSIGNMENTS) {
    const teacher = findTeacherByKhmerName(row.teacherNameKm, teachers);
    if (!teacher) {
      unmatchedTeachers.push({ classCode: row.classCode, teacherNameKm: row.teacherNameKm });
      continue;
    }

    const resolvedClassCode = resolveMatchingClassCode(row.classCode, classes);
    const classUpper = resolvedClassCode.trim().toUpperCase();

    // Enforce strict 1-to-1: skip if teacher or class is already assigned
    if (homeroomByTeacherId.has(teacher.teacherId) || teacherIdByClassUpper.has(classUpper)) {
      continue;
    }

    const classExists = classes.some((c) => c.classCode.trim().toUpperCase() === classUpper);
    if (!classExists) {
      unmatchedClasses.push({ classCode: row.classCode, teacherNameKm: row.teacherNameKm });
    }

    matchedCount++;
    homeroomByTeacherId.set(teacher.teacherId, resolvedClassCode);
    teacherIdByClassUpper.set(classUpper, teacher.teacherId);
  }

  let updatedTeacherCount = 0;
  const nextTeachers = teachers.map((t) => {
    const nextHomeroom = homeroomByTeacherId.get(t.teacherId) ?? '';
    if ((t.homeroomClass ?? '').trim() !== nextHomeroom) {
      updatedTeacherCount++;
    }
    return {
      ...t,
      homeroomClass: nextHomeroom,
    };
  });

  let updatedClassCount = 0;
  const nextClasses = classes.map((c) => {
    const upper = c.classCode.trim().toUpperCase();
    const baseUpper = upper.replace(/\(CL\d+\)$/i, '');
    const assignedTeacherId =
      teacherIdByClassUpper.get(upper) ?? teacherIdByClassUpper.get(baseUpper) ?? '';
    if ((c.homeroomTeacherId ?? '').trim() !== assignedTeacherId) {
      updatedClassCount++;
    }
    return {
      ...c,
      homeroomTeacherId: assignedTeacherId,
    };
  });

  return {
    nextTeachers,
    nextClasses,
    matchedCount,
    updatedTeacherCount,
    updatedClassCount,
    unmatchedTeachers,
    unmatchedClasses,
    conflictNotes: HOMEROOM_CONFLICT_NOTES,
  };
}

/**
 * Enforce strict 1-to-1 homeroomClass across teachers (if `priorityTeacherId` claims a class,
 * any other teacher previously holding that class is cleared).
 */
export function enforceOneToOneHomeroom(
  teachers: TeacherProfile[],
  priorityTeacherId?: string
): { nextTeachers: TeacherProfile[]; clearedTeachers: Array<{ teacherName: string; classCode: string }> } {
  const claimedClasses = new Map<string, string>(); // baseUpper -> teacherId
  const clearedTeachers: Array<{ teacherName: string; classCode: string }> = [];

  // Reserve priority teacher's class first
  if (priorityTeacherId) {
    const pt = teachers.find((t) => t.teacherId === priorityTeacherId);
    const single = normalizeSingleHomeroomClass(pt?.homeroomClass);
    if (pt && single) {
      claimedClasses.set(single.replace(/\(CL\d+\)$/i, ''), pt.teacherId);
    }
  }

  const nextTeachers = teachers.map((t) => {
    const single = normalizeSingleHomeroomClass(t.homeroomClass);
    if (!single) {
      return (t.homeroomClass ?? '').trim() === '' ? t : { ...t, homeroomClass: '' };
    }
    const baseKey = single.replace(/\(CL\d+\)$/i, '');
    const ownerId = claimedClasses.get(baseKey);
    if (ownerId && ownerId !== t.teacherId) {
      clearedTeachers.push({
        teacherName: t.fullName || t.khmerName || t.teacherId,
        classCode: single,
      });
      return { ...t, homeroomClass: '' };
    }
    claimedClasses.set(baseKey, t.teacherId);
    return t.homeroomClass === single ? t : { ...t, homeroomClass: single };
  });

  return { nextTeachers, clearedTeachers };
}

/**
 * Bidirectional 1-to-1 sync helper: rebuild `classes[].homeroomTeacherId` from teachers'
 * single `homeroomClass` values so both tabs stay strictly 1-to-1 consistent.
 */
export function syncClassesHomeroomFromTeachers(
  teachers: TeacherProfile[],
  classes: SchoolClass[]
): { nextClasses: SchoolClass[]; changedCount: number } {
  const teacherByClassBase = new Map<string, string>();
  for (const t of teachers) {
    const cc = normalizeSingleHomeroomClass(t.homeroomClass);
    if (!cc) continue;
    const baseKey = cc.replace(/\(CL\d+\)$/i, '');
    if (!teacherByClassBase.has(baseKey)) {
      teacherByClassBase.set(baseKey, t.teacherId);
    }
  }

  let changedCount = 0;
  const nextClasses = classes.map((c) => {
    const baseUpper = c.classCode.trim().toUpperCase().replace(/\(CL\d+\)$/i, '');
    const matchedId = teacherByClassBase.get(baseUpper) ?? '';
    if ((c.homeroomTeacherId ?? '').trim() !== matchedId) {
      changedCount++;
    }
    return { ...c, homeroomTeacherId: matchedId };
  });

  return { nextClasses, changedCount };
}

/** Seed strictly 1-to-1 homeroomClass onto a fresh teacher roster. */
export function applyOfficialHomeroomsToRoster(teachers: TeacherProfile[]): TeacherProfile[] {
  const homeroomByTeacherId = new Map<string, string>();
  const usedClasses = new Set<string>();
  for (const row of OFFICIAL_HOMEROOM_ASSIGNMENTS) {
    const teacher = findTeacherByKhmerName(row.teacherNameKm, teachers);
    if (!teacher) continue;
    const key = row.classCode.trim().toUpperCase();
    if (homeroomByTeacherId.has(teacher.teacherId) || usedClasses.has(key)) continue;
    homeroomByTeacherId.set(teacher.teacherId, row.classCode);
    usedClasses.add(key);
  }
  return teachers.map((t) => {
    const assigned = homeroomByTeacherId.get(t.teacherId);
    return assigned ? { ...t, homeroomClass: assigned } : { ...t, homeroomClass: '' };
  });
}
