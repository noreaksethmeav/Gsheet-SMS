import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  CalendarClock,
  ClipboardCheck,
  Database,
  FileEdit,
  IdCard,
  Lock,
  MapPin,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import {
  EXAM_TERMS,
  MENTION_META,
  MENTION_ORDER,
  SCHOOL_NAME_EN,
  SCHOOL_NAME_KM,
  SHEET_TABS,
  getLocalizedSubjectName,
  getMentionLabel,
  getMoeysMentionFrom50,
  getSchoolName,
  getTermLabel,
  getTrackLabel,
} from '../constants/moeys';
import { useLanguage } from '../i18n/LanguageContext';
import { DEFAULT_EXAM_FILTERS, computeCohortAnalytics } from '../utils/analytics';
import { resolveScoreInputScope } from '../utils/teacherSync';
import { runFeasibilityAudit } from '../utils/timetableSolver';
import type {
  ClassBreakdownRow,
  SchoolDatabase,
  TeacherAccountMismatch,
  UserRole,
} from '../types/school';

type MapMetric = 'passRate' | 'avgScore' | 'students';
type SecondaryChartMode = 'enrollment' | 'classes';

function getHeatmapTone(
  row: ClassBreakdownRow | undefined,
  metric: MapMetric,
  maxStudents: number,
  noScoresLabel = 'No scores'
): { bg: string; border: string; text: string; label: string } {
  if (!row) {
    return {
      bg: '#F8F5F0',
      border: '#E5DAC8',
      text: '#7A6A5E',
      label: '—',
    };
  }
  if (metric === 'students') {
    const ratio = maxStudents > 0 ? row.totalStudents / maxStudents : 0;
    if (ratio >= 0.8) {
      return { bg: '#59131A', border: '#460E14', text: '#FFFFFF', label: `${row.totalStudents}` };
    }
    if (ratio >= 0.55) {
      return { bg: '#8A2430', border: '#721821', text: '#FFFFFF', label: `${row.totalStudents}` };
    }
    if (ratio >= 0.3) {
      return { bg: '#EBD3B0', border: '#D4A56A', text: '#4A2520', label: `${row.totalStudents}` };
    }
    return { bg: '#F6EFE4', border: '#DFCEB8', text: '#5A463B', label: `${row.totalStudents}` };
  }

  if (row.evaluated === 0) {
    return {
      bg: '#F3EFEA',
      border: '#DED5CA',
      text: '#6E6259',
      label: noScoresLabel,
    };
  }

  if (metric === 'passRate') {
    const p = row.passRate;
    if (p >= 90) {
      return { bg: '#065F46', border: '#047857', text: '#FFFFFF', label: `${p.toFixed(0)}%` };
    }
    if (p >= 75) {
      return { bg: '#0F766E', border: '#0D9488', text: '#FFFFFF', label: `${p.toFixed(0)}%` };
    }
    if (p >= 60) {
      return { bg: '#B45309', border: '#D97706', text: '#FFFFFF', label: `${p.toFixed(0)}%` };
    }
    return { bg: '#9F1239', border: '#BE123C', text: '#FFFFFF', label: `${p.toFixed(0)}%` };
  }

  const avg = row.avgScore ?? 0;
  if (avg >= 40) {
    return { bg: '#065F46', border: '#047857', text: '#FFFFFF', label: avg.toFixed(1) };
  }
  if (avg >= 32) {
    return { bg: '#0F766E', border: '#0D9488', text: '#FFFFFF', label: avg.toFixed(1) };
  }
  if (avg >= 25) {
    return { bg: '#B45309', border: '#D97706', text: '#FFFFFF', label: avg.toFixed(1) };
  }
  return { bg: '#9F1239', border: '#BE123C', text: '#FFFFFF', label: avg.toFixed(1) };
}

export function DashboardHomeView({
  db,
  mismatches,
  activeRole = 'SUPER_ADMIN',
  activeTeacherId = null,
  isTeacherPhoneSession = false,
  onNavigate,
  onOpenReconcile,
}: {
  db: SchoolDatabase;
  mismatches: TeacherAccountMismatch[];
  activeRole?: UserRole;
  activeTeacherId?: string | null;
  isTeacherPhoneSession?: boolean;
  onNavigate: (key: string) => void;
  onOpenReconcile: () => void;
}) {
  const { lang, t, pick } = useLanguage();
  const isTeacherView = isTeacherPhoneSession || activeRole === 'TEACHER';

  const currentTeacher = isTeacherView
    ? (activeTeacherId
        ? db.teachers.find((t) => t.teacherId === activeTeacherId)
        : db.teachers[0]) ?? null
    : null;

  const teacherScope = isTeacherView
    ? resolveScoreInputScope({
        role: 'TEACHER',
        activeTeacherId,
        teachers: db.teachers,
        accounts: db.accounts,
        allClasses: db.classes,
        subjects: db.subjects,
      })
    : null;

  const authorizedClasses = useMemo(
    () =>
      (isTeacherView ? teacherScope?.allowedClasses ?? [] : db.classes).filter(
        (c) => c.status === 'ACTIVE'
      ),
    [isTeacherView, teacherScope, db.classes]
  );

  // Pick the term with the highest score count in the active academic year by default
  const availableTerms = useMemo(() => {
    const counts = new Map<string, number>();
    for (const sc of db.scores) {
      if (sc.academicYear === db.config.activeAcademicYear) {
        counts.set(sc.termId, (counts.get(sc.termId) ?? 0) + 1);
      }
    }
    if (counts.size === 0) {
      for (const sc of db.scores) {
        counts.set(sc.termId, (counts.get(sc.termId) ?? 0) + 1);
      }
    }
    const populated = EXAM_TERMS.filter((t) => !t.isAggregate && (counts.get(t.id) ?? 0) > 0)
      .map((t) => ({ ...t, scoreCount: counts.get(t.id) ?? 0 }));
    if (populated.length > 0) return populated;
    return EXAM_TERMS.filter((t) => !t.isAggregate).slice(0, 5).map((t) => ({ ...t, scoreCount: 0 }));
  }, [db.scores, db.config.activeAcademicYear]);

  const defaultTermId = useMemo(() => {
    const best = [...availableTerms].sort((a, b) => b.scoreCount - a.scoreCount)[0];
    return best?.id ?? 'nov';
  }, [availableTerms]);

  const [selectedTermId, setSelectedTermId] = useState<string>('');
  const [gradeFilter, setGradeFilter] = useState<'ALL' | number>('ALL');
  const [mapMetric, setMapMetric] = useState<MapMetric>('passRate');
  const [selectedClassCode, setSelectedClassCode] = useState<string | null>(null);
  const [secondaryChartMode, setSecondaryChartMode] = useState<SecondaryChartMode>('enrollment');

  const effectiveTermId =
    selectedTermId && availableTerms.some((t) => t.id === selectedTermId)
      ? selectedTermId
      : defaultTermId;

  const activeTermMeta = EXAM_TERMS.find((t) => t.id === effectiveTermId);

  // Pick academic year that actually has scores if active year has none
  const effectiveYear = useMemo(() => {
    if (db.scores.some((sc) => sc.academicYear === db.config.activeAcademicYear)) {
      return db.config.activeAcademicYear;
    }
    return db.scores[0]?.academicYear ?? db.config.activeAcademicYear;
  }, [db.scores, db.config.activeAcademicYear]);

  const cohort = useMemo(
    () =>
      computeCohortAnalytics({
        authorizedClasses,
        students: db.students,
        subjects: db.subjects,
        curriculum: db.curriculum,
        scores: db.scores,
        academicYear: effectiveYear,
        filters: {
          ...DEFAULT_EXAM_FILTERS,
          gradeFilter,
          termId: effectiveTermId,
        },
      }),
    [authorizedClasses, db.students, db.subjects, db.curriculum, db.scores, effectiveYear, gradeFilter, effectiveTermId]
  );

  // Full un-filtered class breakdown map for spatial campus heatmap
  const campusCohort = useMemo(
    () =>
      gradeFilter === 'ALL'
        ? cohort
        : computeCohortAnalytics({
            authorizedClasses,
            students: db.students,
            subjects: db.subjects,
            curriculum: db.curriculum,
            scores: db.scores,
            academicYear: effectiveYear,
            filters: {
              ...DEFAULT_EXAM_FILTERS,
              termId: effectiveTermId,
            },
          }),
    [gradeFilter, cohort, authorizedClasses, db.students, db.subjects, db.curriculum, db.scores, effectiveYear, effectiveTermId]
  );

  const breakdownByCode = useMemo(() => {
    const m = new Map<string, ClassBreakdownRow>();
    for (const r of campusCohort.classBreakdownRows) m.set(r.classCode, r);
    return m;
  }, [campusCohort.classBreakdownRows]);

  const maxClassStudents = useMemo(
    () => Math.max(1, ...campusCohort.classBreakdownRows.map((r) => r.totalStudents)),
    [campusCohort.classBreakdownRows]
  );

  // Campus geographic wings grouped architecturally
  const campusZones = useMemo(() => {
    const byGrade = (grades: number[]) =>
      authorizedClasses
        .filter((c) => grades.includes(c.grade))
        .sort((a, b) => a.classCode.localeCompare(b.classCode, undefined, { numeric: true }));

    return [
      {
        id: 'north_junior',
        title: pick('North Wing', 'អគារខាងជើង', '北翼教学楼'),
        subtitle: pick('Lower Secondary · Grades 7–8', 'មធ្យមសិក្សាបឋមភូមិ · ថ្នាក់ទី ៧–៨', '初中 · 7–8年级'),
        classes: byGrade([7, 8]),
      },
      {
        id: 'east_mid',
        title: pick('East Wing', 'អគារខាងកើត', '东翼教学楼'),
        subtitle: pick('Grade 9 & Grade 10 General', 'ថ្នាក់ទី ៩ និងទី ១០ ទូទៅ', '9年级与10年级通识'),
        classes: byGrade([9, 10]),
      },
      {
        id: 'west_senior',
        title: pick('West Wing', 'អគារខាងលិច', '西翼教学楼'),
        subtitle: pick('Upper Secondary · Grades 11–12', 'មធ្យមសិក្សាទុតិយភូមិ · ថ្នាក់ទី ១១–១២', '高中 · 11–12年级'),
        classes: byGrade([11, 12]),
      },
    ].filter((z) => z.classes.length > 0);
  }, [authorizedClasses, lang]);

  const activeZoneClass = useMemo(() => {
    if (selectedClassCode) {
      return breakdownByCode.get(selectedClassCode) ?? null;
    }
    return cohort.classBreakdownRows.find((r) => r.evaluated > 0) ?? cohort.classBreakdownRows[0] ?? null;
  }, [selectedClassCode, breakdownByCode, cohort.classBreakdownRows]);

  const activeZoneHomeroom = useMemo(() => {
    if (!activeZoneClass) return null;
    const cls = activeZoneClass.schoolClass;
    return (
      db.teachers.find(
        (t) =>
          (cls.homeroomTeacherId && t.teacherId === cls.homeroomTeacherId) ||
          t.homeroomClass === cls.classCode
      ) ?? null
    );
  }, [activeZoneClass, db.teachers]);

  // A–F Donut data
  const mentionPieData = useMemo(
    () =>
      MENTION_ORDER.map((m) => ({
        grade: m,
        name: `${m} · ${MENTION_META[m].labelEn}`,
        labelKm: MENTION_META[m].labelKm,
        value: cohort.overallAFSummary.mentions[m].total,
        female: cohort.overallAFSummary.mentions[m].female,
        color: MENTION_META[m].barColor,
      })).filter((d) => d.value > 0),
    [cohort.overallAFSummary]
  );

  // Subject mean performance normalized to /50 scale
  const subjectChartData = useMemo(
    () =>
      cohort.subjectAFSummaries
        .filter((s) => s.evaluated > 0 && s.meanScore !== null)
        .map((s) => {
          const max = s.subject.maxScore || 50;
          const avg50 = Math.min(50, Math.round(((s.meanScore ?? 0) / max) * 500) / 10);
          return {
            subject: getLocalizedSubjectName(s.subject, lang, true),
            fullName: getLocalizedSubjectName(s.subject, lang, false),
            avg50,
            passRate: Number(s.passRate.toFixed(1)),
            evaluated: s.evaluated,
          };
        })
        .sort((a, b) => b.avg50 - a.avg50),
    [cohort.subjectAFSummaries, lang]
  );

  // Enrollment by grade (Male vs Female stacked)
  const enrollmentByGradeData = useMemo(() => {
    const classGradeMap = new Map(authorizedClasses.map((c) => [c.classCode, c.grade]));
    const buckets = new Map<number, { grade: string; male: number; female: number }>();
    for (const g of [7, 8, 9, 10, 11, 12]) {
      buckets.set(g, { grade: `G${g}`, male: 0, female: 0 });
    }
    for (const st of db.students) {
      if (st.status !== 'ACTIVE') continue;
      const g = classGradeMap.get(st.classCode);
      if (!g) continue;
      const row = buckets.get(g);
      if (!row) continue;
      if (st.gender === 'F') row.female++;
      else row.male++;
    }
    return Array.from(buckets.values()).filter((b) => b.male + b.female > 0);
  }, [authorizedClasses, db.students]);

  // Top/All class averages bar data
  const classAvgChartData = useMemo(
    () =>
      cohort.classBreakdownRows
        .filter((r) => r.evaluated > 0 && r.avgScore !== null)
        .sort((a, b) => (b.avgScore ?? 0) - (a.avgScore ?? 0))
        .slice(0, 12)
        .map((r) => ({
          classCode: r.classCode,
          avg50: Number((r.avgScore ?? 0).toFixed(1)),
          passRate: Number(r.passRate.toFixed(1)),
        })),
    [cohort.classBreakdownRows]
  );

  // Top 5 Honor Roll
  const honorRoll = useMemo(
    () =>
      cohort.filteredRows
        .filter((r) => r.average !== null)
        .sort((a, b) => (b.average ?? 0) - (a.average ?? 0))
        .slice(0, 5),
    [cohort.filteredRows]
  );

  const today = new Date().toISOString().slice(0, 10);
  const scopedClassCodes = new Set(authorizedClasses.map((c) => c.classCode));
  const activeStudentsCount = db.students.filter(
    (s) => s.status === 'ACTIVE' && scopedClassCodes.has(s.classCode)
  ).length;
  const activeFemalesCount = db.students.filter(
    (s) => s.status === 'ACTIVE' && s.gender === 'F' && scopedClassCodes.has(s.classCode)
  ).length;
  const todayAttendance = db.attendance.filter(
    (a) => a.date === today && scopedClassCodes.has(a.classCode)
  );
  const todayPresent = todayAttendance.filter((a) => a.status === 'PRESENT').length;

  const audit = !isTeacherView
    ? runFeasibilityAudit({
        classes: db.classes,
        subjects: db.subjects,
        curriculum: db.curriculum,
        teachers: db.teachers,
        accounts: db.accounts,
        config: db.config,
        existingPinned: db.timetable.filter(
          (s) => s.semester === db.config.activeSemester && (s.isPinned || s.isManualLock)
        ),
      })
    : null;

  const cohortMention =
    cohort.kpis.cohortAverage !== null ? getMoeysMentionFrom50(cohort.kpis.cohortAverage) : null;

  const activeTermLabel = activeTermMeta ? getTermLabel(activeTermMeta, lang) : effectiveTermId;

  const quickActions = [
    { key: 'score_input', label: t.menu.score_input, icon: FileEdit },
    { key: 'ranking_report', label: t.menu.ranking_report, icon: BarChart3 },
    ...(activeRole === 'SUPER_ADMIN'
      ? [{ key: 'student_cards', label: t.menu.student_cards, icon: IdCard }]
      : []),
    { key: 'attendance', label: t.menu.attendance, icon: ClipboardCheck },
    { key: 'auto_timetable', label: t.menu.auto_timetable, icon: CalendarClock },
    ...(!isTeacherPhoneSession
      ? [{ key: 'database_manager', label: t.menu.database_manager, icon: Database }]
      : []),
  ];

  return (
    <div className="space-y-6">
      {/* Header & Interactive Report Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E7DAC6] pb-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#721821]">{getSchoolName(lang)}</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            {isTeacherView
              ? pick('Teacher Reports Overview', 'ទំព័រដើម · របាយការណ៍គ្រូបង្រៀន', '教师报告总览')
              : pick('School Reports Overview', 'ទំព័រដើម · ទិដ្ឋភាពទូទៅសាលា', '学校数据总览')}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
            <span>{lang === 'en' ? SCHOOL_NAME_KM : SCHOOL_NAME_EN}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {pick(`Year ${effectiveYear}`, `ឆ្នាំ ${effectiveYear}`, `${effectiveYear} 学年`)}
            </span>
            <span aria-hidden="true">·</span>
            <span>{activeTermLabel}</span>
            {!isTeacherPhoneSession && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {pick(`${SHEET_TABS.length} Sheet tabs`, `${SHEET_TABS.length} ផ្ទាំង Sheet`, `${SHEET_TABS.length} 个工作表`)}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-lg bg-[#EFE7DA] p-1">
            {availableTerms.slice(0, 4).map((tItem) => (
              <button
                key={tItem.id}
                type="button"
                onClick={() => setSelectedTermId(tItem.id)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  effectiveTermId === tItem.id
                    ? 'bg-white text-[#59131A] shadow-sm'
                    : 'text-[#6A5248] hover:text-[#2B1512]'
                }`}
              >
                {getTermLabel(tItem, lang)}
              </button>
            ))}
          </div>

          <select
            aria-label={pick('Filter by grade', 'ច្រោះតាមកម្រិតថ្នាក់', '按年级筛选')}
            value={String(gradeFilter)}
            onChange={(e) => {
              const v = e.target.value;
              setGradeFilter(v === 'ALL' ? 'ALL' : Number(v));
              setSelectedClassCode(null);
            }}
            className="rounded-lg border border-[#DFCEB8] bg-white px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-[#721821] focus:outline-none"
          >
            <option value="ALL">{pick('All Grades (7–12)', 'គ្រប់កម្រិត (៧–១២)', '全部年级 (7–12)')}</option>
            {[7, 8, 9, 10, 11, 12].map((g) => (
              <option key={g} value={String(g)}>
                {pick(`Grade ${g}`, `ថ្នាក់ទី ${g}`, `${g}年级`)}
              </option>
            ))}
          </select>

          {!isTeacherPhoneSession && (
            <button
              type="button"
              onClick={() => onNavigate('settings_locks')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-[#FAF5EC] whitespace-nowrap shrink-0"
            >
              <Lock className="h-3.5 w-3.5" />
              {pick(`Locks: ${db.config.lockedTerms.length}`, `ចាក់សោ៖ ${db.config.lockedTerms.length}`, `已锁定：${db.config.lockedTerms.length}`)}
            </button>
          )}
        </div>
      </div>

      {/* Teacher Profile Strip (only when signed in as Teacher) */}
      {isTeacherView && currentTeacher && (
        <section className="rounded-xl border border-[#E7DAC6] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#D4A56A] bg-[#FAF3E8] text-[#59131A]">
                <UserCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-base font-bold text-slate-900">
                  {currentTeacher.fullName || currentTeacher.khmerName}
                </h2>
                <p className="font-mono text-xs text-slate-500">
                  ID {currentTeacher.teacherId} · {currentTeacher.subject || 'Teacher'} · Homeroom{' '}
                  {currentTeacher.homeroomClass || '—'} · Classes:{' '}
                  {currentTeacher.teachingClasses.join(', ') || 'None'}
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold text-emerald-700">
              {currentTeacher.status === 'active'
                ? pick('Active', 'កំពុងបង្រៀន', '在职')
                : pick('Inactive', 'អសកម្ម', '离职')}
            </span>
          </div>
        </section>
      )}

      {/* Primary 4-Column Tabular KPI Strip */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E7DAC6] bg-white p-4">
          <p className="text-xs font-medium text-slate-500">
            {isTeacherView
              ? pick('My Students', 'សិស្សក្នុងថ្នាក់', '我的学生')
              : pick('Active Students', 'សិស្សសរុប', '在读学生')}
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {(gradeFilter === 'ALL' ? activeStudentsCount : cohort.kpis.totalStudents).toLocaleString()}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-500">
            {gradeFilter === 'ALL'
              ? `${activeFemalesCount.toLocaleString()} ${t.status.female} · ${
                  activeStudentsCount
                    ? ((activeFemalesCount / activeStudentsCount) * 100).toFixed(1)
                    : '0.0'
                }%`
              : `${cohort.kpis.femalesTotal} ${t.status.female} · ${pick(`Grade ${gradeFilter}`, `ថ្នាក់ទី ${gradeFilter}`, `${gradeFilter}年级`)}`}
          </p>
        </div>

        <div className="rounded-xl border border-[#E7DAC6] bg-white p-4">
          <p className="text-xs font-medium text-slate-500">
            {pick('Pass Rate', 'អត្រាជាប់', '及格率')}
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-700">
            {cohort.kpis.evaluated > 0 ? `${cohort.kpis.passRate.toFixed(1)}%` : '—'}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-500">
            {cohort.kpis.passed.toLocaleString()} {t.status.pass} · {cohort.kpis.failed.toLocaleString()} {t.status.fail}
          </p>
        </div>

        <div className="rounded-xl border border-[#E7DAC6] bg-white p-4">
          <p className="text-xs font-medium text-slate-500">
            {pick('Cohort Average', 'មធ្យមភាគ', '总体平均分')}
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#59131A]">
            {cohort.kpis.cohortAverage !== null ? cohort.kpis.cohortAverage.toFixed(2) : '—'}
            <span className="ml-1 text-xs font-normal text-slate-400">/ 50</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {cohortMention
              ? `${pick('Mention', 'និទ្ទេស', '等级')} ${cohortMention} · ${getMentionLabel(cohortMention, lang)}`
              : pick('No evaluated scores', 'មិនទាន់មានពិន្ទុ', '暂无评定成绩')}
          </p>
        </div>

        <div className="rounded-xl border border-[#E7DAC6] bg-white p-4">
          <p className="text-xs font-medium text-slate-500">
            {cohort.kpis.highestScore !== null
              ? pick('Top Average', 'ពិន្ទុខ្ពស់បំផុត', '最高平均分')
              : pick('Records', 'ទិន្នន័យ', '记录数')}
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {cohort.kpis.highestScore !== null
              ? cohort.kpis.highestScore.toFixed(2)
              : db.scores.length.toLocaleString()}
          </p>
          <p className="mt-1 truncate text-xs text-slate-500">
            {cohort.kpis.highestScore !== null
              ? cohort.kpis.topStudentName
              : `${pick('Attendance today:', 'វត្តមានថ្ងៃនេះ៖', '今日出勤：')} ${todayPresent}/${todayAttendance.length}`}
          </p>
        </div>
      </section>

      {/* Main Geographic Campus Heatmap + A–F Distribution Donut */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 items-stretch">
        {/* Campus Geographic Zone Heatmap */}
        <section className="xl:col-span-7 rounded-xl border border-[#E7DAC6] bg-white p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <MapPin className="h-4 w-4 text-[#721821]" />
                {pick('Campus Zone Performance Map', 'ផែនទីលទ្ធផលតាមអគារ', '校园各区表现地图')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {pick(
                  `Spatial view of ${authorizedClasses.length} classrooms grouped by school wing. Click any room to inspect details.`,
                  `ទិដ្ឋភាពថ្នាក់រៀន ${authorizedClasses.length} បែងចែកតាមអគារ។ ចុចលើថ្នាក់ណាមួយដើម្បីមើលព័ត៌មាន។`,
                  `按教学楼分组展示 ${authorizedClasses.length} 个班级，点击任意教室查看详情。`
                )}
              </p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg bg-[#EFE7DA] p-1">
              {(
                [
                  { id: 'passRate', label: pick('Pass %', 'ជាប់ %', '及格率') },
                  { id: 'avgScore', label: pick('Avg /50', 'ម.ភាគ /50', '均分 /50') },
                  { id: 'students', label: pick('Students', 'សិស្ស', '人数') },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMapMetric(opt.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    mapMetric === opt.id
                      ? 'bg-white text-[#59131A] shadow-sm'
                      : 'text-[#6A5248] hover:text-[#2B1512]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Architectural Campus Map Canvas */}
          <div className="flex-1 rounded-lg border border-dashed border-[#D8C7AF] bg-[#FBF8F3] p-4 space-y-4">
            {/* Courtyard Legend Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
              <span className="font-medium text-[#59131A]">
                {activeTermLabel} · {pick(`Year ${effectiveYear}`, `ឆ្នាំ ${effectiveYear}`, `${effectiveYear} 学年`)}
              </span>
              <div className="flex flex-wrap items-center gap-3 font-mono">
                {mapMetric === 'students' ? (
                  <>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#F6EFE4] border border-[#DFCEB8]" /> Low
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#EBD3B0] border border-[#D4A56A]" /> Mid
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#59131A]" /> High
                    </span>
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#065F46]" />
                      {mapMetric === 'passRate' ? '≥90%' : '≥40'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#0F766E]" />
                      {mapMetric === 'passRate' ? '75–89%' : '32–39'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#B45309]" />
                      {mapMetric === 'passRate' ? '60–74%' : '25–31'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#9F1239]" />
                      {mapMetric === 'passRate' ? '<60%' : '<25'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#F3EFEA] border border-[#DED5CA]" />
                      {pick('No data', 'គ្មានទិន្នន័យ', '无数据')}
                    </span>
                  </>
                )}
              </div>
            </div>

            {campusZones.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                {pick('No active class sections available yet.', 'មិនទាន់មានថ្នាក់រៀនសកម្មទេ។', '暂无可用班级。')}
              </div>
            ) : (
              <div className="space-y-3.5">
                {campusZones.map((zone) => (
                  <div key={zone.id} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800">{zone.title}</span>
                      <span className="text-slate-500">{zone.subtitle}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5 md:grid-cols-7">
                      {zone.classes.map((cls) => {
                        const row = breakdownByCode.get(cls.classCode);
                        const tone = getHeatmapTone(row, mapMetric, maxClassStudents, t.status.noScore);
                        const isSelected = activeZoneClass?.classCode === cls.classCode;
                        const dimmed = gradeFilter !== 'ALL' && cls.grade !== gradeFilter;
                        return (
                          <button
                            key={cls.classCode}
                            type="button"
                            onClick={() => setSelectedClassCode(cls.classCode)}
                            style={{
                              backgroundColor: tone.bg,
                              borderColor: isSelected ? '#1E293B' : tone.border,
                              color: tone.text,
                            }}
                            className={`rounded-md border px-2 py-2 text-left transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#721821] ${
                              isSelected ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                            } ${dimmed ? 'opacity-40' : 'opacity-100'}`}
                            title={`${cls.classCode} (${getTrackLabel(cls.track, lang)}) · ${tone.label}`}
                          >
                            <div className="truncate font-mono text-[11px] font-bold leading-tight">
                              {cls.classCode}
                            </div>
                            <div className="mt-0.5 truncate font-mono text-[10px] tabular-nums opacity-95">
                              {tone.label}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Selected Room Spatial Inspector Strip */}
            {activeZoneClass && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4D6C2] pt-3 text-xs">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-2 text-slate-900">
                    <span className="font-mono text-sm font-bold">{activeZoneClass.classCode}</span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span>{pick(`Grade ${activeZoneClass.schoolClass.grade}`, `ថ្នាក់ទី ${activeZoneClass.schoolClass.grade}`, `${activeZoneClass.schoolClass.grade}年级`)}</span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span>{getTrackLabel(activeZoneClass.track, lang)}</span>
                    {activeZoneHomeroom && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="text-slate-600">
                          {pick('Homeroom:', 'គ្រូបន្ទុកថ្នាក់៖', '班主任：')} {activeZoneHomeroom.fullName || activeZoneHomeroom.khmerName}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 font-mono tabular-nums text-slate-600">
                    <span>
                      {activeZoneClass.totalStudents} {pick('students', 'នាក់', '人')} ({activeZoneClass.females} {t.status.femaleShort})
                    </span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span>
                      {pick('Pass:', 'ជាប់៖', '及格：')}{' '}
                      {activeZoneClass.evaluated > 0
                        ? `${activeZoneClass.passRate.toFixed(1)}%`
                        : '—'}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span>
                      {pick('Avg:', 'ម.ភាគ៖', '平均：')}{' '}
                      {activeZoneClass.avgScore !== null
                        ? `${activeZoneClass.avgScore.toFixed(2)}/50`
                        : '—'}
                    </span>
                    {activeZoneClass.topStudentName && activeZoneClass.topStudentName !== '—' && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-sans text-slate-700">
                          {pick('Top:', 'លេខ១៖', '第一：')} {activeZoneClass.topStudentName}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('ranking_report')}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#721821] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118] whitespace-nowrap shrink-0"
                >
                  {pick('Full Report', 'របាយការណ៍ពេញ', '完整报告')}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </section>

        {/* A–F Mention Distribution Donut */}
        <section className="xl:col-span-5 rounded-xl border border-[#E7DAC6] bg-white p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {pick('Grade Mention Distribution (A–F)', 'ការបែងចែកនិទ្ទេស (A–F)', '成绩等级分布 (A–F)')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {pick('Official MoEYS 50-point scale across evaluated students', 'មាត្រដ្ឋានផ្លូវការ MoEYS ៥០ ពិន្ទុ', '基于 MoEYS 官方 50 分制标准')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('summary_af')}
              className="text-xs font-semibold text-[#721821] hover:underline whitespace-nowrap shrink-0"
            >
              {pick('Details', 'លម្អិត', '详情')}
            </button>
          </div>

          {mentionPieData.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-[#DFCEB8] bg-[#FBF8F3] py-12 px-4 text-center">
              <p className="text-sm font-medium text-slate-700">
                {pick(
                  `No evaluated scores for ${activeTermLabel}`,
                  `មិនទាន់មានពិន្ទុសម្រាប់ ${activeTermLabel} ទេ`,
                  `${activeTermLabel} 暂无已评定成绩`
                )}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {pick(
                  'Choose another term above or enter scores to populate this chart.',
                  'ជ្រើសរើសខែផ្សេងខាងលើ ឬបញ្ចូលពិន្ទុដើម្បីបង្ហាញក្រាហ្វនេះ។',
                  '请在上方选择其他学期或录入成绩。'
                )}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4 flex-1">
              <div className="relative h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={mentionPieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={86}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {mentionPieData.map((entry) => (
                        <Cell key={entry.grade} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: unknown, _name: unknown, props?: { payload?: { female?: number } }) => [
                        `${Number(val)} students (${props?.payload?.female ?? 0} F)`,
                        'Count',
                      ]}
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #E7DAC6',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-mono text-2xl font-bold tabular-nums text-slate-900">
                    {cohort.overallAFSummary.evaluated.toLocaleString()}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {pick('Evaluated', 'បានវាយតម្លៃ', '已评定')}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-100 text-xs">
                {MENTION_ORDER.map((m) => {
                  const pair = cohort.overallAFSummary.mentions[m];
                  const pct =
                    cohort.overallAFSummary.evaluated > 0
                      ? ((pair.total / cohort.overallAFSummary.evaluated) * 100).toFixed(1)
                      : '0.0';
                  return (
                    <div key={m} className="flex items-center justify-between gap-2 py-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-sm"
                          style={{ backgroundColor: MENTION_META[m].barColor }}
                        />
                        <span className="font-mono font-bold text-slate-900">{m}</span>
                        <span className="truncate text-slate-600">{getMentionLabel(m, lang)}</span>
                      </div>
                      <div className="font-mono tabular-nums text-right shrink-0">
                        <span className="font-semibold text-slate-900">{pair.total}</span>
                        <span className="ml-1 text-slate-400">({pair.female}{t.status.femaleShort} · {pct}%)</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Secondary Graphical Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Subject Performance Horizontal Bar Chart */}
        <section className="rounded-xl border border-[#E7DAC6] bg-white p-5 space-y-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {pick('Subject Performance (Normalized / 50)', 'លទ្ធផលតាមមុខវិជ្ជា (/ 50)', '各科表现 (折合 50 分)')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {pick(
                'Mean score scaled to 50 points · dashed line marks pass threshold (25.0)',
                'មធ្យមភាគលើ ៥០ ពិន្ទុ · បន្ទាត់ដាច់បង្ហាញកម្រិតជាប់ (25.0)',
                '均分折合 50 分制 · 虚线为及格线 (25.0)'
              )}
            </p>
          </div>
          {subjectChartData.length === 0 ? (
            <div className="flex h-[270px] items-center justify-center rounded-lg border border-dashed border-[#DFCEB8] bg-[#FBF8F3] text-sm text-slate-500">
              {pick('No subject scores available for this filter.', 'គ្មានពិន្ទុមុខវិជ្ជាសម្រាប់តម្រងនេះទេ។', '该筛选条件下暂无科目成绩。')}
            </div>
          ) : (
            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={subjectChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE7DA" horizontal={false} />
                  <XAxis type="number" domain={[0, 50]} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis
                    type="category"
                    dataKey="subject"
                    width={96}
                    tick={{ fontSize: 11, fill: '#334155' }}
                  />
                  <Tooltip
                    formatter={(val: unknown, _n: unknown, props?: { payload?: { passRate?: number; evaluated?: number } }) => [
                      `${Number(val).toFixed(1)} / 50 · Pass ${props?.payload?.passRate ?? 0}% (${props?.payload?.evaluated ?? 0} students)`,
                      'Mean Score',
                    ]}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E7DAC6',
                      fontSize: '12px',
                    }}
                  />
                  <ReferenceLine x={25} stroke="#9F1239" strokeDasharray="4 4" />
                  <Bar dataKey="avg50" radius={[0, 4, 4, 0]} maxBarSize={18}>
                    {subjectChartData.map((entry) => (
                      <Cell
                        key={entry.subject}
                        fill={
                          entry.avg50 >= 35
                            ? '#065F46'
                            : entry.avg50 >= 25
                              ? '#0F766E'
                              : '#9F1239'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Enrollment M/F vs Class Ranking Bar Chart */}
        <section className="rounded-xl border border-[#E7DAC6] bg-white p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {secondaryChartMode === 'enrollment'
                  ? pick('Enrollment by Grade (Male & Female)', 'ស្ថិតិសិស្សតាមកម្រិតថ្នាក់', '各年级男女生人数统计')
                  : pick('Top Class Averages (/ 50)', 'មធ្យមភាគថ្នាក់លេចធ្លោ (/ 50)', '班级平均分排行 (/ 50)')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {secondaryChartMode === 'enrollment'
                  ? pick('Active student distribution across Grades 7–12', 'ការបែងចែកសិស្សសកម្មថ្នាក់ទី ៧–១២', '7–12 年级在读学生分布')
                  : pick(
                      `Top ${classAvgChartData.length} evaluated sections in ${activeTermLabel}`,
                      `ថ្នាក់លេចធ្លោ ${classAvgChartData.length} ក្នុង ${activeTermLabel}`,
                      `${activeTermLabel} 前 ${classAvgChartData.length} 个已评定班级`
                    )}
              </p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg bg-[#EFE7DA] p-1">
              <button
                type="button"
                onClick={() => setSecondaryChartMode('enrollment')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  secondaryChartMode === 'enrollment'
                    ? 'bg-white text-[#59131A] shadow-sm'
                    : 'text-[#6A5248] hover:text-[#2B1512]'
                }`}
              >
                {pick('Grades M/F', 'កម្រិត ប្រុស/ស្រី', '年级男女')}
              </button>
              <button
                type="button"
                onClick={() => setSecondaryChartMode('classes')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  secondaryChartMode === 'classes'
                    ? 'bg-white text-[#59131A] shadow-sm'
                    : 'text-[#6A5248] hover:text-[#2B1512]'
                }`}
              >
                {pick('Classes', 'ថ្នាក់រៀន', '班级')}
              </button>
            </div>
          </div>

          <div className="h-[290px] w-full">
            {secondaryChartMode === 'enrollment' ? (
              enrollmentByGradeData.length === 0 ? (
                <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-[#DFCEB8] bg-[#FBF8F3] text-sm text-slate-500">
                  {pick('No enrolled students yet.', 'មិនទាន់មានសិស្សចុះឈ្មោះទេ។', '暂无注册学生。')}
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={enrollmentByGradeData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFE7DA" vertical={false} />
                    <XAxis dataKey="grade" tick={{ fontSize: 12, fill: '#334155' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #E7DAC6',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="male" name={t.status.male} stackId="a" fill="#59131A" radius={[0, 0, 0, 0]} maxBarSize={42} />
                    <Bar dataKey="female" name={t.status.female} stackId="a" fill="#C89448" radius={[4, 4, 0, 0]} maxBarSize={42} />
                  </BarChart>
                </ResponsiveContainer>
              )
            ) : classAvgChartData.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-[#DFCEB8] bg-[#FBF8F3] text-sm text-slate-500">
                {pick('No evaluated classes for this term.', 'មិនទាន់មានថ្នាក់ដែលមានពិន្ទុសម្រាប់ខែនេះទេ។', '该期间暂无已评定班级。')}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={classAvgChartData} margin={{ top: 8, right: 16, left: 0, bottom: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE7DA" vertical={false} />
                  <XAxis
                    dataKey="classCode"
                    tick={{ fontSize: 11, fill: '#334155' }}
                    angle={-25}
                    textAnchor="end"
                  />
                  <YAxis domain={[0, 50]} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    formatter={(val: unknown, _n: unknown, props?: { payload?: { passRate?: number } }) => [
                      `${Number(val).toFixed(1)} / 50 · Pass ${props?.payload?.passRate ?? 0}%`,
                      'Class Avg',
                    ]}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E7DAC6',
                      fontSize: '12px',
                    }}
                  />
                  <ReferenceLine y={25} stroke="#9F1239" strokeDasharray="4 4" />
                  <Bar dataKey="avg50" fill="#721821" radius={[4, 4, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {/* Top 5 Honor Roll + Admin Action Alerts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="lg:col-span-7 rounded-xl border border-[#E7DAC6] bg-white overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-[#EFE7DA] px-5 py-3.5">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Award className="h-4 w-4 text-[#C89448]" />
              {pick(
                `Honor Roll Top 5 · ${activeTermLabel}`,
                `តារាងកិត្តិយស ៥ នាក់ដំបូង · ${activeTermLabel}`,
                `前 5 名光荣榜 · ${activeTermLabel}`
              )}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('ranking_report')}
              className="text-xs font-semibold text-[#721821] hover:underline whitespace-nowrap"
            >
              {pick('View Ranking', 'មើលចំណាត់ថ្នាក់', '查看排名')}
            </button>
          </div>
          {honorRoll.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              {pick('No ranked students for this term yet.', 'មិនទាន់មានសិស្សមានចំណាត់ថ្នាក់ទេ។', '该期间暂无已排名学生。')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EFE7DA] bg-[#FAF7F2] text-xs font-semibold text-slate-600">
                    <th className="px-4 py-2.5 w-14">{pick('Rank', 'ចំ.ថ្នាក់', '排名')}</th>
                    <th className="px-4 py-2.5">{pick('Student', 'សិស្ស', '学生')}</th>
                    <th className="px-4 py-2.5">{pick('Class', 'ថ្នាក់', '班级')}</th>
                    <th className="px-4 py-2.5 text-right">{pick('Avg / 50', 'ម.ភាគ / 50', '平均 / 50')}</th>
                    <th className="px-4 py-2.5 text-right">{pick('Mention', 'និទ្ទេស', '等级')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {honorRoll.map((row, idx) => (
                    <tr key={row.student.studentId} className="hover:bg-[#FBF8F3]">
                      <td className="px-4 py-2.5 font-mono text-xs font-bold tabular-nums text-[#721821]">
                        #{row.overallRank ?? idx + 1}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">{row.student.khmerName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {row.student.studentId} · {row.student.gender === 'F' ? t.status.femaleShort : t.status.maleShort}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-700">
                        {row.classCode}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-sm font-bold tabular-nums text-slate-900">
                        {row.average !== null ? row.average.toFixed(2) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs font-bold">
                        <span className={row.mention ? MENTION_META[row.mention].textClass : 'text-slate-400'}>
                          {row.mention ?? '—'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Action Alerts + Compact Quick Access */}
        <section className="lg:col-span-5 flex flex-col gap-3">
          {!isTeacherView && mismatches.length > 0 && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <div className="flex items-start gap-2.5 min-w-0">
                <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div className="min-w-0">
                  <p className="font-semibold">
                    {pick(
                      `${mismatches.length} Teacher Account mismatch(es)`,
                      `គណនីគ្រូ ${mismatches.length} មិនត្រូវគ្នា`,
                      `${mismatches.length} 个教师账号信息不一致`
                    )}
                  </p>
                  <p className="text-amber-800">
                    {pick(
                      'Directory profiles and login accounts need sync.',
                      'ប្រវត្តិរូបគ្រូ និងគណនីចូលប្រើត្រូវការធ្វើសមកាលកម្ម។',
                      '教师档案与登录账号需要同步。'
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenReconcile}
                className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 whitespace-nowrap shrink-0"
              >
                {pick('Sync Now', 'សមកាលកម្ម', '立即同步')}
              </button>
            </div>
          )}

          {!isTeacherView && audit && !audit.isFeasible && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                <div className="min-w-0">
                  <p className="font-semibold">
                    {pick(
                      `Timetable Audit: ${audit.errorCount} capacity issue(s)`,
                      `ត្រួតពិនិត្យកាលវិភាគ៖ មានបញ្ហា ${audit.errorCount}`,
                      `课表审核：${audit.errorCount} 项容量问题`
                    )}
                  </p>
                  <p className="text-rose-800">
                    {pick(
                      'Check shift hours, labs, or teacher days.',
                      'ពិនិត្យម៉ោងបង្រៀន បន្ទប់ពិសោធន៍ ឬថ្ងៃបង្រៀនគ្រូ។',
                      '请检查课时、实验室或教师可用日期。'
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('auto_timetable')}
                className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 whitespace-nowrap shrink-0"
              >
                {pick('Review', 'ពិនិត្យ', '查看')}
              </button>
            </div>
          )}

          <div className="flex-1 rounded-xl border border-[#E7DAC6] bg-white p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">
              {pick('Quick Access', 'ម៉ឺនុយចម្បង', '快捷入口')}
            </h2>
            <div className="grid grid-cols-2 gap-2">
              {quickActions.map((qa) => {
                const Icon = qa.icon;
                return (
                  <button
                    key={qa.key}
                    type="button"
                    onClick={() => onNavigate(qa.key)}
                    className="flex items-center gap-2.5 rounded-lg border border-[#EFE7DA] bg-[#FBF8F3] px-3 py-2.5 text-left hover:border-[#C9A875] hover:bg-[#FAF2E6] transition-colors"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-[#721821]" />
                    <span className="truncate text-xs font-semibold text-slate-900">{qa.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
