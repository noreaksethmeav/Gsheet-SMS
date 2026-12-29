import {
  EXAM_TERMS,
  MENTION_ORDER,
  getMoeysMentionFrom50,
  getSubjectMention,
  normalizeClassType,
  resolveClassType,
} from '../constants/moeys';
import type {
  ClassBreakdownRow,
  CurriculumProfile,
  EvaluatedStudentRow,
  ExamFilterState,
  MentionGrade,
  SchoolClass,
  ScoreRecord,
  Student,
  SubjectAFSummaryRow,
  SubjectDef,
} from '../types/school';

export const DEFAULT_EXAM_FILTERS: ExamFilterState = {
  gradeFilter: 'ALL',
  classSelection: 'ALL',
  trackFilter: 'ALL',
  semesterFilter: 'ALL',
  termId: 'nov',
  subjectFilter: 'ALL',
  genderFilter: 'ALL',
  mentionFilter: 'ALL',
  passFailFilter: 'ALL',
  topNFilter: 'ALL',
  studentSearch: '',
};

/** Build empty mention tally map */
function emptyMentions(): Record<MentionGrade, { total: number; female: number }> {
  return {
    A: { total: 0, female: 0 },
    B: { total: 0, female: 0 },
    C: { total: 0, female: 0 },
    D: { total: 0, female: 0 },
    E: { total: 0, female: 0 },
    F: { total: 0, female: 0 },
  };
}

/** Return valid Exam Terms for the selected Semester filter */
export function getAvailableTermsForSemester(semesterFilter: 'ALL' | 1 | 2) {
  if (semesterFilter === 'ALL') return EXAM_TERMS;
  return EXAM_TERMS.filter((t) => t.semester === semesterFilter);
}

/** Resolve target classes matching gradeFilter, trackFilter, and classSelection */
export function resolveTargetClasses(
  authorizedClasses: SchoolClass[],
  filters: ExamFilterState
): SchoolClass[] {
  let pool = authorizedClasses.filter((c) => c.status === 'ACTIVE');

  if (filters.gradeFilter !== 'ALL') {
    pool = pool.filter((c) => c.grade === filters.gradeFilter);
  }
  if (filters.trackFilter !== 'ALL') {
    pool = pool.filter((c) => c.track === filters.trackFilter);
  }

  if (filters.classSelection === 'ALL') {
    return pool;
  }
  if (filters.classSelection.startsWith('ALL_GRADE_')) {
    const g = Number(filters.classSelection.replace('ALL_GRADE_', ''));
    return pool.filter((c) => c.grade === g);
  }
  return pool.filter((c) => c.classCode === filters.classSelection);
}

/** Get enabled subjects & maxScore map for a class based on CurriculumProfiles + CL1/CL2/CL3 overrides */
export function getClassCurriculum(
  schoolClass: SchoolClass,
  curriculum: CurriculumProfile[],
  subjects: SubjectDef[]
): Array<{ subject: SubjectDef; maxScore: number; weeklyHours: number }> {
  const activeSubMap = new Map(subjects.filter((s) => s.isActive).map((s) => [s.code, s]));
  const classType = resolveClassType(schoolClass);

  // Merge base profile (classType === '') with any CL1/CL2/CL3-specific overrides
  const baseRows = curriculum.filter(
    (p) =>
      p.grade === schoolClass.grade &&
      p.track === schoolClass.track &&
      normalizeClassType(p.classType) === ''
  );
  const overrideRows = classType
    ? curriculum.filter(
        (p) =>
          p.grade === schoolClass.grade &&
          p.track === schoolClass.track &&
          normalizeClassType(p.classType) === classType
      )
    : [];

  if (baseRows.length > 0 || overrideRows.length > 0) {
    const merged = new Map<string, CurriculumProfile>();
    for (const p of baseRows) merged.set(p.subjectCode, p);
    for (const p of overrideRows) merged.set(p.subjectCode, p);

    return Array.from(merged.values())
      .filter((p) => p.isEnabled)
      .map((p) => {
        const sub = activeSubMap.get(p.subjectCode);
        if (!sub) return null;
        return { subject: sub, maxScore: p.maxScore || sub.maxScore, weeklyHours: p.weeklyHours };
      })
      .filter((x): x is { subject: SubjectDef; maxScore: number; weeklyHours: number } => x !== null);
  }

  return subjects
    .filter((s) => s.isActive)
    .map((s) => ({ subject: s, maxScore: s.maxScore, weeklyHours: 2 }));
}

/** Assign competition ranks (1, 2, 2, 4) descending by numeric getter */
function assignCompetitionRanks<T>(
  items: T[],
  getScore: (item: T) => number | null,
  assign: (item: T, rank: number | null) => void
) {
  const withScore = items
    .map((item) => ({ item, score: getScore(item) }))
    .filter((x): x is { item: T; score: number } => x.score !== null);

  withScore.sort((a, b) => b.score - a.score);

  let currentRank = 0;
  let lastScore: number | null = null;
  withScore.forEach((entry, idx) => {
    if (lastScore === null || Math.abs(entry.score - lastScore) > 0.0001) {
      currentRank = idx + 1;
      lastScore = entry.score;
    }
    assign(entry.item, currentRank);
  });

  items.forEach((item) => {
    if (getScore(item) === null) assign(item, null);
  });
}

/**
 * Evaluate a single student's score for a specific term & subject,
 * automatically computing Semester 1, Semester 2, and Annual aggregates.
 */
export function lookupTermSubjectScore(
  studentId: string,
  subjectCode: string,
  termId: string,
  scoreIndex: Map<string, number>
): number | null {
  const termDef = EXAM_TERMS.find((t) => t.id === termId);
  if (!termDef || !termDef.isAggregate) {
    const val = scoreIndex.get(`${studentId}|${termId}|${subjectCode}`);
    return val !== undefined ? val : null;
  }

  if (termId === 'annual') {
    const s1 = lookupTermSubjectScore(studentId, subjectCode, 's1_result', scoreIndex);
    const s2 = lookupTermSubjectScore(studentId, subjectCode, 's2_result', scoreIndex);
    const vals = [s1, s2].filter((v): v is number => v !== null);
    if (vals.length === 0) return null;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  }

  const constituents = termDef.constituentTerms ?? [];
  const vals = constituents
    .map((tid) => scoreIndex.get(`${studentId}|${tid}|${subjectCode}`))
    .filter((v): v is number => v !== undefined);
  if (vals.length === 0) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

export interface ComputedCohortAnalytics {
  targetClasses: SchoolClass[];
  isMultiClass: boolean;
  isSubjectFocus: boolean;
  focusedSubject: SubjectDef | null;
  unionSubjects: SubjectDef[];
  scopedRows: EvaluatedStudentRow[];
  filteredRows: EvaluatedStudentRow[];
  classBreakdownRows: ClassBreakdownRow[];
  subjectAFSummaries: SubjectAFSummaryRow[];
  overallAFSummary: {
    evaluated: number;
    mentions: Record<MentionGrade, { total: number; female: number }>;
  };
  kpis: {
    totalStudents: number;
    evaluated: number;
    passed: number;
    failed: number;
    noScore: number;
    passRate: number;
    failRate: number;
    femalesTotal: number;
    femalesPassed: number;
    femalesPassRate: number;
    cohortAverage: number | null;
    highestScore: number | null;
    topStudentName: string;
  };
  activeFilterCount: number;
  filterSummaryText: string;
}

export function computeCohortAnalytics(params: {
  authorizedClasses: SchoolClass[];
  students: Student[];
  subjects: SubjectDef[];
  curriculum: CurriculumProfile[];
  scores: ScoreRecord[];
  academicYear: string;
  filters: ExamFilterState;
}): ComputedCohortAnalytics {
  const { authorizedClasses, students, subjects, curriculum, scores, academicYear, filters } = params;

  const targetClasses = resolveTargetClasses(authorizedClasses, filters);
  const isMultiClass = targetClasses.length > 1;
  const targetClassMap = new Map(targetClasses.map((c) => [c.classCode, c]));

  // Union of enabled subjects across target classes
  const unionSubjectMap = new Map<string, SubjectDef>();
  const classCurriculumMap = new Map<
    string,
    Array<{ subject: SubjectDef; maxScore: number; weeklyHours: number }>
  >();

  for (const cls of targetClasses) {
    const curr = getClassCurriculum(cls, curriculum, subjects);
    classCurriculumMap.set(cls.classCode, curr);
    for (const item of curr) {
      if (!unionSubjectMap.has(item.subject.code)) {
        unionSubjectMap.set(item.subject.code, item.subject);
      }
    }
  }
  const unionSubjects = subjects.filter((s) => unionSubjectMap.has(s.code));

  const isSubjectFocus =
    filters.subjectFilter !== 'ALL' && unionSubjectMap.has(filters.subjectFilter);
  const focusedSubject = isSubjectFocus ? unionSubjectMap.get(filters.subjectFilter) ?? null : null;

  // Build fast score lookup index scoped to academicYear
  const scoreIndex = new Map<string, number>();
  for (const sc of scores) {
    if (sc.academicYear === academicYear && targetClassMap.has(sc.classCode)) {
      scoreIndex.set(`${sc.studentId}|${sc.termId}|${sc.subjectCode}`, sc.score);
    }
  }

  // Evaluate EVERY active student in targetClasses using THEIR OWN class's curriculum & divisor
  const scopedRows: EvaluatedStudentRow[] = [];
  for (const student of students) {
    if (student.status !== 'ACTIVE') continue;
    const schoolClass = targetClassMap.get(student.classCode);
    if (!schoolClass) continue;

    const classCurr = classCurriculumMap.get(schoolClass.classCode) ?? [];
    const subjectScores: Record<string, number | null> = {};
    const subjectMaxes: Record<string, number> = {};
    const subjectMentions: Record<string, MentionGrade | null> = {};
    const enabledSubjects = classCurr.map((x) => x.subject.code);

    let sumScore = 0;
    let enteredCount = 0;
    const classTotalMax = classCurr.reduce((sum, entry) => sum + entry.maxScore, 0);

    for (const entry of classCurr) {
      const val = lookupTermSubjectScore(
        student.studentId,
        entry.subject.code,
        filters.termId,
        scoreIndex
      );
      subjectScores[entry.subject.code] = val;
      subjectMaxes[entry.subject.code] = entry.maxScore;
      if (val !== null) {
        subjectMentions[entry.subject.code] = getSubjectMention(val, entry.maxScore);
        sumScore += val;
        enteredCount++;
      } else {
        subjectMentions[entry.subject.code] = null;
      }
    }

    // Official MoEYS per-class coefficient normalized onto the 50-point scale (full classTotalMax / 50)
    // Using the full class curriculum divisor prevents missing subjects from inflating average/rank.
    const divisor = classTotalMax > 0 ? classTotalMax / 50 : 0;
    const total = enteredCount > 0 ? sumScore : null;
    const average = enteredCount > 0 && divisor > 0 ? sumScore / divisor : null;
    const mention = average !== null ? getMoeysMentionFrom50(average) : null;
    const status: 'pass' | 'fail' | 'no_score' =
      average === null ? 'no_score' : average + 1e-9 >= 25 ? 'pass' : 'fail';

    // Focused subject calculations
    const fCode = focusedSubject?.code ?? null;
    const fScore = fCode !== null ? subjectScores[fCode] ?? null : null;
    const fMax = fCode !== null ? subjectMaxes[fCode] ?? null : null;
    const fNorm50 = fScore !== null && fMax && fMax > 0 ? (fScore / fMax) * 50 : null;
    const fMention = fCode !== null ? subjectMentions[fCode] ?? null : null;
    const fStatus: 'pass' | 'fail' | 'no_score' =
      fNorm50 === null ? 'no_score' : fNorm50 + 1e-9 >= 25 ? 'pass' : 'fail';

    scopedRows.push({
      student,
      schoolClass,
      classCode: schoolClass.classCode,
      track: schoolClass.track,
      subjectScores,
      subjectMaxes,
      subjectMentions,
      enabledSubjects,
      activeSubjectCount: enteredCount,
      divisor,
      total,
      average,
      mention,
      status,
      subjectScore: fScore,
      subjectMax: fMax,
      subjectNormalized50: fNorm50,
      subjectMention: fMention,
      subjectStatus: fStatus,
      overallRank: null,
      focusedRank: null,
      activeRank: null,
      activeMention: isSubjectFocus ? fMention : mention,
      activeStatus: isSubjectFocus ? fStatus : status,
    });
  }

  // Assign competition ranks across scoped cohort BEFORE display filters
  assignCompetitionRanks(
    scopedRows,
    (r) => r.average,
    (r, rank) => {
      r.overallRank = rank;
    }
  );

  if (isSubjectFocus) {
    assignCompetitionRanks(
      scopedRows,
      (r) => r.subjectNormalized50,
      (r, rank) => {
        r.focusedRank = rank;
      }
    );
  }

  for (const r of scopedRows) {
    r.activeRank = isSubjectFocus ? r.focusedRank : r.overallRank;
  }

  // Apply student & performance display filters (Gender, Mention, Pass/Fail, Search, Top-N)
  const query = filters.studentSearch.trim().toLowerCase();
  const filteredRows = scopedRows.filter((r) => {
    if (filters.genderFilter !== 'ALL' && r.student.gender !== filters.genderFilter) {
      return false;
    }
    if (filters.mentionFilter !== 'ALL' && r.activeMention !== filters.mentionFilter) {
      return false;
    }
    if (filters.passFailFilter !== 'ALL' && r.activeStatus !== filters.passFailFilter) {
      return false;
    }
    if (query) {
      const hay =
        `${r.student.studentId} ${r.student.khmerName} ${r.student.englishName} ${r.classCode}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    if (filters.topNFilter !== 'ALL') {
      if (r.activeRank === null || r.activeRank > filters.topNFilter) return false;
    }
    return true;
  });

  // Sort filtered rows by activeRank ascending (unranked last), then class & name
  filteredRows.sort((a, b) => {
    if (a.activeRank !== null && b.activeRank !== null) {
      if (a.activeRank !== b.activeRank) return a.activeRank - b.activeRank;
    } else if (a.activeRank !== null) return -1;
    else if (b.activeRank !== null) return 1;
    if (a.classCode !== b.classCode) return a.classCode.localeCompare(b.classCode, undefined, { numeric: true });
    return a.student.khmerName.localeCompare(b.student.khmerName);
  });

  // KPI strip computed strictly over filteredRows
  const evaluatedRows = filteredRows.filter((r) => r.activeStatus !== 'no_score');
  const passedRows = filteredRows.filter((r) => r.activeStatus === 'pass');
  const failedRows = filteredRows.filter((r) => r.activeStatus === 'fail');
  const noScoreRows = filteredRows.filter((r) => r.activeStatus === 'no_score');
  const femalesRows = filteredRows.filter((r) => r.student.gender === 'F');
  const femalesPassedRows = femalesRows.filter((r) => r.activeStatus === 'pass');

  const getMetricValue = (r: EvaluatedStudentRow) =>
    isSubjectFocus ? r.subjectScore : r.average;

  const metricVals = evaluatedRows
    .map(getMetricValue)
    .filter((v): v is number => v !== null);
  const cohortAverage =
    metricVals.length > 0 ? metricVals.reduce((a, b) => a + b, 0) / metricVals.length : null;
  const highestScore = metricVals.length > 0 ? Math.max(...metricVals) : null;
  const topRow = evaluatedRows.find((r) => getMetricValue(r) === highestScore) ?? null;

  // Per-Class Comparison Breakdown (computed over filteredRows)
  const classBreakdownRows: ClassBreakdownRow[] = targetClasses.map((cls) => {
    const rows = filteredRows.filter((r) => r.classCode === cls.classCode);
    const ev = rows.filter((r) => r.activeStatus !== 'no_score');
    const pa = rows.filter((r) => r.activeStatus === 'pass');
    const fa = rows.filter((r) => r.activeStatus === 'fail');
    const fe = rows.filter((r) => r.student.gender === 'F');
    const fePa = fe.filter((r) => r.activeStatus === 'pass');
    const mentions = emptyMentions();

    for (const r of rows) {
      if (r.activeMention) {
        mentions[r.activeMention].total++;
        if (r.student.gender === 'F') mentions[r.activeMention].female++;
      }
    }

    const vals = ev.map(getMetricValue).filter((v): v is number => v !== null);
    const avgScore = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    const high = vals.length > 0 ? Math.max(...vals) : null;
    const top = ev.find((r) => getMetricValue(r) === high) ?? null;

    return {
      schoolClass: cls,
      classCode: cls.classCode,
      track: cls.track,
      totalStudents: rows.length,
      females: fe.length,
      evaluated: ev.length,
      passed: pa.length,
      failed: fa.length,
      noScore: rows.length - ev.length,
      femalesPassed: fePa.length,
      passRate: ev.length > 0 ? (pa.length / ev.length) * 100 : 0,
      avgScore,
      highestScore: high,
      topStudentName: top ? top.student.khmerName : '—',
      topStudentId: top ? top.student.studentId : '',
      mentions,
    };
  });

  // Per-Subject A–F Matrix (single focused subject if active, else all union subjects)
  const matrixSubjects = isSubjectFocus && focusedSubject ? [focusedSubject] : unionSubjects;
  const subjectAFSummaries: SubjectAFSummaryRow[] = matrixSubjects.map((sub) => {
    const mentions = emptyMentions();
    let totalWithScore = 0;
    let scoreSum = 0;
    let passedCount = 0;
    let applicableTotal = 0;

    for (const r of filteredRows) {
      if (!r.enabledSubjects.includes(sub.code)) continue;
      applicableTotal++;
      const score = r.subjectScores[sub.code];
      const mention = r.subjectMentions[sub.code];
      if (score !== null && score !== undefined && mention) {
        totalWithScore++;
        scoreSum += score;
        if (mention !== 'F') passedCount++;
        mentions[mention].total++;
        if (r.student.gender === 'F') mentions[mention].female++;
      }
    }

    return {
      subject: sub,
      evaluated: totalWithScore,
      totalStudents: applicableTotal,
      meanScore: totalWithScore > 0 ? scoreSum / totalWithScore : null,
      passRate: totalWithScore > 0 ? (passedCount / totalWithScore) * 100 : 0,
      mentions,
    };
  });

  // Overall A–F summary across filtered cohort
  const overallMentions = emptyMentions();
  let overallEvaluated = 0;
  for (const r of filteredRows) {
    if (r.activeMention) {
      overallEvaluated++;
      overallMentions[r.activeMention].total++;
      if (r.student.gender === 'F') overallMentions[r.activeMention].female++;
    }
  }

  // Build active filter count & human-readable summary string for exports/print headers
  const parts: string[] = [];
  let activeFilterCount = 0;
  if (filters.gradeFilter !== 'ALL') {
    activeFilterCount++;
    parts.push(`Grade ${filters.gradeFilter}`);
  }
  if (filters.classSelection !== 'ALL' && !filters.classSelection.startsWith('ALL_GRADE_')) {
    activeFilterCount++;
    parts.push(`Class ${filters.classSelection}`);
  }
  if (filters.trackFilter !== 'ALL') {
    activeFilterCount++;
    parts.push(filters.trackFilter.charAt(0).toUpperCase() + filters.trackFilter.slice(1));
  }
  if (filters.semesterFilter !== 'ALL') {
    activeFilterCount++;
    parts.push(`Semester ${filters.semesterFilter}`);
  }
  if (focusedSubject) {
    activeFilterCount++;
    parts.push(`Subject: ${focusedSubject.englishName}`);
  }
  if (filters.genderFilter !== 'ALL') {
    activeFilterCount++;
    parts.push(filters.genderFilter === 'F' ? 'Female' : 'Male');
  }
  if (filters.mentionFilter !== 'ALL') {
    activeFilterCount++;
    parts.push(`Mention ${filters.mentionFilter}`);
  }
  if (filters.passFailFilter !== 'ALL') {
    activeFilterCount++;
    parts.push(
      filters.passFailFilter === 'pass'
        ? 'Passed'
        : filters.passFailFilter === 'fail'
          ? 'Failed'
          : 'No Score'
    );
  }
  if (filters.topNFilter !== 'ALL') {
    activeFilterCount++;
    parts.push(`Top ${filters.topNFilter}`);
  }
  if (query) {
    activeFilterCount++;
    parts.push(`Search: "${filters.studentSearch.trim()}"`);
  }

  const termLabel = EXAM_TERMS.find((t) => t.id === filters.termId)?.labelEn ?? filters.termId;
  const scopeLabel =
    filters.classSelection === 'ALL'
      ? filters.gradeFilter === 'ALL'
        ? 'All Classes'
        : `All — Grade ${filters.gradeFilter}`
      : filters.classSelection.startsWith('ALL_GRADE_')
        ? `All — Grade ${filters.classSelection.replace('ALL_GRADE_', '')}`
        : filters.classSelection;

  const filterSummaryText = [scopeLabel, termLabel, ...parts.filter((p) => p !== `Class ${scopeLabel}`)]
    .filter(Boolean)
    .join(' · ');

  return {
    targetClasses,
    isMultiClass,
    isSubjectFocus,
    focusedSubject,
    unionSubjects,
    scopedRows,
    filteredRows,
    classBreakdownRows,
    subjectAFSummaries,
    overallAFSummary: {
      evaluated: overallEvaluated,
      mentions: overallMentions,
    },
    kpis: {
      totalStudents: filteredRows.length,
      evaluated: evaluatedRows.length,
      passed: passedRows.length,
      failed: failedRows.length,
      noScore: noScoreRows.length,
      passRate: evaluatedRows.length > 0 ? (passedRows.length / evaluatedRows.length) * 100 : 0,
      failRate: evaluatedRows.length > 0 ? (failedRows.length / evaluatedRows.length) * 100 : 0,
      femalesTotal: femalesRows.length,
      femalesPassed: femalesPassedRows.length,
      femalesPassRate: femalesRows.length > 0 ? (femalesPassedRows.length / femalesRows.length) * 100 : 0,
      cohortAverage,
      highestScore,
      topStudentName: topRow ? topRow.student.khmerName : '—',
    },
    activeFilterCount,
    filterSummaryText,
  };
}

export function formatMentionCountPair(pair: { total: number; female: number }): string {
  return `${pair.total} (${pair.female})`;
}

export { MENTION_ORDER };
