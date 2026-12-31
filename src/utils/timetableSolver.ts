import { DAYS_OF_WEEK, PERIOD_META } from '../constants/moeys';
import { getClassCurriculum } from './analytics';
import {
  findLinkedAccountsForTeacher,
  normalizeClassCode,
  normalizeClassList,
  normalizeSubjectClassMap,
  normalizeSubjectCode,
} from './teacherSync';
import type {
  CurriculumProfile,
  DailyComplianceEntry,
  DayOfWeek,
  FeasibilityAudit,
  FeasibilityIssue,
  PeriodCode,
  SchoolClass,
  SchoolConfig,
  SubjectDef,
  TeacherProfile,
  TimetableRunResult,
  TimetableSlot,
  UserAccountRecord,
} from '../types/school';

const HEAVY_SUBJECTS = new Set(['khmer', 'math', 'physics', 'chemistry', 'biology']);
const AFTERNOON_PREFERRED_SUBJECTS = new Set(['pe', 'art', 'home_ec', 'agriculture', 'ict']);
const AFTERNOON_OK_SUBJECTS = new Set([
  'history',
  'geography',
  'morals',
  'earth',
  'economics',
  'english',
]);

/** School daily & weekly hour policy */
export const WEEKDAY_MIN_HOURS = 4;
export const WEEKDAY_MAX_HOURS = 6;
export const SATURDAY_MIN_HOURS = 3;
export const SATURDAY_MAX_HOURS = 4;
export const WEEKLY_MIN_TARGET = WEEKDAY_MIN_HOURS * 5 + SATURDAY_MIN_HOURS; // 23h
export const WEEKLY_MAX_TARGET = WEEKDAY_MAX_HOURS * 5 + SATURDAY_MAX_HOURS; // 34h

export function getDailyMinHours(day: DayOfWeek): number {
  return day === 'Sat' ? SATURDAY_MIN_HOURS : WEEKDAY_MIN_HOURS;
}

export function getDailyMaxHours(day: DayOfWeek): number {
  return day === 'Sat' ? SATURDAY_MAX_HOURS : WEEKDAY_MAX_HOURS;
}

/**
 * Saturday policy: Morning M1–M4 ONLY (07:00–11:00).
 * Saturday M5 and afternoon periods (A1–A2) are permanently closed.
 */
export function isPeriodClosedOnDay(day: DayOfWeek, period: PeriodCode): boolean {
  if (day !== 'Sat') return false;
  return period === 'M5' || PERIOD_META[period].shift === 'PM';
}

/** Get ordered period codes for a shift respecting morningPeriods config (official 4 = 07:00–11:00) */
export function getPeriodsForShift(
  shift: 'AM' | 'PM' | 'BOTH',
  morningPeriods: 4 | 5
): PeriodCode[] {
  const am: PeriodCode[] = morningPeriods === 5 ? ['M1', 'M2', 'M3', 'M4', 'M5'] : ['M1', 'M2', 'M3', 'M4'];
  const pm: PeriodCode[] = ['A1', 'A2', 'A3'];
  if (shift === 'AM') return am;
  if (shift === 'PM') return pm;
  return [...am, ...pm];
}

/** Open weekly slot count for a shift (Sat locked to M1–M4; PM = A1–A3 where A3 is last resort) */
export function getShiftWeeklyCapacity(shift: 'AM' | 'PM' | 'BOTH', morningPeriods: 4 | 5): number {
  const amWeekday = morningPeriods * 5; // Mon–Fri AM
  const amSaturday = Math.min(morningPeriods, 4); // Sat M1–M4 only
  const pmWeekday = 3 * 5; // Mon–Fri PM (14:00–17:00, A3 last resort; Sat PM closed)
  if (shift === 'AM') return amWeekday + amSaturday;
  if (shift === 'PM') return pmWeekday;
  return amWeekday + amSaturday + pmWeekday;
}

/**
 * In this 2-shift school (AM 07:00–11:00 + PM 14:00–17:00), classes saved as legacy 'AM'
 * (only 24h/wk open) automatically open Afternoon A1–A3 when their weekly curriculum exceeds AM capacity.
 */
export function getEffectiveClassShift(
  cls: Pick<SchoolClass, 'shift'>,
  demandHours: number,
  morningPeriods: 4 | 5
): 'AM' | 'PM' | 'BOTH' {
  if (cls.shift === 'AM' && demandHours > getShiftWeeklyCapacity('AM', morningPeriods)) {
    return 'BOTH';
  }
  return cls.shift;
}

/** Return allowed consecutive period pair for a 2h block (never crossing lunch!) */
function getNextPeriodInSameShift(p: PeriodCode, morningPeriods: 4 | 5): PeriodCode | null {
  const orderAM: PeriodCode[] =
    morningPeriods === 5 ? ['M1', 'M2', 'M3', 'M4', 'M5'] : ['M1', 'M2', 'M3', 'M4'];
  const idxAM = orderAM.indexOf(p);
  if (idxAM >= 0 && idxAM < orderAM.length - 1) return orderAM[idxAM + 1];
  if (p === 'A1') return 'A2';
  if (p === 'A2') return 'A3';
  return null;
}

/**
 * Legacy CSV/Sheet imports omitted 'Sat'; treat the exact 5-day default (Mon–Fri)
 * as including Saturday M1–M4 while preserving any intentional custom working-day patterns.
 */
function getEffectiveTeacherWorkingDays(teacher: TeacherProfile): DayOfWeek[] {
  const days = teacher.workingDays ?? [];
  if (days.length === 0) return [...DAYS_OF_WEEK];
  const isLegacyMonFri =
    days.length === 5 &&
    !days.includes('Sat') &&
    (['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as DayOfWeek[]).every((d) => days.includes(d));
  return isLegacyMonFri ? [...DAYS_OF_WEEK] : days;
}

export function getCoveredPeriods(
  slot: { period: PeriodCode; duration: 1 | 2 },
  morningPeriods: 4 | 5
): PeriodCode[] {
  if (slot.duration === 1) return [slot.period];
  const next = getNextPeriodInSameShift(slot.period, morningPeriods);
  return next ? [slot.period, next] : [slot.period];
}

function splitHoursToBlocks(hours: number): Array<1 | 2> {
  const blocks: Array<1 | 2> = [];
  let rem = hours;
  while (rem >= 2) {
    blocks.push(2);
    rem -= 2;
  }
  if (rem === 1) blocks.push(1);
  return blocks;
}

/**
 * Reconcile active Teachers, linked User Accounts, and active Classes into a single
 * authoritative (classCode|subjectCode) -> TeacherProfile map.
 * Supports multi-subject teachers via subjectClassMap and ignores inactive teachers.
 */
export function buildEffectiveTeacherLookup(params: {
  classes: SchoolClass[];
  subjects: SubjectDef[];
  teachers: TeacherProfile[];
  accounts?: UserAccountRecord[];
}): {
  teacherLookup: Map<string, TeacherProfile>;
  teacherPairs: Map<string, Array<{ classCode: string; subjectCode: string }>>;
  activeTeachers: TeacherProfile[];
  syncedPairsCount: number;
} {
  const { classes, subjects, teachers, accounts = [] } = params;
  const activeClassCodes = new Set(
    classes.filter((c) => c.status === 'ACTIVE').map((c) => normalizeClassCode(c.classCode))
  );
  const activeTeachers = teachers.filter((t) => t.status !== 'inactive');
  const teacherLookup = new Map<string, TeacherProfile>();
  const teacherPairs = new Map<string, Array<{ classCode: string; subjectCode: string }>>();
  let syncedPairsCount = 0;

  for (const teacher of activeTeachers) {
    const { activeAccount, preAuthAccount } =
      accounts.length > 0
        ? findLinkedAccountsForTeacher(teacher, accounts)
        : { activeAccount: null, preAuthAccount: null };
    const linked = activeAccount ?? preAuthAccount;

    // Build effective subject -> classCodes map by merging TeacherProfile + linked Account
    const tMap = normalizeSubjectClassMap(teacher.subjectClassMap, subjects, activeClassCodes);
    const aMap = normalizeSubjectClassMap(linked?.subjectClassMap, subjects, activeClassCodes);
    const mergedMap = new Map<string, Set<string>>();

    const addPair = (subRaw: string, classRaw: string) => {
      const subCode = normalizeSubjectCode(subRaw, subjects);
      const classCode = normalizeClassCode(classRaw);
      if (!subCode || !classCode || !activeClassCodes.has(classCode)) return;
      if (!mergedMap.has(subCode)) mergedMap.set(subCode, new Set());
      mergedMap.get(subCode)!.add(classCode);
    };

    for (const [subCode, clsList] of Object.entries(tMap)) {
      for (const c of clsList) addPair(subCode, c);
    }
    for (const [subCode, clsList] of Object.entries(aMap)) {
      for (const c of clsList) addPair(subCode, c);
    }

    // Legacy single-subject fallback (and account fallback if teacher.teachingClasses empty)
    const fallbackClasses = normalizeClassList(
      teacher.teachingClasses.length > 0
        ? teacher.teachingClasses
        : linked?.assignedClasses ?? [],
      activeClassCodes
    );
    const fallbackSubjects = Array.from(
      new Set(
        [
          ...(teacher.subject ? [teacher.subject] : []),
          ...(Object.keys(tMap).length === 0 && linked?.assignedSubjects?.length
            ? linked.assignedSubjects
            : []),
          ...(Object.keys(tMap).length === 0 && linked?.assignedSubject
            ? [linked.assignedSubject]
            : []),
        ]
          .map((s) => normalizeSubjectCode(s, subjects))
          .filter(Boolean)
      )
    );

    if (mergedMap.size === 0 && fallbackClasses.length > 0 && fallbackSubjects.length > 0) {
      // Only map fallback subjects safely to classes if teacher has no explicit subjectClassMap
      for (const subCode of fallbackSubjects) {
        for (const c of fallbackClasses) addPair(subCode, c);
      }
    } else if (fallbackSubjects.length === 1 && fallbackClasses.length > 0) {
      // Keep teacher.teachingClasses synced even when a partial subjectClassMap exists for a single subject
      for (const c of fallbackClasses) addPair(fallbackSubjects[0], c);
    }

    const pairsForTeacher: Array<{ classCode: string; subjectCode: string }> = [];
    for (const [subjectCode, clsSet] of mergedMap.entries()) {
      const sortedClasses = Array.from(clsSet).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      );
      for (const classCode of sortedClasses) {
        pairsForTeacher.push({ classCode, subjectCode });
        const key = `${classCode}|${subjectCode}`;
        if (!teacherLookup.has(key)) {
          teacherLookup.set(key, teacher);
          syncedPairsCount++;
        }
      }
    }
    teacherPairs.set(teacher.teacherId, pairsForTeacher);
  }

  return { teacherLookup, teacherPairs, activeTeachers, syncedPairsCount };
}

/** Resolve effective curriculum hours for a class honoring CL1/CL2/CL3 overrides */
function getEffectiveClassSubjects(
  cls: SchoolClass,
  curriculum: CurriculumProfile[],
  subjects: SubjectDef[],
  config: SchoolConfig
): Array<{ subject: SubjectDef; weeklyHours: number }> {
  return getClassCurriculum(cls, curriculum, subjects)
    .filter((item) => {
      if (item.weeklyHours <= 0) return false;
      if (config.restrictIctToHighSchool && item.subject.code === 'ict' && cls.grade < 10) {
        return false;
      }
      return true;
    })
    .map((item) => ({ subject: item.subject, weeklyHours: item.weeklyHours }));
}

interface WorkloadBlock {
  id: string;
  classCode: string;
  grade: number;
  classShift: 'AM' | 'PM' | 'BOTH';
  subjectCode: string;
  teacherId: string;
  requiresLab: boolean;
  duration: 1 | 2;
  homeroomId: string;
}

function buildWorkloads(params: {
  classes: SchoolClass[];
  subjects: SubjectDef[];
  curriculum: CurriculumProfile[];
  teachers: TeacherProfile[];
  accounts?: UserAccountRecord[];
  config: SchoolConfig;
  existingPinned: TimetableSlot[];
}): {
  blocks: WorkloadBlock[];
  unassignedWarnings: FeasibilityIssue[];
  activeTeacherCount: number;
  syncedPairsCount: number;
  teacherPairs: Map<string, Array<{ classCode: string; subjectCode: string }>>;
  activeTeachers: TeacherProfile[];
} {
  const { classes, subjects, curriculum, teachers, accounts, config, existingPinned } = params;
  const activeClasses = classes.filter((c) => c.status === 'ACTIVE');

  // Disambiguate homeroom IDs when 2+ active classes share the same roomName label in Sheets
  // (prevents a shared building/floor name from deadlocking a class's Khmer/Math homeroom slots!).
  const roomCounts = new Map<string, number>();
  for (const c of activeClasses) {
    const raw = (c.roomName || '').trim();
    if (raw) roomCounts.set(raw, (roomCounts.get(raw) ?? 0) + 1);
  }
  const homeroomIdFor = (c: SchoolClass): string => {
    const raw = (c.roomName || '').trim();
    if (!raw) return `RM-${c.classCode}`;
    if ((roomCounts.get(raw) ?? 0) > 1) return `${raw}·${c.classCode}`;
    return raw;
  };

  const { teacherLookup, teacherPairs, activeTeachers, syncedPairsCount } =
    buildEffectiveTeacherLookup({ classes, subjects, teachers, accounts });

  // Track already-pinned hours per class|subject
  const pinnedHours = new Map<string, number>();
  for (const sl of existingPinned) {
    const k = `${normalizeClassCode(sl.classCode)}|${normalizeSubjectCode(sl.subjectCode, subjects)}`;
    pinnedHours.set(k, (pinnedHours.get(k) ?? 0) + sl.duration);
  }

  const blocks: WorkloadBlock[] = [];
  const unassignedWarnings: FeasibilityIssue[] = [];

  for (const cls of activeClasses) {
    const cc = normalizeClassCode(cls.classCode);
    const profs = getEffectiveClassSubjects(cls, curriculum, subjects, config);
    const demandHours = profs.reduce((sum, item) => sum + item.weeklyHours, 0);
    const effShift = getEffectiveClassShift(cls, demandHours, config.morningPeriods);

    for (const { subject: sub, weeklyHours } of profs) {
      const key = `${cc}|${sub.code}`;
      const teacher = teacherLookup.get(key);
      if (!teacher) {
        unassignedWarnings.push({
          id: `unassigned-${key}`,
          severity: 'warning',
          category: 'CURRICULUM',
          code: 'UNASSIGNED_SINGLE',
          params: {
            classCode: cls.classCode,
            subject: sub.englishName,
            hours: weeklyHours,
            grade: cls.grade,
          },
          title: `No teacher assigned for ${cls.classCode} — ${sub.englishName}`,
          detail: `${weeklyHours}h/week required by Grade ${cls.grade} ${cls.track} profile, but no active teacher/account lists this class & subject.`,
          suggestion: 'Assign a teacher in Teachers & Staff (auto-syncs with Accounts).',
          affectedId: cls.classCode,
        });
        continue;
      }
      if (teacher.manualLock) continue; // manual-locked teacher slots are immovable

      const alreadyPinned = pinnedHours.get(key) ?? 0;
      const remaining = Math.max(0, weeklyHours - alreadyPinned);
      if (remaining === 0) continue;

      const chunks = splitHoursToBlocks(remaining);
      chunks.forEach((dur, idx) => {
        const needsLab = sub.requiresLab && !config.allowIctTheoryInHomeroom;
        blocks.push({
          id: `${cls.classCode}-${sub.code}-${idx}`,
          classCode: cls.classCode,
          grade: cls.grade,
          classShift: effShift,
          subjectCode: sub.code,
          teacherId: teacher.teacherId,
          requiresLab: needsLab,
          duration: dur,
          homeroomId: homeroomIdFor(cls),
        });
      });
    }
  }

  return {
    blocks,
    unassignedWarnings,
    activeTeacherCount: activeTeachers.length,
    syncedPairsCount,
    teacherPairs,
    activeTeachers,
  };
}

/**
 * Compute per-class daily hours and flag days outside policy:
 * Mon–Fri: 4–6h, Saturday: 3–4h.
 */
export function computeClassDailyCompliance(
  classes: SchoolClass[],
  slots: TimetableSlot[]
): DailyComplianceEntry[] {
  const activeClasses = classes
    .filter((c) => c.status === 'ACTIVE')
    .sort((a, b) => {
      if (a.grade !== b.grade) return a.grade - b.grade;
      return a.classCode.localeCompare(b.classCode, undefined, { numeric: true });
    });

  const byClass = new Map<string, Record<DayOfWeek, number>>();
  for (const c of activeClasses) {
    byClass.set(c.classCode, { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0 });
  }
  for (const sl of slots) {
    const rec = byClass.get(sl.classCode);
    if (rec && sl.day in rec) {
      rec[sl.day] += sl.duration;
    }
  }

  return activeClasses.map((cls) => {
    const days = byClass.get(cls.classCode)!;
    const underDays: DayOfWeek[] = [];
    const overDays: DayOfWeek[] = [];
    let weeklyTotal = 0;

    for (const d of DAYS_OF_WEEK) {
      const h = days[d];
      weeklyTotal += h;
      const minH = getDailyMinHours(d);
      const maxH = getDailyMaxHours(d);
      if (h > maxH) overDays.push(d);
      else if (h < minH) underDays.push(d);
    }

    return {
      classCode: cls.classCode,
      grade: cls.grade,
      days,
      weeklyTotal,
      underDays,
      overDays,
    };
  });
}

/**
 * STAGE 1: Pre-Schedule Feasibility Audit (Requirement Guard)
 * Checks:
 * - Shift Capacity (Sat locked to M1–M4 only)
 * - Weekly Curriculum Target (23–34h/week deficit/surplus)
 * - Computer Lab Bottleneck
 * - Teacher Working-Day & Weekly Cap Conflicts (multi-subject synced!)
 * - Pinned Saturday/daily violations
 */
export function runFeasibilityAudit(params: {
  classes: SchoolClass[];
  subjects: SubjectDef[];
  curriculum: CurriculumProfile[];
  teachers: TeacherProfile[];
  accounts?: UserAccountRecord[];
  config: SchoolConfig;
  existingPinned: TimetableSlot[];
}): FeasibilityAudit {
  const { classes, subjects, curriculum, teachers, accounts, config, existingPinned } = params;
  const activeClasses = classes.filter((c) => c.status === 'ACTIVE');
  const classMap = new Map(activeClasses.map((c) => [c.classCode, c]));
  const issues: FeasibilityIssue[] = [];

  let weeklyDeficitCount = 0;
  let weeklySurplusCount = 0;

  // 1. Class Shift Capacity + Weekly Curriculum Target (23–34h)
  const classLoads = activeClasses.map((cls) => {
    const effSubs = getEffectiveClassSubjects(cls, curriculum, subjects, config);
    const demandHours = effSubs.reduce((sum, item) => sum + item.weeklyHours, 0);
    const effShift = getEffectiveClassShift(cls, demandHours, config.morningPeriods);
    const supplyHours = getShiftWeeklyCapacity(effShift, config.morningPeriods);
    const effectiveMaxHours = Math.min(supplyHours, WEEKLY_MAX_TARGET);
    const overloaded = demandHours > supplyHours;

    let weeklyStatus: 'ok' | 'deficit' | 'surplus' = 'ok';
    let weeklyDiff = 0;

    if (overloaded) {
      issues.push({
        id: `cap-${cls.classCode}`,
        severity: 'error',
        category: 'SHIFT_CAPACITY',
        code: 'SHIFT_CAPACITY',
        params: {
          classCode: cls.classCode,
          demand: demandHours,
          supply: supplyHours,
          shift: cls.shift,
          morningPeriods: config.morningPeriods,
        },
        title: `${cls.classCode} shift capacity deficit (${demandHours}h > ${supplyHours}h)`,
        detail: `${cls.shift} shift with ${config.morningPeriods} weekday morning periods (Sat M1–M4) provides ${supplyHours} open hours/week.`,
        suggestion:
          config.morningPeriods === 4
            ? 'Switch Morning shift to 5 periods/day (29h/wk), change class to BOTH shifts, or trim subject hours.'
            : 'Change class shift to BOTH (39h open / 34h capped) or reduce weekly subject hours in Curriculum Profiles.',
        affectedId: cls.classCode,
      });
    }

    if (demandHours > WEEKLY_MAX_TARGET) {
      weeklyStatus = 'surplus';
      weeklyDiff = demandHours - WEEKLY_MAX_TARGET;
      weeklySurplusCount++;
      issues.push({
        id: `surplus-${cls.classCode}`,
        severity: 'error',
        category: 'CURRICULUM',
        code: 'WEEKLY_SURPLUS',
        params: {
          classCode: cls.classCode,
          demand: demandHours,
          diff: weeklyDiff,
          max: effectiveMaxHours,
        },
        title: `${cls.classCode} exceeds weekly max (${demandHours}h > 34h · +${weeklyDiff}h surplus)`,
        detail: 'Daily policy caps classes at 6h Mon–Fri and 4h Saturday (max 34h/week).',
        suggestion: `Reduce ${weeklyDiff}h/week in Curriculum Profiles for ${cls.classCode}.`,
        affectedId: cls.classCode,
      });
    } else if (demandHours < WEEKLY_MIN_TARGET) {
      weeklyStatus = 'deficit';
      weeklyDiff = WEEKLY_MIN_TARGET - demandHours;
      weeklyDeficitCount++;
      issues.push({
        id: `deficit-${cls.classCode}`,
        severity: 'warning',
        category: 'CURRICULUM',
        code: 'WEEKLY_DEFICIT',
        params: {
          classCode: cls.classCode,
          demand: demandHours,
          diff: weeklyDiff,
        },
        title: `${cls.classCode} below weekly target (${demandHours}h < 23h · -${weeklyDiff}h deficit)`,
        detail: 'To reach 4–6h Mon–Fri and 3–4h Saturday, each class needs at least 23h/week.',
        suggestion: `Add ${weeklyDiff}h/week in Curriculum Profiles for Grade ${cls.grade} ${cls.track}.`,
        affectedId: cls.classCode,
      });
    }

    return {
      classCode: cls.classCode,
      grade: cls.grade,
      track: cls.track,
      shift: effShift,
      demandHours,
      supplyHours,
      overloaded,
      weeklyStatus,
      weeklyDiff,
    };
  });

  // 2. Computer Lab Bottleneck (Sat locked to M1–M4)
  const labHoursPerRoom = getShiftWeeklyCapacity('BOTH', config.morningPeriods);
  const totalLabHoursSupply = config.labRooms.length * labHoursPerRoom;
  let totalLabHoursDemand = 0;
  for (const cls of activeClasses) {
    const effSubs = getEffectiveClassSubjects(cls, curriculum, subjects, config);
    for (const { subject: sub, weeklyHours } of effSubs) {
      if (!sub.requiresLab) continue;
      if (config.allowIctTheoryInHomeroom) continue;
      totalLabHoursDemand += weeklyHours;
    }
  }
  if (totalLabHoursDemand > totalLabHoursSupply) {
    issues.push({
      id: 'lab-bottleneck',
      severity: 'error',
      category: 'LAB_CAPACITY',
      code: 'LAB_CAPACITY',
      params: {
        demand: totalLabHoursDemand,
        supply: totalLabHoursSupply,
        labs: config.labRooms.length,
        perRoom: labHoursPerRoom,
      },
      title: `Computer Lab bottleneck (${totalLabHoursDemand}h needed > ${totalLabHoursSupply}h available)`,
      detail: `${config.labRooms.length} lab(s) × ${labHoursPerRoom} open hrs/week (Sat M1–M4) = ${totalLabHoursSupply} lab-hours max.`,
      suggestion:
        'Enable "ICT High School Only", add a 3rd Computer Lab (LAB_3), or allow ICT theory in Homerooms.',
    });
  }

  // 3. Build unified multi-subject teacher/account/class sync
  const {
    unassignedWarnings,
    activeTeacherCount,
    syncedPairsCount,
    teacherPairs,
    activeTeachers,
  } = buildWorkloads({
    classes,
    subjects,
    curriculum,
    teachers,
    accounts,
    config,
    existingPinned,
  });

  // 4. Teacher Working-Day Conflicts (multi-subject aware, Sat M1–M4 capped)
  // School policy: teacher overtime (> maxWeeklyHours) is allowed and is NOT an error/warning.
  let overtimeTeachersCount = 0;
  const teacherLoads = activeTeachers.map((t) => {
    const pairs = teacherPairs.get(t.teacherId) ?? [];
    let assignedHours = 0;
    let assignedBlocks = 0;
    let maxBlocksSingleClass = 0;

    for (const { classCode, subjectCode } of pairs) {
      const cls = classMap.get(classCode);
      if (!cls) continue;
      const effSubs = getEffectiveClassSubjects(cls, curriculum, subjects, config);
      const match = effSubs.find((s) => s.subject.code === subjectCode);
      if (match && match.weeklyHours > 0) {
        const blocksCount = splitHoursToBlocks(match.weeklyHours).length;
        assignedHours += match.weeklyHours;
        assignedBlocks += blocksCount;
        maxBlocksSingleClass = Math.max(maxBlocksSingleClass, blocksCount);
      }
    }

    const effDays = getEffectiveTeacherWorkingDays(t);
    const availableDays = effDays.length;
    const availableHours = effDays.reduce((sum, d) => {
      let hrs = 0;
      if (t.shift === 'AM' || t.shift === 'BOTH') {
        hrs += d === 'Sat' ? Math.min(config.morningPeriods, 4) : config.morningPeriods;
      }
      if ((t.shift === 'PM' || t.shift === 'BOTH') && d !== 'Sat') {
        hrs += 3; // A1–A3 (14:00–17:00, A3 last resort)
      }
      return sum + hrs;
    }, 0);

    const overCap = assignedHours > t.maxWeeklyHours;
    if (overCap) overtimeTeachersCount++;
    const dayConflict = maxBlocksSingleClass > availableDays || assignedHours > availableHours;

    if (dayConflict) {
      issues.push({
        id: `tday-${t.teacherId}`,
        severity: 'error',
        category: 'TEACHER_DAYS',
        code: 'TEACHER_DAYS',
        params: {
          name: t.khmerName,
          teacherId: t.teacherId,
          days: availableDays,
          availHours: availableHours,
          blocks: maxBlocksSingleClass,
          assignedHours,
        },
        title: `${t.khmerName} (${t.teacherId}) working days conflict`,
        detail: `Works ${availableDays} day(s)/wk (${availableHours}h open), but requires ${maxBlocksSingleClass} separate day-blocks or ${assignedHours}h/wk.`,
        suggestion: 'Add working days or expand shift to BOTH in Teachers & Staff.',
        affectedId: t.teacherId,
      });
    }

    return {
      teacherId: t.teacherId,
      name: t.khmerName,
      assignedHours,
      assignedBlocks,
      availableDays,
      availableHours,
      maxWeeklyHours: t.maxWeeklyHours,
      overCap,
      dayConflict,
    };
  });

  if (overtimeTeachersCount > 0) {
    issues.push({
      id: 'teacher-overtime-allowed',
      severity: 'info',
      category: 'TEACHER_CAP',
      code: 'TEACHER_OVERTIME_INFO',
      params: { count: overtimeTeachersCount },
      title: `Teacher overtime allowed (${overtimeTeachersCount} teacher(s) above base weekly target)`,
      detail:
        'Exceeding a teacher’s base weekly hours (e.g. 18h/week) is permitted by school policy and does not block scheduling.',
      suggestion:
        'No action needed — the scheduler places all assigned hours within each teacher’s open shift slots.',
    });
  }

  // 5. Flag any pinned slots violating Saturday M1–M4 rule, daily class max, or subject 2h/day max
  const pinnedDailyLoad = new Map<string, number>();
  const pinnedSubDayLoad = new Map<string, number>();
  for (const sl of existingPinned) {
    const periods = getCoveredPeriods(sl, config.morningPeriods);
    for (const p of periods) {
      if (isPeriodClosedOnDay(sl.day, p)) {
        issues.push({
          id: `sat-closed-${sl.id}-${p}`,
          severity: 'error',
          category: 'SHIFT_CAPACITY',
          code: 'SAT_CLOSED_VIOLATION',
          params: { classCode: sl.classCode, period: p },
          title: `Closed Saturday slot pinned (${sl.classCode} · ${p})`,
          detail: 'Saturday is locked to M1–M4 only (M5 and PM are closed).',
          suggestion: 'Unpin or delete this Saturday M5/PM slot.',
          affectedId: sl.classCode,
        });
      }
    }
    const key = `${sl.classCode}|${sl.day}`;
    pinnedDailyLoad.set(key, (pinnedDailyLoad.get(key) ?? 0) + sl.duration);
    const subKey = `${sl.classCode}|${sl.subjectCode}|${sl.day}`;
    pinnedSubDayLoad.set(subKey, (pinnedSubDayLoad.get(subKey) ?? 0) + sl.duration);
  }
  for (const [key, hrs] of pinnedDailyLoad.entries()) {
    const [classCode, dayStr] = key.split('|');
    const day = dayStr as DayOfWeek;
    const maxH = getDailyMaxHours(day);
    if (hrs > maxH) {
      issues.push({
        id: `pinned-over-${key}`,
        severity: 'error',
        category: 'SHIFT_CAPACITY',
        code: 'DAILY_PINNED_VIOLATION',
        params: { classCode, day, hours: hrs, max: maxH },
        title: `${classCode} pinned hours exceed ${day} cap (${hrs}h > ${maxH}h)`,
        detail: `Currently pinned slots exceed the daily maximum of ${maxH}h.`,
        suggestion: 'Unpin or move one block to another day.',
        affectedId: classCode,
      });
    }
  }
  for (const [subKey, hrs] of pinnedSubDayLoad.entries()) {
    if (hrs > 2) {
      const [classCode, subjectCode, day] = subKey.split('|');
      issues.push({
        id: `pinned-sub-over-${subKey}`,
        severity: 'error',
        category: 'CURRICULUM',
        code: 'SUBJECT_DAILY_MAX_VIOLATION',
        params: { classCode, subject: subjectCode, day, hours: hrs },
        title: `${classCode} · ${subjectCode} exceeds 2h on ${day} (${hrs}h)`,
        detail: 'Each subject must be strictly 1h or 2h per day.',
        suggestion: 'Unpin or move one block of this subject to another day.',
        affectedId: classCode,
      });
    }
  }

  // 6. Unassigned class-subjects summary
  if (unassignedWarnings.length > 0 && unassignedWarnings.length <= 6) {
    issues.push(...unassignedWarnings);
  } else if (unassignedWarnings.length > 6) {
    issues.push({
      id: 'unassigned-summary',
      severity: 'info',
      category: 'CURRICULUM',
      code: 'UNASSIGNED_SUMMARY',
      params: { count: unassignedWarnings.length },
      title: `${unassignedWarnings.length} class-subjects have no assigned teacher yet`,
      detail: 'The solver schedules all assigned teacher workloads and leaves unassigned subjects blank.',
      suggestion: 'Populate remaining teacher assignments in Teachers & Staff for full coverage.',
    });
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    isFeasible: errorCount === 0,
    errorCount,
    warningCount,
    totalLabHoursDemand,
    totalLabHoursSupply,
    syncedTeacherAssignments: syncedPairsCount,
    activeTeacherCount,
    unassignedCount: unassignedWarnings.length,
    weeklyDeficitCount,
    weeklySurplusCount,
    issues,
    classLoads,
    teacherLoads,
  };
}

/**
 * STAGE 2: Dynamic MRV + Balanced Day Scoring + 1-Step Repair Swap Auto-Timetable Solver
 * Enforces:
 * - Saturday M1–M4 ONLY (M5 and PM closed)
 * - Hard daily max per class: 6h Mon–Fri, 4h Saturday
 * - Soft balancing toward daily min: 4h Mon–Fri, 3h Saturday
 * - Multi-subject teacher/account auto-sync
 * - Deterministic unique IDs & accurate split accounting
 */
export function runSmartTimetableSolver(params: {
  semester: 1 | 2;
  classes: SchoolClass[];
  subjects: SubjectDef[];
  curriculum: CurriculumProfile[];
  teachers: TeacherProfile[];
  accounts?: UserAccountRecord[];
  config: SchoolConfig;
  existingSlots: TimetableSlot[];
}): TimetableRunResult {
  const start = performance.now();
  const { semester, classes, subjects, curriculum, teachers, accounts, config, existingSlots } =
    params;

  const classMap = new Map(classes.map((c) => [c.classCode, c]));
  const subMap = new Map(subjects.map((s) => [s.code, s]));
  const teacherMap = new Map(teachers.map((t) => [t.teacherId, t]));

  // Keep unique homeroom IDs consistent between buildWorkloads and repair swaps
  const activeClassRooms = new Map<string, number>();
  for (const c of classes) {
    if (c.status !== 'ACTIVE') continue;
    const raw = (c.roomName || '').trim();
    if (raw) activeClassRooms.set(raw, (activeClassRooms.get(raw) ?? 0) + 1);
  }
  const resolveHomeroomId = (c: SchoolClass | undefined, fallbackCode: string): string => {
    const raw = (c?.roomName || '').trim();
    if (!raw) return `RM-${fallbackCode}`;
    if ((activeClassRooms.get(raw) ?? 0) > 1) return `${raw}·${fallbackCode}`;
    return raw;
  };

  const pinnedSlots = existingSlots.filter(
    (s) => s.semester === semester && (s.isPinned || s.isManualLock)
  );
  const { blocks } = buildWorkloads({
    classes,
    subjects,
    curriculum,
    teachers,
    accounts,
    config,
    existingPinned: pinnedSlots,
  });

  const totalHours = blocks.reduce((s, b) => s + b.duration, 0);

  const solvePass = (
    strategy: 'mrv_balanced' | 'core_first' | 'relaxed'
  ): TimetableRunResult => {
    let idSeq = 0;

    // Occupancy maps
  const placed: TimetableSlot[] = [...pinnedSlots];
  const classOcc = new Set<string>(); // `${classCode}|${day}|${period}`
  const teacherOcc = new Set<string>(); // `${teacherId}|${day}|${period}`
  const roomOcc = new Set<string>(); // `${roomId}|${day}|${period}`
  const classSubDayHours = new Map<string, number>(); // `${classCode}|${subjectCode}|${day}` (strictly 1h or 2h/day)
  const classDayLoad = new Map<string, number>(); // `${classCode}|${day}`
  const teacherDayLoad = new Map<string, number>(); // `${teacherId}|${day}`
  const globalDayLoad = new Map<DayOfWeek, number>();

  // Precompute total assigned weekly hours per teacher across all scheduled blocks + pinned slots
  const teacherTotalAssignedHours = new Map<string, number>();
  for (const sl of pinnedSlots) {
    teacherTotalAssignedHours.set(
      sl.teacherId,
      (teacherTotalAssignedHours.get(sl.teacherId) ?? 0) + sl.duration
    );
  }
  for (const b of blocks) {
    teacherTotalAssignedHours.set(
      b.teacherId,
      (teacherTotalAssignedHours.get(b.teacherId) ?? 0) + b.duration
    );
  }

  const markSlot = (sl: TimetableSlot, add: boolean) => {
    const periods = getCoveredPeriods(sl, config.morningPeriods);
    for (const p of periods) {
      const ck = `${sl.classCode}|${sl.day}|${p}`;
      const tk = `${sl.teacherId}|${sl.day}|${p}`;
      const rk = `${sl.roomId}|${sl.day}|${p}`;
      if (add) {
        classOcc.add(ck);
        teacherOcc.add(tk);
        roomOcc.add(rk);
      } else {
        classOcc.delete(ck);
        teacherOcc.delete(tk);
        roomOcc.delete(rk);
      }
    }
    const csd = `${sl.classCode}|${sl.subjectCode}|${sl.day}`;
    const cd = `${sl.classCode}|${sl.day}`;
    const td = `${sl.teacherId}|${sl.day}`;
    if (add) {
      classSubDayHours.set(csd, (classSubDayHours.get(csd) ?? 0) + sl.duration);
      classDayLoad.set(cd, (classDayLoad.get(cd) ?? 0) + sl.duration);
      teacherDayLoad.set(td, (teacherDayLoad.get(td) ?? 0) + sl.duration);
      globalDayLoad.set(sl.day, (globalDayLoad.get(sl.day) ?? 0) + sl.duration);
    } else {
      const nextSubH = Math.max(0, (classSubDayHours.get(csd) ?? 0) - sl.duration);
      if (nextSubH === 0) classSubDayHours.delete(csd);
      else classSubDayHours.set(csd, nextSubH);
      classDayLoad.set(cd, Math.max(0, (classDayLoad.get(cd) ?? 0) - sl.duration));
      teacherDayLoad.set(td, Math.max(0, (teacherDayLoad.get(td) ?? 0) - sl.duration));
      globalDayLoad.set(sl.day, Math.max(0, (globalDayLoad.get(sl.day) ?? 0) - sl.duration));
    }
  };

  pinnedSlots.forEach((sl) => markSlot(sl, true));

  const getValidCandidates = (block: WorkloadBlock) => {
    const teacher = teacherMap.get(block.teacherId);
    if (!teacher || teacher.status === 'inactive') return [];
    const effWorkingDays = getEffectiveTeacherWorkingDays(teacher);
    const allowedPeriods = getPeriodsForShift(block.classShift, config.morningPeriods);
    const teacherPeriods = new Set(getPeriodsForShift(teacher.shift, config.morningPeriods));
    const roomChoices = block.requiresLab ? config.labRooms : [block.homeroomId];

    const candidates: Array<{ day: DayOfWeek; period: PeriodCode; roomId: string; penalty: number }> =
      [];

    for (const day of DAYS_OF_WEEK) {
      if (!effWorkingDays.includes(day)) continue;
      // Strict rule: each subject has ONLY 1h or 2h per day (never > 2h!)
      // Strongly prefer spreading separate blocks across different days (soft penalty below),
      // while allowing two 1h blocks on the same day (= 2h total) instead of deadlocking as unplaced.
      const csd = `${block.classCode}|${block.subjectCode}|${day}`;
      const existingSubDayH = classSubDayHours.get(csd) ?? 0;
      if (existingSubDayH + block.duration > 2) continue;

      // Hard daily cap per class: max 6h Mon–Fri, max 4h Saturday
      const currentClassDay = classDayLoad.get(`${block.classCode}|${day}`) ?? 0;
      const maxForDay = getDailyMaxHours(day);
      if (currentClassDay + block.duration > maxForDay) continue;

      const minForDay = getDailyMinHours(day);

      for (const period of allowedPeriods) {
        if (!teacherPeriods.has(period)) continue;
        // Saturday strictly locked to M1–M4 only (M5 and PM closed)
        if (isPeriodClosedOnDay(day, period)) continue;

        const periods = getCoveredPeriods({ period, duration: block.duration }, config.morningPeriods);
        if (block.duration === 2 && periods.length < 2) continue;
        if (periods.some((p) => !teacherPeriods.has(p) || isPeriodClosedOnDay(day, p))) continue;

        // Check class & teacher free
        if (periods.some((p) => classOcc.has(`${block.classCode}|${day}|${p}`))) continue;
        if (periods.some((p) => teacherOcc.has(`${block.teacherId}|${day}|${p}`))) continue;

        // Find free room
        const freeRoom = roomChoices.find((rm) =>
          periods.every((p) => !roomOcc.has(`${rm}|${day}|${p}`))
        );
        if (!freeRoom) continue;

        // Soft penalty scoring (Lower = Better!)
        let penalty = 0;

        // 0. Strongly prefer separate days when a subject already has 1h on this day (2h/day still allowed as fallback)
        if (existingSubDayH > 0) {
          penalty += 30;
        }

        // 1. Strongly favor filling days still below minimum (4h Mon–Fri, 3h Sat)
        if (currentClassDay < minForDay) {
          penalty -= (minForDay - currentClassDay) * 8;
        }
        // Discourage pushing a day past target before other days reach minimum
        if (currentClassDay + block.duration > minForDay + 1) {
          penalty += 12;
        }

        // 2. General daily load balancing
        penalty += currentClassDay * 5;
        penalty += (teacherDayLoad.get(`${block.teacherId}|${day}`) ?? 0) * 5;
        penalty += (globalDayLoad.get(day) ?? 0) * 0.3;

        // 3. Teacher idle gap minimization (SAME SHIFT ONLY — never penalize across 11:00–14:00 lunch!)
        const candShift = PERIOD_META[period].shift;
        const existingSameShiftOrders: number[] = [];
        for (const pCheck of getPeriodsForShift(candShift, config.morningPeriods)) {
          if (teacherOcc.has(`${block.teacherId}|${day}|${pCheck}`)) {
            existingSameShiftOrders.push(PERIOD_META[pCheck].order);
          }
        }
        if (existingSameShiftOrders.length > 0) {
          const newMin = PERIOD_META[periods[0]].order;
          const newMax = PERIOD_META[periods[periods.length - 1]].order;
          const minGap = Math.min(
            ...existingSameShiftOrders.map((o) =>
              o < newMin ? newMin - o - 1 : o > newMax ? o - newMax - 1 : 0
            )
          );
          if (minGap > 0) penalty += minGap * 14;
          if (existingSameShiftOrders.length + block.duration > 3) penalty += 9;
        }

        // 4. Subject Time-of-Day Preference (softened on fallback passes to maximize placement!)
        const usesA3 = periods.includes('A3');
        if (strategy !== 'relaxed') {
          if (block.subjectCode === 'pe') {
            if (period === 'A2' || period === 'M1') penalty -= 10;
            else if (period === 'A1') penalty -= 4;
            else if (!usesA3) penalty += 6;
          } else if (AFTERNOON_PREFERRED_SUBJECTS.has(block.subjectCode)) {
            if (candShift === 'PM' && !usesA3) penalty -= strategy === 'mrv_balanced' ? 14 : 4;
            else if (candShift === 'AM') penalty += strategy === 'mrv_balanced' ? 8 : 2;
          } else if (AFTERNOON_OK_SUBJECTS.has(block.subjectCode)) {
            if (candShift === 'PM' && !usesA3) penalty -= strategy === 'mrv_balanced' ? 6 : 2;
          }
          if (HEAVY_SUBJECTS.has(block.subjectCode)) {
            if (candShift === 'AM' && PERIOD_META[period].order <= 4) penalty -= strategy === 'mrv_balanced' ? 6 : 2;
            if (candShift === 'PM' && !usesA3) penalty += strategy === 'mrv_balanced' ? 8 : 2;
          }
        }

        // 5. Avoid stacking 3 consecutive heavy subjects in same shift
        if (strategy === 'mrv_balanced' && HEAVY_SUBJECTS.has(block.subjectCode)) {
          const prevHeavy = placed.filter(
            (sl) =>
              sl.classCode === block.classCode &&
              sl.day === day &&
              HEAVY_SUBJECTS.has(sl.subjectCode) &&
              PERIOD_META[sl.period].shift === candShift
          ).length;
          if (prevHeavy >= 2) penalty += 10;
        }

        // 6. Afternoon 16:00–17:00 (A3) is LAST RESORT ONLY ("when has no choice")
        if (usesA3) {
          penalty += 500;
        }

        candidates.push({ day, period, roomId: freeRoom, penalty });
      }
    }

    candidates.sort((a, b) => a.penalty - b.penalty);
    return candidates;
  };

  // Pre-order blocks according to strategy (core_first places 2h & heavy subjects first)
  const remaining = [...blocks];
  if (strategy === 'core_first') {
    remaining.sort((a, b) => {
      const aScore = (HEAVY_SUBJECTS.has(a.subjectCode) ? 10 : 0) + a.duration * 4 + (a.requiresLab ? 6 : 0);
      const bScore = (HEAVY_SUBJECTS.has(b.subjectCode) ? 10 : 0) + b.duration * 4 + (b.requiresLab ? 6 : 0);
      return bScore - aScore;
    });
  } else if (strategy === 'relaxed') {
    // Place largest duration & highest-load teacher blocks first
    remaining.sort((a, b) => {
      const aLoad = teacherTotalAssignedHours.get(a.teacherId) ?? 0;
      const bLoad = teacherTotalAssignedHours.get(b.teacherId) ?? 0;
      return b.duration - a.duration || bLoad - aLoad || Number(b.requiresLab) - Number(a.requiresLab);
    });
  }

  const unplaced: TimetableRunResult['unplaced'] = [];
  let swapRecoveries = 0;
  let splitFallbacks = 0;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestCands = getValidCandidates(remaining[0]);

    for (let i = 1; i < remaining.length; i++) {
      const cands = getValidCandidates(remaining[i]);
      if (
        cands.length < bestCands.length ||
        (cands.length === bestCands.length &&
          (Number(remaining[i].requiresLab) > Number(remaining[bestIdx].requiresLab) ||
            remaining[i].duration > remaining[bestIdx].duration))
      ) {
        bestIdx = i;
        bestCands = cands;
      }
      if (bestCands.length === 0) break;
    }

    const [block] = remaining.splice(bestIdx, 1);

    if (bestCands.length > 0) {
      const pick = bestCands[0];
      // Smart 2h -> 1+1 split: if the only placement for a 2h block hits A3 (16:00–17:00),
      // split into two 1h sessions when there are non-A3 slots available so A3 stays last resort.
      if (block.duration === 2 && config.allowSplit2h && pick.penalty >= 400) {
        const singleCands = getValidCandidates({ ...block, duration: 1 }).filter(
          (c) => c.penalty < 400
        );
        const distinctDays = new Set(singleCands.map((c) => c.day));
        if (distinctDays.size >= 2) {
          remaining.push(
            { ...block, id: `${block.id}-a`, duration: 1 },
            { ...block, id: `${block.id}-b`, duration: 1 }
          );
          splitFallbacks++;
          continue;
        }
      }
      const newSlot: TimetableSlot = {
        semester,
        id: `auto-${semester}-${block.id}-${++idSeq}`,
        classCode: block.classCode,
        subjectCode: block.subjectCode,
        teacherId: block.teacherId,
        day: pick.day,
        period: pick.period,
        roomId: pick.roomId,
        duration: block.duration,
        isPinned: false,
        isManualLock: false,
      };
      placed.push(newSlot);
      markSlot(newSlot, true);
      continue;
    }

    // Attempt 1-Step Repair Swap: relocate one blocking unpinned slot
    let repaired = false;
    const teacher = teacherMap.get(block.teacherId);
    if (teacher) {
      const movable = placed.filter((sl) => !sl.isPinned && !sl.isManualLock);
      for (const blocker of movable) {
        if (
          blocker.classCode !== block.classCode &&
          blocker.teacherId !== block.teacherId &&
          (!block.requiresLab || !config.labRooms.includes(blocker.roomId))
        ) {
          continue;
        }
        markSlot(blocker, false);
        const blockerIdx = placed.indexOf(blocker);
        if (blockerIdx < 0) {
          markSlot(blocker, true);
          continue;
        }
        placed.splice(blockerIdx, 1);

        const candsNow = getValidCandidates(block);
        if (candsNow.length > 0) {
          const blockerClass = classMap.get(blocker.classCode);
          const blockerSub = subMap.get(blocker.subjectCode);
          const blockerDemand = blockerClass
            ? getEffectiveClassSubjects(blockerClass, curriculum, subjects, config).reduce(
                (s, it) => s + it.weeklyHours,
                0
              )
            : 0;
          const blockerBlock: WorkloadBlock = {
            id: blocker.id,
            classCode: blocker.classCode,
            grade: blockerClass?.grade ?? 10,
            classShift: blockerClass
              ? getEffectiveClassShift(blockerClass, blockerDemand, config.morningPeriods)
              : 'BOTH',
            subjectCode: blocker.subjectCode,
            teacherId: blocker.teacherId,
            requiresLab: Boolean(blockerSub?.requiresLab && !config.allowIctTheoryInHomeroom),
            duration: blocker.duration,
            homeroomId: resolveHomeroomId(blockerClass, blocker.classCode),
          };

          for (const target of candsNow.slice(0, 8)) {
            const placedTarget: TimetableSlot = {
              semester,
              id: `swap-${semester}-${block.id}-${++idSeq}`,
              classCode: block.classCode,
              subjectCode: block.subjectCode,
              teacherId: block.teacherId,
              day: target.day,
              period: target.period,
              roomId: target.roomId,
              duration: block.duration,
              isPinned: false,
              isManualLock: false,
            };
            placed.push(placedTarget);
            markSlot(placedTarget, true);

            const relocCands = getValidCandidates(blockerBlock);
            if (relocCands.length > 0) {
              const relocPick = relocCands[0];
              const movedBlocker: TimetableSlot = {
                ...blocker,
                day: relocPick.day,
                period: relocPick.period,
                roomId: relocPick.roomId,
              };
              placed.push(movedBlocker);
              markSlot(movedBlocker, true);
              swapRecoveries++;
              repaired = true;
              break;
            }

            // If blocker is 2h and allowSplit2h is ON, try splitting blocker into 1h + 1h during repair!
            if (blocker.duration === 2 && config.allowSplit2h) {
              const halfA = getValidCandidates({ ...blockerBlock, duration: 1 });
              if (halfA.length > 0) {
                const slotA: TimetableSlot = {
                  ...blocker,
                  id: `${blocker.id}-sa-${++idSeq}`,
                  day: halfA[0].day,
                  period: halfA[0].period,
                  roomId: halfA[0].roomId,
                  duration: 1,
                };
                placed.push(slotA);
                markSlot(slotA, true);
                const halfB = getValidCandidates({ ...blockerBlock, duration: 1 });
                if (halfB.length > 0) {
                  const slotB: TimetableSlot = {
                    ...blocker,
                    id: `${blocker.id}-sb-${++idSeq}`,
                    day: halfB[0].day,
                    period: halfB[0].period,
                    roomId: halfB[0].roomId,
                    duration: 1,
                  };
                  placed.push(slotB);
                  markSlot(slotB, true);
                  swapRecoveries++;
                  splitFallbacks++;
                  repaired = true;
                  break;
                }
                placed.pop();
                markSlot(slotA, false);
              }
            }

            placed.pop();
            markSlot(placedTarget, false);
          }
          if (repaired) break;
        }
        placed.splice(blockerIdx, 0, blocker);
        markSlot(blocker, true);
      }
    }

    if (repaired) continue;

    // Optional Split Fallback: split 2h block into 1+1
    if (block.duration === 2 && config.allowSplit2h) {
      remaining.push(
        { ...block, id: `${block.id}-a`, duration: 1 },
        { ...block, id: `${block.id}-b`, duration: 1 }
      );
      splitFallbacks++;
      continue;
    }

    const hitDailyMax = DAYS_OF_WEEK.every(
      (d) =>
        (classDayLoad.get(`${block.classCode}|${d}`) ?? 0) + block.duration > getDailyMaxHours(d)
    );
    const tEffDays = teacher ? getEffectiveTeacherWorkingDays(teacher) : [];
    const teacherOpenHours = teacher
      ? tEffDays.reduce((sum, d) => {
          let hrs = 0;
          if (teacher.shift === 'AM' || teacher.shift === 'BOTH') {
            hrs += d === 'Sat' ? Math.min(config.morningPeriods, 4) : config.morningPeriods;
          }
          if ((teacher.shift === 'PM' || teacher.shift === 'BOTH') && d !== 'Sat') {
            hrs += 3;
          }
          return sum + hrs;
        }, 0)
      : 0;
    const teacherAssignedHours = teacherTotalAssignedHours.get(block.teacherId) ?? 0;

    let reasonCode: TimetableRunResult['unplaced'][number]['reasonCode'] = 'SATURATED';
    if (block.requiresLab) {
      reasonCode = 'NO_LAB_SLOT';
    } else if (teacher && teacherAssignedHours > teacherOpenHours) {
      reasonCode = 'TEACHER_OVER_OPEN_HOURS';
    } else if (teacher && teacher.shift !== 'BOTH' && block.classShift === 'BOTH') {
      reasonCode = 'TEACHER_SHIFT_LIMITED';
    } else if (hitDailyMax) {
      reasonCode = 'DAILY_MAX';
    }

    // Exact slot-level blocker diagnostics across open periods so the cause is never a mystery
    let blockedByClass = 0;
    let blockedByTeacher = 0;
    let blockedByRoom = 0;
    let blockedBySubCap = 0;
    let openChecked = 0;
    if (teacher) {
      const effDays = getEffectiveTeacherWorkingDays(teacher);
      const allowedPeriods = getPeriodsForShift(block.classShift, config.morningPeriods);
      const teacherPeriods = new Set(getPeriodsForShift(teacher.shift, config.morningPeriods));
      const roomChoices = block.requiresLab ? config.labRooms : [block.homeroomId];
      for (const day of DAYS_OF_WEEK) {
        if (!effDays.includes(day)) continue;
        const subDayH = classSubDayHours.get(`${block.classCode}|${block.subjectCode}|${day}`) ?? 0;
        const classDayH = classDayLoad.get(`${block.classCode}|${day}`) ?? 0;
        const dayMax = getDailyMaxHours(day);
        for (const p of allowedPeriods) {
          if (!teacherPeriods.has(p) || isPeriodClosedOnDay(day, p)) continue;
          openChecked++;
          const cBusy = classOcc.has(`${block.classCode}|${day}|${p}`) || classDayH + block.duration > dayMax;
          const tBusy = teacherOcc.has(`${block.teacherId}|${day}|${p}`);
          const rBusy = !roomChoices.some((rm) => !roomOcc.has(`${rm}|${day}|${p}`));
          if (subDayH + block.duration > 2) blockedBySubCap++;
          if (cBusy) blockedByClass++;
          if (tBusy) blockedByTeacher++;
          if (rBusy) blockedByRoom++;
        }
      }
    }
    const classTotalH = DAYS_OF_WEEK.reduce(
      (s, d) => s + (classDayLoad.get(`${block.classCode}|${d}`) ?? 0),
      0
    );
    const diagDetail = `Class ${block.classCode}: ${classTotalH}/34h (${blockedByClass}/${openChecked} busy) · Teacher: ${blockedByTeacher}/${openChecked} busy · Room ${block.homeroomId}: ${blockedByRoom}/${openChecked} busy · 2h/day cap: ${blockedBySubCap}`;

    unplaced.push({
      classCode: block.classCode,
      subjectCode: block.subjectCode,
      teacherId: block.teacherId,
      teacherName: teacher?.khmerName || teacher?.fullName || block.teacherId,
      teacherShift: teacher?.shift,
      teacherDaysCount: tEffDays.length,
      teacherAssignedHours,
      teacherOpenHours,
      diagDetail,
      duration: block.duration,
      reasonCode,
      reason:
        reasonCode === 'NO_LAB_SLOT'
          ? 'No free Computer Lab + teacher + class slot available'
          : reasonCode === 'TEACHER_OVER_OPEN_HOURS'
            ? `${teacher?.khmerName ?? block.teacherId} has ${teacherAssignedHours}h assigned but only ${teacherOpenHours}h open (${teacher?.shift}, ${tEffDays.length}d)`
            : reasonCode === 'TEACHER_SHIFT_LIMITED'
              ? `${teacher?.khmerName ?? block.teacherId} is restricted to ${teacher?.shift} shift (${tEffDays.length}d) — switch to BOTH`
              : reasonCode === 'DAILY_MAX'
                ? 'All allowed days reached daily cap (6h Mon–Fri, 4h Sat)'
                : 'Teacher/class schedule saturated under current working days & shift',
    });
  }

  // Evaluate hard conflicts explicitly (including closed Sat slots & max 2h/subject/day)
  let hardConflicts = 0;
  let lastResortA3Count = 0;
  const verifyClass = new Set<string>();
  const verifyTeacher = new Set<string>();
  const verifyRoom = new Set<string>();
  const verifySubDayHours = new Map<string, number>();
  for (const sl of placed) {
    const cov = getCoveredPeriods(sl, config.morningPeriods);
    if (cov.includes('A3')) lastResortA3Count++;
    const subDayKey = `${sl.classCode}|${sl.subjectCode}|${sl.day}`;
    const nextSubHrs = (verifySubDayHours.get(subDayKey) ?? 0) + sl.duration;
    if (nextSubHrs > 2) hardConflicts++;
    verifySubDayHours.set(subDayKey, nextSubHrs);
    for (const p of cov) {
      if (isPeriodClosedOnDay(sl.day, p)) hardConflicts++;
      const ck = `${sl.classCode}|${sl.day}|${p}`;
      const tk = `${sl.teacherId}|${sl.day}|${p}`;
      const rk = `${sl.roomId}|${sl.day}|${p}`;
      if (verifyClass.has(ck) || verifyTeacher.has(tk) || verifyRoom.has(rk)) {
        hardConflicts++;
      }
      verifyClass.add(ck);
      verifyTeacher.add(tk);
      verifyRoom.add(rk);
    }
  }

  // Evaluate teacher idle gaps
  let teacherIdleGaps = 0;
  for (const t of teachers) {
    for (const d of DAYS_OF_WEEK) {
      const orders: number[] = [];
      for (const sl of placed) {
        if (sl.teacherId === t.teacherId && sl.day === d) {
          for (const p of getCoveredPeriods(sl, config.morningPeriods)) {
            orders.push(PERIOD_META[p].order);
          }
        }
      }
      if (orders.length >= 2) {
        orders.sort((a, b) => a - b);
        for (let i = 1; i < orders.length; i++) {
          const prev = orders[i - 1];
          const curr = orders[i];
          if (curr - prev > 1 && !(prev <= 5 && curr >= 6)) {
            teacherIdleGaps += curr - prev - 1;
          }
        }
      }
    }
  }

  const dayDistribution: Record<DayOfWeek, number> = {
    Mon: 0,
    Tue: 0,
    Wed: 0,
    Thu: 0,
    Fri: 0,
    Sat: 0,
  };
  for (const sl of placed) {
    dayDistribution[sl.day] += sl.duration;
  }

  const dailyCompliance = computeClassDailyCompliance(classes, placed);
  const unplacedHours = unplaced.reduce((s, u) => s + u.duration, 0);
  const placedHours = Math.max(0, totalHours - unplacedHours);
  const placedBlocks = Math.max(0, placed.length - pinnedSlots.length);
  const totalBlocks = placedBlocks + unplaced.length;

  const dayVals = Object.values(dayDistribution);
  const avgDay = dayVals.reduce((a, b) => a + b, 0) / dayVals.length;
  const variance = dayVals.reduce((s, v) => s + Math.abs(v - avgDay), 0);
  const softPenaltyScore = Math.round(teacherIdleGaps * 10 + variance * 2 + unplaced.length * 50);

  return {
    slots: placed,
    placedBlocks,
    totalBlocks,
    placedHours,
    totalHours,
    unplaced,
    swapRecoveries,
    splitFallbacks,
    lastResortA3Count,
    hardConflicts,
    teacherIdleGaps,
    softPenaltyScore,
    dayDistribution,
    dailyCompliance,
    elapsedMs: Math.round(performance.now() - start),
  };
  };

  // Run fast multi-pass fallback so aesthetic preferences never leave blocks unplaced
  const compareResults = (a: TimetableRunResult, b: TimetableRunResult): number => {
    const aUnp = a.unplaced.reduce((s, u) => s + u.duration, 0);
    const bUnp = b.unplaced.reduce((s, u) => s + u.duration, 0);
    if (aUnp !== bUnp) return aUnp - bUnp;
    if (a.hardConflicts !== b.hardConflicts) return a.hardConflicts - b.hardConflicts;
    const aA3 = a.lastResortA3Count ?? 0;
    const bA3 = b.lastResortA3Count ?? 0;
    if (aA3 !== bA3) return aA3 - bA3;
    return a.softPenaltyScore - b.softPenaltyScore;
  };

  let best = solvePass('mrv_balanced');
  if (best.unplaced.length > 0) {
    const p2 = solvePass('core_first');
    if (compareResults(p2, best) < 0) best = p2;
  }
  if (best.unplaced.length > 0) {
    const p3 = solvePass('relaxed');
    if (compareResults(p3, best) < 0) best = p3;
  }

  return {
    ...best,
    elapsedMs: Math.round(performance.now() - start),
  };
}
