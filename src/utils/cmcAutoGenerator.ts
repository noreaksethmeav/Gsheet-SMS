import { EXAM_TERMS } from '../constants/moeys';
import type { CmcMember } from '../types/committees';
import type { SchoolClass, SchoolDatabase, Student, TeacherProfile } from '../types/school';
import { DEFAULT_EXAM_FILTERS, computeCohortAnalytics } from './analytics';
import { isTeacherHomeroomOf } from './homeroomAssignments';

export interface CmcAutoGeneratePlan {
  newMembers: CmcMember[];
  generatedClasses: string[];
  skippedClasses: string[];
  termUsedByClass: Record<string, string>;
  classesWithoutScores: string[];
  classesWithoutGuardians: string[];
  classesWithoutTeachers: string[];
}

const NON_AGGREGATE_TERMS_DESC = [...EXAM_TERMS]
  .filter((t) => !t.isAggregate)
  .reverse();

function findTeacherForClass(cls: SchoolClass, teachers: TeacherProfile[]): TeacherProfile | null {
  const code = cls.classCode.trim().toUpperCase();
  const active = teachers.filter((t) => t.status !== 'inactive');
  const pool = active.length > 0 ? active : teachers;

  // 1. Homeroom teacher first (by class.homeroomTeacherId or teacher.homeroomClass)
  if (cls.homeroomTeacherId) {
    const byId = pool.find((t) => t.teacherId === cls.homeroomTeacherId);
    if (byId) return byId;
  }
  const byHomeClass = pool.find((t) => isTeacherHomeroomOf(t, code));
  if (byHomeClass) return byHomeClass;

  // 2. Teacher assigned to teach this class
  const classTeachers = pool.filter((t) => {
    const inList = (t.teachingClasses ?? []).some((c) => c.trim().toUpperCase() === code);
    if (inList) return true;
    if (t.subjectClassMap) {
      return Object.values(t.subjectClassMap).some((list) =>
        list.some((c) => c.trim().toUpperCase() === code)
      );
    }
    return false;
  });
  if (classTeachers.length > 0) {
    // Deterministic pick per class using simple hash so re-previewing stays stable
    const idx = Math.abs(
      code.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7)
    ) % classTeachers.length;
    return classTeachers[idx];
  }

  // 3. Fallback to any active teacher
  if (pool.length > 0) {
    const idx = Math.abs(
      code.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 13)
    ) % pool.length;
    return pool[idx];
  }

  return null;
}

function pickRandomGuardian(
  classStudents: Student[],
  allStudents: Student[],
  usedNames: Set<string>
): { name: string; phone: string } | null {
  const fromList = (list: Student[]) =>
    list
      .map((s) => ({
        name: (s.guardianName ?? '').trim(),
        phone: (s.guardianPhone || s.phone || '').trim(),
      }))
      .filter((g) => g.name.length > 0);

  let candidates = fromList(classStudents);
  if (candidates.length === 0) {
    candidates = fromList(allStudents);
  }
  if (candidates.length === 0) return null;

  const unused = candidates.filter((c) => !usedNames.has(c.name));
  const pool = unused.length > 0 ? unused : candidates;
  const picked = pool[Math.floor(Math.random() * pool.length)];
  usedNames.add(picked.name);
  return picked;
}

function findLatestTermAndTopStudents(
  db: SchoolDatabase,
  cls: SchoolClass,
  classStudents: Student[],
  classScoresStudentIds: Map<string, Set<string>>
): { termLabelKm: string | null; topStudents: Student[] } {
  const activeStudents = classStudents.filter((s) => s.status === 'ACTIVE');
  const pool = activeStudents.length > 0 ? activeStudents : classStudents;
  const studentIdSet = new Set(pool.map((s) => s.studentId.toUpperCase()));

  // Find latest chronological non-aggregate term with at least 1 score for this class
  for (const term of NON_AGGREGATE_TERMS_DESC) {
    const scoredInTerm = classScoresStudentIds.get(term.id);
    if (!scoredInTerm) continue;
    let hasClassScore = false;
    for (const sid of studentIdSet) {
      if (scoredInTerm.has(sid)) {
        hasClassScore = true;
        break;
      }
    }
    if (!hasClassScore) continue;

    const analytics = computeCohortAnalytics({
      authorizedClasses: [cls],
      students: pool,
      subjects: db.subjects,
      curriculum: db.curriculum,
      scores: db.scores,
      academicYear: db.config.activeAcademicYear,
      filters: {
        ...DEFAULT_EXAM_FILTERS,
        gradeFilter: cls.grade,
        classSelection: cls.classCode,
        termId: term.id,
      },
    });

    const ranked = [...analytics.filteredRows]
      .sort((a, b) => {
        if (a.activeRank !== null && b.activeRank !== null) {
          return a.activeRank - b.activeRank;
        }
        if (a.activeRank !== null) return -1;
        if (b.activeRank !== null) return 1;
        const avgA = a.average ?? -1;
        const avgB = b.average ?? -1;
        if (avgB !== avgA) return avgB - avgA;
        return (a.student.khmerName || a.student.studentId).localeCompare(
          b.student.khmerName || b.student.studentId,
          'km'
        );
      })
      .slice(0, 6)
      .map((r) => r.student);

    if (ranked.length > 0) {
      return { termLabelKm: term.labelKm, topStudents: ranked };
    }
  }

  // Fallback when no exam scores exist yet for this class
  const fallback = [...pool]
    .sort((a, b) =>
      (a.khmerName || a.englishName || a.studentId).localeCompare(
        b.khmerName || b.englishName || b.studentId,
        'km'
      )
    )
    .slice(0, 6);

  return { termLabelKm: null, topStudents: fallback };
}

/**
 * Auto-generate គ.គ.ថ committees using confirmed rules:
 * - Skip classes that already have members
 * - ប្រធាន គ.គ.ថ: homeroom teacher first, then class teacher
 * - ប្រធានកិត្តិយស: random parent name from class guardians (fallback school-wide)
 * - 6 top-scoring students from latest exam term with scores:
 *   - Ranks 1–2 -> អនុប្រធាន (១) & (២)
 *   - Ranks 3–6 -> សមាជិក (១)–(៤) (ទី1 for 1–2, ទី2 for 3–4)
 */
export function buildCmcAutoGeneratePlan(
  db: SchoolDatabase,
  existingMembers: CmcMember[],
  targetClassCodes?: string[]
): CmcAutoGeneratePlan {
  const existingByClass = new Set(
    existingMembers.map((m) => m.classCode.trim().toUpperCase())
  );

  // Pre-index which studentIds have scores in each term (O(scores) once!)
  const scoredIdsByTerm = new Map<string, Set<string>>();
  for (const sc of db.scores) {
    if (sc.score === null || sc.score === undefined) continue;
    let set = scoredIdsByTerm.get(sc.termId);
    if (!set) {
      set = new Set<string>();
      scoredIdsByTerm.set(sc.termId, set);
    }
    set.add(sc.studentId.toUpperCase());
  }

  const studentsByClass = new Map<string, Student[]>();
  for (const st of db.students) {
    const code = st.classCode.trim().toUpperCase();
    const list = studentsByClass.get(code) ?? [];
    list.push(st);
    studentsByClass.set(code, list);
  }

  const filterSet = targetClassCodes
    ? new Set(targetClassCodes.map((c) => c.trim().toUpperCase()))
    : null;

  const targetClasses = [...db.classes]
    .filter((c) => !filterSet || filterSet.has(c.classCode.trim().toUpperCase()))
    .sort((a, b) => a.classCode.localeCompare(b.classCode, undefined, { numeric: true }));

  const newMembers: CmcMember[] = [];
  const generatedClasses: string[] = [];
  const skippedClasses: string[] = [];
  const termUsedByClass: Record<string, string> = {};
  const classesWithoutScores: string[] = [];
  const classesWithoutGuardians: string[] = [];
  const classesWithoutTeachers: string[] = [];
  const usedGuardianNames = new Set<string>();

  const ts = Date.now();

  for (const cls of targetClasses) {
    const code = cls.classCode.trim().toUpperCase();
    if (existingByClass.has(code)) {
      skippedClasses.push(cls.classCode);
      continue;
    }

    generatedClasses.push(cls.classCode);
    const classStudents = studentsByClass.get(code) ?? [];

    // 1. ប្រធាន គ.គ.ថ (Teacher)
    const teacher = findTeacherForClass(cls, db.teachers);
    if (teacher) {
      newMembers.push({
        id: `cmc-auto-${code}-chair-${ts}`,
        classCode: code,
        role: 'CHAIR',
        fullName: (teacher.fullName || teacher.khmerName || teacher.teacherId).trim(),
        gender: teacher.gender === 'F' ? 'F' : 'M',
        category: 'TEACHER',
        subViceChair: '',
        phone: (teacher.phone ?? '').trim(),
        duties: 'ដឹកនាំ និងសម្របសម្រួលសកម្មភាព គ.គ.ថ',
        linkedTeacherId: teacher.teacherId,
      });
    } else {
      classesWithoutTeachers.push(cls.classCode);
    }

    // 2. ប្រធានកិត្តិយស (Random parent name)
    const guardian = pickRandomGuardian(classStudents, db.students, usedGuardianNames);
    if (guardian) {
      newMembers.push({
        id: `cmc-auto-${code}-hon-${ts}`,
        classCode: code,
        role: 'HONORARY_CHAIR',
        fullName: guardian.name,
        gender: 'M',
        category: 'PARENT',
        subViceChair: '',
        phone: guardian.phone,
        duties: 'ផ្តល់ប្រឹក្សា និងគាំទ្រថ្នាក់រៀន',
      });
    } else {
      classesWithoutGuardians.push(cls.classCode);
    }

    // 3. Top 6 students from latest scored exam term -> 2 Vice Chairs + 4 Members
    const { termLabelKm, topStudents } = findLatestTermAndTopStudents(
      db,
      cls,
      classStudents,
      scoredIdsByTerm
    );
    if (termLabelKm) {
      termUsedByClass[cls.classCode] = termLabelKm;
    } else {
      classesWithoutScores.push(cls.classCode);
    }

    topStudents.forEach((st, idx) => {
      const displayName = (st.khmerName || st.englishName || st.studentId).trim();
      const phone = (st.guardianPhone || st.phone || '').trim();
      if (idx < 2) {
        newMembers.push({
          id: `cmc-auto-${code}-vc${idx + 1}-${ts}`,
          classCode: code,
          role: 'VICE_CHAIR',
          slotOrder: idx + 1,
          fullName: displayName,
          gender: st.gender === 'F' ? 'F' : 'M',
          category: 'STUDENT',
          subViceChair: '',
          phone,
          duties: idx === 0 ? 'ជួយសម្របសម្រួលការងារសិក្សា និងវិន័យ' : 'ជួយសម្របសម្រួលអនាម័យ និងសកម្មភាពថ្នាក់',
          linkedStudentId: st.studentId,
        });
      } else {
        const memberIdx = idx - 1; // 1..4
        newMembers.push({
          id: `cmc-auto-${code}-m${memberIdx}-${ts}`,
          classCode: code,
          role: 'MEMBER',
          slotOrder: memberIdx,
          fullName: displayName,
          gender: st.gender === 'F' ? 'F' : 'M',
          category: 'STUDENT',
          subViceChair: memberIdx <= 2 ? 'ទី1' : 'ទី2',
          phone,
          duties: 'តាមដានវត្តមាន និងសហការការងារថ្នាក់',
          linkedStudentId: st.studentId,
        });
      }
    });
  }

  return {
    newMembers,
    generatedClasses,
    skippedClasses,
    termUsedByClass,
    classesWithoutScores,
    classesWithoutGuardians,
    classesWithoutTeachers,
  };
}
