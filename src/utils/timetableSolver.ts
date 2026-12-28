import { DAYS_OF_WEEK, PERIOD_META } from '../constants/moeys';
import { normalizeClassCode, normalizeSubjectCode } from './teacherSync';
import type {
  CurriculumProfile,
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
} from '../types/school';

const HEAVY_SUBJECTS = new Set(['khmer', 'math', 'physics', 'chemistry', 'biology']);

/** Get ordered period codes for a shift respecting morningPeriods config (4 or 5) */
export function getPeriodsForShift(
  shift: 'AM' | 'PM' | 'BOTH',
  morningPeriods: 4 | 5
): PeriodCode[] {
  const am: PeriodCode[] = morningPeriods === 5 ? ['M1', 'M2', 'M3', 'M4', 'M5'] : ['M1', 'M2', 'M3', 'M4'];
  const pm: PeriodCode[] = ['A1', 'A2'];
  if (shift === 'AM') return am;
  if (shift === 'PM') return pm;
  return [...am, ...pm];
}

/** Open weekly slot count for a shift (Saturday afternoon is always FREE) */
export function getShiftWeeklyCapacity(shift: 'AM' | 'PM' | 'BOTH', morningPeriods: 4 | 5): number {
  const amCount = morningPeriods * 6; // Mon-Sat AM
  const pmCount = 2 * 5; // Mon-Fri PM (Sat PM closed!)
  if (shift === 'AM') return amCount;
  if (shift === 'PM') return pmCount;
  return amCount + pmCount;
}

/** Return allowed consecutive period pair for a 2h block (never crossing lunch!) */
function getNextPeriodInSameShift(p: PeriodCode, morningPeriods: 4 | 5): PeriodCode | null {
  const orderAM: PeriodCode[] =
    morningPeriods === 5 ? ['M1', 'M2', 'M3', 'M4', 'M5'] : ['M1', 'M2', 'M3', 'M4'];
  const idxAM = orderAM.indexOf(p);
  if (idxAM >= 0 && idxAM < orderAM.length - 1) return orderAM[idxAM + 1];
  if (p === 'A1') return 'A2';
  return null;
}

function getCoveredPeriods(slot: { period: PeriodCode; duration: 1 | 2 }, morningPeriods: 4 | 5): PeriodCode[] {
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
  config: SchoolConfig;
  existingPinned: TimetableSlot[];
}): { blocks: WorkloadBlock[]; unassignedWarnings: FeasibilityIssue[] } {
  const { classes, subjects, curriculum, teachers, config, existingPinned } = params;
  const activeClasses = classes.filter((c) => c.status === 'ACTIVE');
  const subMap = new Map(subjects.map((s) => [s.code, s]));

  // Map (classCode|subjectCode) -> teacherId
  const teacherLookup = new Map<string, TeacherProfile>();
  for (const t of teachers) {
    const tSub = normalizeSubjectCode(t.subject, subjects);
    for (const c of t.teachingClasses) {
      const code = normalizeClassCode(c);
      if (!teacherLookup.has(`${code}|${tSub}`)) {
        teacherLookup.set(`${code}|${tSub}`, t);
      }
    }
  }

  // Track already-pinned hours per class|subject
  const pinnedHours = new Map<string, number>();
  for (const sl of existingPinned) {
    const k = `${sl.classCode}|${sl.subjectCode}`;
    pinnedHours.set(k, (pinnedHours.get(k) ?? 0) + sl.duration);
  }

  const blocks: WorkloadBlock[] = [];
  const unassignedWarnings: FeasibilityIssue[] = [];

  for (const cls of activeClasses) {
    const profs = curriculum.filter(
      (p) => p.grade === cls.grade && p.track === cls.track && p.isEnabled && p.weeklyHours > 0
    );
    for (const p of profs) {
      const sub = subMap.get(p.subjectCode);
      if (!sub || !sub.isActive) continue;
      if (config.restrictIctToHighSchool && sub.code === 'ict' && cls.grade < 10) continue;

      const key = `${cls.classCode}|${sub.code}`;
      const teacher = teacherLookup.get(key);
      if (!teacher) {
        unassignedWarnings.push({
          id: `unassigned-${key}`,
          severity: 'warning',
          category: 'CURRICULUM',
          title: `No teacher assigned for ${cls.classCode} — ${sub.englishName}`,
          detail: `${p.weeklyHours}h/week required by Grade ${cls.grade} ${cls.track} profile, but no teacher lists this class & subject.`,
          suggestion: 'Assign a teacher in Menu 6 (Teachers & Staff) before generating.',
          affectedId: cls.classCode,
        });
        continue;
      }
      if (teacher.manualLock) continue; // manual-locked teacher slots are respected as immovable

      const alreadyPinned = pinnedHours.get(key) ?? 0;
      const remaining = Math.max(0, p.weeklyHours - alreadyPinned);
      if (remaining === 0) continue;

      const chunks = splitHoursToBlocks(remaining);
      chunks.forEach((dur, idx) => {
        const needsLab = sub.requiresLab && !config.allowIctTheoryInHomeroom;
        blocks.push({
          id: `${cls.classCode}-${sub.code}-${idx}`,
          classCode: cls.classCode,
          grade: cls.grade,
          classShift: cls.shift,
          subjectCode: sub.code,
          teacherId: teacher.teacherId,
          requiresLab: needsLab,
          duration: dur,
          homeroomId: cls.roomName || `RM-${cls.classCode}`,
        });
      });
    }
  }

  return { blocks, unassignedWarnings };
}

/**
 * STAGE 1: Pre-Schedule Feasibility Audit (Requirement Guard)
 * Checks Gap A (Shift Capacity), Gap B (Computer Lab Bottleneck),
 * Gap C (Stream Curriculum completeness), Gap D (Teacher Caps & Working-Day Contradictions).
 */
export function runFeasibilityAudit(params: {
  classes: SchoolClass[];
  subjects: SubjectDef[];
  curriculum: CurriculumProfile[];
  teachers: TeacherProfile[];
  config: SchoolConfig;
  existingPinned: TimetableSlot[];
}): FeasibilityAudit {
  const { classes, subjects, curriculum, teachers, config, existingPinned } = params;
  const activeClasses = classes.filter((c) => c.status === 'ACTIVE');
  const subMap = new Map(subjects.map((s) => [s.code, s]));
  const issues: FeasibilityIssue[] = [];

  // Gap A: Class Shift Capacity vs Demand
  const classLoads = activeClasses.map((cls) => {
    const profs = curriculum.filter(
      (p) => p.grade === cls.grade && p.track === cls.track && p.isEnabled && p.weeklyHours > 0
    );
    const demandHours = profs.reduce((sum, p) => {
      if (config.restrictIctToHighSchool && p.subjectCode === 'ict' && cls.grade < 10) return sum;
      return sum + p.weeklyHours;
    }, 0);
    const supplyHours = getShiftWeeklyCapacity(cls.shift, config.morningPeriods);
    const overloaded = demandHours > supplyHours;
    if (overloaded) {
      issues.push({
        id: `cap-${cls.classCode}`,
        severity: 'error',
        category: 'SHIFT_CAPACITY',
        title: `${cls.classCode} shift capacity deficit (${demandHours}h > ${supplyHours}h)`,
        detail: `${cls.shift} shift with ${config.morningPeriods} morning periods/day only provides ${supplyHours} open hours/week.`,
        suggestion:
          config.morningPeriods === 4
            ? 'Switch Morning shift to 5 periods/day (30h/wk), change class to BOTH shifts, or trim subject hours.'
            : 'Change class shift to BOTH (34h/wk) or reduce weekly subject hours in Curriculum Profiles.',
        affectedId: cls.classCode,
      });
    }
    return {
      classCode: cls.classCode,
      grade: cls.grade,
      track: cls.track,
      shift: cls.shift,
      demandHours,
      supplyHours,
      overloaded,
    };
  });

  // Gap B: Computer Lab Bottleneck
  const labHoursPerRoom = getShiftWeeklyCapacity('BOTH', config.morningPeriods);
  const totalLabHoursSupply = config.labRooms.length * labHoursPerRoom;
  let totalLabHoursDemand = 0;
  for (const cls of activeClasses) {
    const profs = curriculum.filter(
      (p) => p.grade === cls.grade && p.track === cls.track && p.isEnabled && p.weeklyHours > 0
    );
    for (const p of profs) {
      const sub = subMap.get(p.subjectCode);
      if (!sub || !sub.requiresLab) continue;
      if (config.restrictIctToHighSchool && sub.code === 'ict' && cls.grade < 10) continue;
      if (config.allowIctTheoryInHomeroom) continue;
      totalLabHoursDemand += p.weeklyHours;
    }
  }
  if (totalLabHoursDemand > totalLabHoursSupply) {
    issues.push({
      id: 'lab-bottleneck',
      severity: 'error',
      category: 'LAB_CAPACITY',
      title: `Computer Lab bottleneck (${totalLabHoursDemand}h needed > ${totalLabHoursSupply}h available)`,
      detail: `${config.labRooms.length} lab(s) × ${labHoursPerRoom} open hrs/week = ${totalLabHoursSupply} lab-hours max.`,
      suggestion:
        'Enable "Restrict ICT to Grades 10–12", add a 3rd Computer Lab (LAB_3), or allow ICT theory in Homerooms.',
    });
  }

  // Gap D: Teacher Weekly Hour Caps & Working-Day vs Block Count Contradiction
  const teacherLoads = teachers.map((t) => {
    const tSub = normalizeSubjectCode(t.subject, subjects);
    let assignedHours = 0;
    let assignedBlocks = 0;
    for (const code of t.teachingClasses) {
      const cls = activeClasses.find((c) => c.classCode === normalizeClassCode(code));
      if (!cls) continue;
      const prof = curriculum.find(
        (p) => p.grade === cls.grade && p.track === cls.track && p.subjectCode === tSub && p.isEnabled
      );
      if (prof && prof.weeklyHours > 0) {
        if (config.restrictIctToHighSchool && tSub === 'ict' && cls.grade < 10) continue;
        assignedHours += prof.weeklyHours;
        assignedBlocks += splitHoursToBlocks(prof.weeklyHours).length;
      }
    }
    const availableDays = t.workingDays.length;
    const periodsPerDayAM = config.morningPeriods;
    const availableHours = t.workingDays.reduce((sum, d) => {
      let hrs = 0;
      if (t.shift === 'AM' || t.shift === 'BOTH') hrs += periodsPerDayAM;
      if ((t.shift === 'PM' || t.shift === 'BOTH') && d !== 'Sat') hrs += 2;
      return sum + hrs;
    }, 0);

    const overCap = assignedHours > t.maxWeeklyHours;
    // Check single class block count vs teacher working days
    let maxBlocksSingleClass = 0;
    for (const code of t.teachingClasses) {
      const cls = activeClasses.find((c) => c.classCode === normalizeClassCode(code));
      if (!cls) continue;
      const prof = curriculum.find(
        (p) => p.grade === cls.grade && p.track === cls.track && p.subjectCode === tSub && p.isEnabled
      );
      if (prof && prof.weeklyHours > 0) {
        maxBlocksSingleClass = Math.max(maxBlocksSingleClass, splitHoursToBlocks(prof.weeklyHours).length);
      }
    }
    const dayConflict = maxBlocksSingleClass > availableDays || assignedHours > availableHours;

    if (dayConflict) {
      issues.push({
        id: `tday-${t.teacherId}`,
        severity: 'error',
        category: 'TEACHER_DAYS',
        title: `${t.khmerName} (${t.teacherId}) working days conflict`,
        detail: `Works ${availableDays} day(s)/wk (${availableHours}h open), but requires ${maxBlocksSingleClass} separate day-blocks or ${assignedHours}h/wk.`,
        suggestion: 'Add working days or reassign some classes in Menu 6.',
        affectedId: t.teacherId,
      });
    } else if (overCap) {
      issues.push({
        id: `tcap-${t.teacherId}`,
        severity: 'warning',
        category: 'TEACHER_CAP',
        title: `${t.khmerName} exceeds MoEYS weekly cap (${assignedHours}h / ${t.maxWeeklyHours}h)`,
        detail: `Assigned classes total ${assignedHours} hours/week, above configured cap of ${t.maxWeeklyHours}h.`,
        suggestion: 'Balance classes across department teachers or raise teacher cap.',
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

  // Add info warnings for unassigned class-subjects (summary capped to keep clean)
  const { unassignedWarnings } = buildWorkloads({
    classes,
    subjects,
    curriculum,
    teachers,
    config,
    existingPinned,
  });
  if (unassignedWarnings.length > 0 && unassignedWarnings.length <= 6) {
    issues.push(...unassignedWarnings);
  } else if (unassignedWarnings.length > 6) {
    issues.push({
      id: 'unassigned-summary',
      severity: 'info',
      category: 'CURRICULUM',
      title: `${unassignedWarnings.length} class-subjects have no assigned teacher yet`,
      detail: 'The solver schedules all assigned teacher workloads and leaves unassigned subjects blank.',
      suggestion: 'Populate remaining teacher assignments in Menu 6 (Teachers & Staff) for full 39-section coverage.',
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
    issues,
    classLoads,
    teacherLoads,
  };
}

/**
 * STAGE 2: Dynamic MRV + Balanced Day Scoring + 1-Step Repair Swap Auto-Timetable Solver
 */
export function runSmartTimetableSolver(params: {
  semester: 1 | 2;
  classes: SchoolClass[];
  subjects: SubjectDef[];
  curriculum: CurriculumProfile[];
  teachers: TeacherProfile[];
  config: SchoolConfig;
  existingSlots: TimetableSlot[];
}): TimetableRunResult {
  const start = performance.now();
  const { semester, classes, subjects, curriculum, teachers, config, existingSlots } = params;

  const teacherMap = new Map(teachers.map((t) => [t.teacherId, t]));
  const pinnedSlots = existingSlots.filter(
    (s) => s.semester === semester && (s.isPinned || s.isManualLock)
  );
  const { blocks } = buildWorkloads({
    classes,
    subjects,
    curriculum,
    teachers,
    config,
    existingPinned: pinnedSlots,
  });

  // Occupancy maps: key = `${day}|${period}`
  const placed: TimetableSlot[] = [...pinnedSlots];
  const classOcc = new Set<string>(); // `${classCode}|${day}|${period}`
  const teacherOcc = new Set<string>(); // `${teacherId}|${day}|${period}`
  const roomOcc = new Set<string>(); // `${roomId}|${day}|${period}`
  const classSubDayOcc = new Set<string>(); // `${classCode}|${subjectCode}|${day}`
  const classDayLoad = new Map<string, number>(); // `${classCode}|${day}`
  const teacherDayLoad = new Map<string, number>(); // `${teacherId}|${day}`
  const globalDayLoad = new Map<DayOfWeek, number>();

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
      classSubDayOcc.add(csd);
      classDayLoad.set(cd, (classDayLoad.get(cd) ?? 0) + sl.duration);
      teacherDayLoad.set(td, (teacherDayLoad.get(td) ?? 0) + sl.duration);
      globalDayLoad.set(sl.day, (globalDayLoad.get(sl.day) ?? 0) + sl.duration);
    } else {
      classSubDayOcc.delete(csd);
      classDayLoad.set(cd, Math.max(0, (classDayLoad.get(cd) ?? 0) - sl.duration));
      teacherDayLoad.set(td, Math.max(0, (teacherDayLoad.get(td) ?? 0) - sl.duration));
      globalDayLoad.set(sl.day, Math.max(0, (globalDayLoad.get(sl.day) ?? 0) - sl.duration));
    }
  };

  pinnedSlots.forEach((sl) => markSlot(sl, true));

  const getValidCandidates = (block: WorkloadBlock) => {
    const teacher = teacherMap.get(block.teacherId);
    if (!teacher) return [];
    const allowedPeriods = getPeriodsForShift(block.classShift, config.morningPeriods);
    const teacherPeriods = new Set(getPeriodsForShift(teacher.shift, config.morningPeriods));
    const roomChoices = block.requiresLab ? config.labRooms : [block.homeroomId];

    const candidates: Array<{ day: DayOfWeek; period: PeriodCode; roomId: string; penalty: number }> = [];

    for (const day of DAYS_OF_WEEK) {
      if (!teacher.workingDays.includes(day)) continue;
      if (classSubDayOcc.has(`${block.classCode}|${block.subjectCode}|${day}`)) continue;

      for (const period of allowedPeriods) {
        if (!teacherPeriods.has(period)) continue;
        // Saturday afternoon permanently FREE
        if (day === 'Sat' && PERIOD_META[period].shift === 'PM') continue;

        const periods = getCoveredPeriods({ period, duration: block.duration }, config.morningPeriods);
        if (block.duration === 2 && periods.length < 2) continue; // prevent lunch cross or end of shift overflow
        if (periods.some((p) => !teacherPeriods.has(p) || (day === 'Sat' && PERIOD_META[p].shift === 'PM')))
          continue;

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
        // 1. Daily load balancing (avoid packing Mon-Wed)
        penalty += (classDayLoad.get(`${block.classCode}|${day}`) ?? 0) * 6;
        penalty += (teacherDayLoad.get(`${block.teacherId}|${day}`) ?? 0) * 5;
        penalty += (globalDayLoad.get(day) ?? 0) * 0.4;

        // 2. Teacher idle gap minimization
        const existingTeacherOrders: number[] = [];
        for (const pCheck of getPeriodsForShift('BOTH', config.morningPeriods)) {
          if (teacherOcc.has(`${block.teacherId}|${day}|${pCheck}`)) {
            existingTeacherOrders.push(PERIOD_META[pCheck].order);
          }
        }
        if (existingTeacherOrders.length > 0) {
          const newMin = PERIOD_META[periods[0]].order;
          const newMax = PERIOD_META[periods[periods.length - 1]].order;
          const minGap = Math.min(
            ...existingTeacherOrders.map((o) =>
              o < newMin ? newMin - o - 1 : o > newMax ? o - newMax - 1 : 0
            )
          );
          if (minGap > 0) penalty += minGap * 14;
          // Mild penalty for >3 consecutive hours
          if (existingTeacherOrders.length + block.duration > 3) penalty += 9;
        }

        // 3. Subject Time-of-Day Preference (PE prefers M1 or A2; core prefers AM)
        if (block.subjectCode === 'pe') {
          if (period === 'M1' || period === 'A2') penalty -= 6;
          else penalty += 8;
        }
        if (HEAVY_SUBJECTS.has(block.subjectCode)) {
          if (PERIOD_META[period].shift === 'AM' && PERIOD_META[period].order <= 3) penalty -= 3;
          if (PERIOD_META[period].shift === 'PM') penalty += 5;
        }

        // 4. Cognitive load: avoid stacking 3 consecutive heavy subjects in same shift
        if (HEAVY_SUBJECTS.has(block.subjectCode)) {
          const prevHeavy = placed.filter(
            (sl) =>
              sl.classCode === block.classCode &&
              sl.day === day &&
              HEAVY_SUBJECTS.has(sl.subjectCode) &&
              PERIOD_META[sl.period].shift === PERIOD_META[period].shift
          ).length;
          if (prevHeavy >= 2) penalty += 10;
        }

        candidates.push({ day, period, roomId: freeRoom, penalty });
      }
    }

    candidates.sort((a, b) => a.penalty - b.penalty);
    return candidates;
  };

  // Dynamic MRV loop: repeatedly select unplaced block with FEWEST legal remaining slots
  const remaining = [...blocks];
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
      const newSlot: TimetableSlot = {
        semester,
        id: `auto-${semester}-${block.id}-${Date.now().toString(36).slice(-4)}`,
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

    // Attempt 1-Step Repair Swap: relocate one blocking unpinned slot to another free slot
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
        // Temporarily lift blocker
        markSlot(blocker, false);
        const blockerIdx = placed.indexOf(blocker);
        placed.splice(blockerIdx, 1);

        const candsNow = getValidCandidates(block);
        if (candsNow.length > 0) {
          const target = candsNow[0];
          const placedTarget: TimetableSlot = {
            semester,
            id: `swap-${semester}-${block.id}`,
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

          // Try re-placing blocker
          const blockerBlock: WorkloadBlock = {
            id: blocker.id,
            classCode: blocker.classCode,
            grade: block.grade,
            classShift: classes.find((c) => c.classCode === blocker.classCode)?.shift ?? 'BOTH',
            subjectCode: blocker.subjectCode,
            teacherId: blocker.teacherId,
            requiresLab: config.labRooms.includes(blocker.roomId),
            duration: blocker.duration,
            homeroomId: classes.find((c) => c.classCode === blocker.classCode)?.roomName || `RM-${blocker.classCode}`,
          };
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
          } else {
            // Undo swap
            placed.pop();
            markSlot(placedTarget, false);
          }
        }
        // Restore blocker
        placed.splice(blockerIdx, 0, blocker);
        markSlot(blocker, true);
      }
    }

    if (repaired) continue;

    // Optional Split Fallback: split 2h block into 1+1 if policy enabled
    if (block.duration === 2 && config.allowSplit2h) {
      remaining.push(
        { ...block, id: `${block.id}-a`, duration: 1 },
        { ...block, id: `${block.id}-b`, duration: 1 }
      );
      splitFallbacks++;
      continue;
    }

    unplaced.push({
      classCode: block.classCode,
      subjectCode: block.subjectCode,
      teacherId: block.teacherId,
      duration: block.duration,
      reason: block.requiresLab
        ? 'No free Computer Lab + teacher + class slot available'
        : 'Teacher/class schedule saturated under current working days & shift',
    });
  }

  // Evaluate quality metrics: hard conflicts, idle gaps, day distribution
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
          // Ignore natural lunch break gap between AM (<=5) and PM (>=6)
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

  const dayVals = Object.values(dayDistribution);
  const avgDay = dayVals.reduce((a, b) => a + b, 0) / dayVals.length;
  const variance = dayVals.reduce((s, v) => s + Math.abs(v - avgDay), 0);
  const softPenaltyScore = Math.round(teacherIdleGaps * 10 + variance * 2 + unplaced.length * 50);

  return {
    slots: placed,
    placedBlocks: blocks.length - unplaced.length,
    totalBlocks: blocks.length,
    unplaced,
    swapRecoveries,
    splitFallbacks,
    hardConflicts: 0,
    teacherIdleGaps,
    softPenaltyScore,
    dayDistribution,
    elapsedMs: Math.round(performance.now() - start),
  };
}
