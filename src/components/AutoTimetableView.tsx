import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Pin,
  Play,
  Printer,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  DAYS_OF_WEEK,
  PERIOD_META,
  TRACK_LABELS,
  getLocalizedSubjectName,
  normalizeClassType,
} from '../constants/moeys';
import { useLanguage } from '../i18n/LanguageContext';
import {
  WEEKLY_MAX_TARGET,
  computeClassDailyCompliance,
  getDailyMaxHours,
  getDailyMinHours,
  getPeriodsForShift,
  getShiftWeeklyCapacity,
  isPeriodClosedOnDay,
  runFeasibilityAudit,
  runSmartTimetableSolver,
} from '../utils/timetableSolver';
import {
  TIMETABLE_COPY,
  formatIssueText,
  formatUnplacedReason,
  getDayLabel,
} from '../utils/timetableI18n';
import type {
  CurriculumProfile,
  PeriodCode,
  SchoolConfig,
  SchoolDatabase,
  TimetableRunResult,
  TimetableSlot,
  TrackType,
} from '../types/school';
import { ConfirmModal } from './ConfirmModal';

export function AutoTimetableView({
  db,
  onSaveTimetable,
  onSaveConfigAndCurriculum,
}: {
  db: SchoolDatabase;
  onSaveTimetable: (nextSlots: TimetableSlot[], msg: string) => Promise<void>;
  onSaveConfigAndCurriculum: (
    nextConfig: SchoolConfig,
    nextCurriculum: CurriculumProfile[],
    msg: string
  ) => Promise<void>;
}) {
  const { lang } = useLanguage();
  const copy = TIMETABLE_COPY[lang];

  const [subTab, setSubTab] = useState<'schedule' | 'audit' | 'curriculum'>('schedule');
  const [semester, setSemester] = useState<1 | 2>(db.config.activeSemester);
  const [viewMode, setViewMode] = useState<'class' | 'teacher' | 'room'>('class');

  const activeClasses = useMemo(
    () =>
      db.classes
        .filter((c) => c.status === 'ACTIVE')
        .sort((a, b) => {
          if (a.grade !== b.grade) return a.grade - b.grade;
          return a.classCode.localeCompare(b.classCode, undefined, { numeric: true });
        }),
    [db.classes]
  );

  const activeTeachers = useMemo(
    () => db.teachers.filter((t) => t.status !== 'inactive'),
    [db.teachers]
  );

  const [selectedClass, setSelectedClass] = useState(
    activeClasses.find((c) => c.grade >= 10)?.classCode ?? activeClasses[0]?.classCode ?? ''
  );
  const [selectedTeacher, setSelectedTeacher] = useState(activeTeachers[0]?.teacherId ?? '');
  const [selectedRoom, setSelectedRoom] = useState(db.config.labRooms[0] ?? 'LAB_1');

  // Local editable config, curriculum & timetable drafts (auto-synced safely from db when clean)
  const [draftConfig, setDraftConfig] = useState<SchoolConfig>(() => ({
    ...db.config,
    morningPeriods: 4,
  }));
  const [draftCurriculum, setDraftCurriculum] = useState<CurriculumProfile[]>(db.curriculum);
  const [draftSlots, setDraftSlots] = useState<TimetableSlot[]>(db.timetable);
  const [lastRun, setLastRun] = useState<TimetableRunResult | null>(null);

  const [confirmSaveTimetable, setConfirmSaveTimetable] = useState(false);
  const [confirmSaveRules, setConfirmSaveRules] = useState(false);
  const [saving, setSaving] = useState(false);

  const hasUnsavedRules =
    JSON.stringify(draftConfig) !== JSON.stringify(db.config) ||
    JSON.stringify(draftCurriculum) !== JSON.stringify(db.curriculum);

  const slotsDirtyRef = useRef(false);
  const rulesDirtyRef = useRef(false);

  useEffect(() => {
    rulesDirtyRef.current = hasUnsavedRules;
  }, [hasUnsavedRules]);

  useEffect(() => {
    if (!rulesDirtyRef.current) {
      setDraftConfig(db.config);
      setDraftCurriculum(db.curriculum);
    }
  }, [db.config, db.curriculum]);

  useEffect(() => {
    if (!slotsDirtyRef.current) {
      setDraftSlots(db.timetable);
    }
  }, [db.timetable]);

  // Keep selected entity valid when classes / teachers / rooms sync or change
  useEffect(() => {
    if (activeClasses.length > 0 && !activeClasses.some((c) => c.classCode === selectedClass)) {
      setSelectedClass(activeClasses[0].classCode);
    }
  }, [activeClasses, selectedClass]);

  useEffect(() => {
    if (activeTeachers.length > 0 && !activeTeachers.some((t) => t.teacherId === selectedTeacher)) {
      setSelectedTeacher(activeTeachers[0].teacherId);
    }
  }, [activeTeachers, selectedTeacher]);

  useEffect(() => {
    if (draftConfig.labRooms.length > 0 && !draftConfig.labRooms.includes(selectedRoom)) {
      setSelectedRoom(draftConfig.labRooms[0]);
    }
  }, [draftConfig.labRooms, selectedRoom]);

  const semesterSlots = useMemo(
    () => draftSlots.filter((s) => s.semester === semester),
    [draftSlots, semester]
  );

  // Stage 1: Live Feasibility Audit (auto-syncs Teachers, Accounts & Classes!)
  const audit = useMemo(
    () =>
      runFeasibilityAudit({
        classes: db.classes,
        subjects: db.subjects,
        curriculum: draftCurriculum,
        teachers: db.teachers,
        accounts: db.accounts,
        config: draftConfig,
        existingPinned: semesterSlots.filter((s) => s.isPinned || s.isManualLock),
      }),
    [db.classes, db.subjects, draftCurriculum, db.teachers, db.accounts, draftConfig, semesterSlots]
  );

  // Per-class daily hours compliance (live for both solved drafts and saved timetables)
  const dailyCompliance = useMemo(
    () => computeClassDailyCompliance(db.classes, semesterSlots),
    [db.classes, semesterSlots]
  );

  const complianceSummary = useMemo(() => {
    let ok = 0;
    let under = 0;
    let over = 0;
    for (const row of dailyCompliance) {
      if (row.overDays.length > 0) over++;
      else if (row.underDays.length > 0) under++;
      else ok++;
    }
    return { ok, under, over };
  }, [dailyCompliance]);

  const handleRunSolver = () => {
    const res = runSmartTimetableSolver({
      semester,
      classes: db.classes,
      subjects: db.subjects,
      curriculum: draftCurriculum,
      teachers: db.teachers,
      accounts: db.accounts,
      config: draftConfig,
      existingSlots: draftSlots,
    });
    const otherSemesterSlots = draftSlots.filter((s) => s.semester !== semester);
    slotsDirtyRef.current = true;
    setDraftSlots([...otherSemesterSlots, ...res.slots]);
    setLastRun(res);
  };

  const handleClearUnpinned = () => {
    slotsDirtyRef.current = true;
    setDraftSlots((prev) =>
      prev.filter((s) => s.semester !== semester || s.isPinned || s.isManualLock)
    );
    setLastRun(null);
  };

  const togglePinSlot = (slotId: string) => {
    slotsDirtyRef.current = true;
    setDraftSlots((prev) =>
      prev.map((s) => (s.id === slotId ? { ...s, isPinned: !s.isPinned } : s))
    );
  };

  const deleteSlot = (slotId: string) => {
    slotsDirtyRef.current = true;
    setDraftSlots((prev) => prev.filter((s) => s.id !== slotId));
  };

  const periodsToRender = useMemo(
    () => getPeriodsForShift('BOTH', draftConfig.morningPeriods),
    [draftConfig.morningPeriods]
  );

  const subMap = useMemo(() => new Map(db.subjects.map((s) => [s.code, s])), [db.subjects]);
  const teacherMap = useMemo(() => new Map(db.teachers.map((t) => [t.teacherId, t])), [db.teachers]);

  const findSlotAt = (
    day: string,
    period: PeriodCode
  ): { slot: TimetableSlot; isContinuation: boolean } | null => {
    const amOrder: PeriodCode[] =
      draftConfig.morningPeriods === 5 ? ['M1', 'M2', 'M3', 'M4', 'M5'] : ['M1', 'M2', 'M3', 'M4'];
    const nextInShift = (p: PeriodCode): PeriodCode | null => {
      const i = amOrder.indexOf(p);
      if (i >= 0 && i < amOrder.length - 1) return amOrder[i + 1];
      if (p === 'A1') return 'A2';
      if (p === 'A2') return 'A3';
      return null;
    };

    const matchEntity = (s: TimetableSlot) => {
      if (viewMode === 'class') return s.classCode === selectedClass;
      if (viewMode === 'teacher') return s.teacherId === selectedTeacher;
      return s.roomId === selectedRoom;
    };

    for (const s of semesterSlots) {
      if (s.day !== day || !matchEntity(s)) continue;
      if (s.period === period) return { slot: s, isContinuation: false };
      if (s.duration === 2 && nextInShift(s.period) === period) {
        return { slot: s, isContinuation: true };
      }
    }
    return null;
  };

  const dayDistChartData = useMemo(() => {
    const counts = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0 };
    for (const sl of semesterSlots) {
      if (sl.day in counts) counts[sl.day] += sl.duration;
    }
    return DAYS_OF_WEEK.map((d) => ({ day: getDayLabel(d, lang), hours: counts[d] }));
  }, [semesterSlots, lang]);

  // Curriculum editor matrix (Base Grade + Track profiles ONLY — preserves CL1/CL2/CL3 overrides safely!)
  const profileKeys: Array<{
    key: keyof typeof copy.profileLabels;
    grade: number;
    track: TrackType;
  }> = [
    { key: '7_general', grade: 7, track: 'general' },
    { key: '8_general', grade: 8, track: 'general' },
    { key: '9_general', grade: 9, track: 'general' },
    { key: '10_general', grade: 10, track: 'general' },
    { key: '11_science', grade: 11, track: 'science' },
    { key: '11_social', grade: 11, track: 'social' },
    { key: '12_science', grade: 12, track: 'science' },
    { key: '12_social', grade: 12, track: 'social' },
  ];

  const updateCurriculumHours = (
    grade: number,
    track: TrackType,
    subjectCode: string,
    hours: number
  ) => {
    const clean = Math.max(0, Math.min(10, hours));
    setDraftCurriculum((prev) => {
      const idx = prev.findIndex(
        (p) =>
          p.grade === grade &&
          p.track === track &&
          p.subjectCode === subjectCode &&
          normalizeClassType(p.classType) === ''
      );
      if (idx >= 0) {
        const copyList = [...prev];
        copyList[idx] = { ...copyList[idx], weeklyHours: clean, isEnabled: clean > 0 };
        return copyList;
      }
      const sub = subMap.get(subjectCode);
      return [
        ...prev,
        {
          grade,
          track,
          classType: '',
          subjectCode,
          weeklyHours: clean,
          maxScore: sub?.maxScore ?? 50,
          isEnabled: clean > 0,
        },
      ];
    });
  };

  const labsPerRoom = getShiftWeeklyCapacity('BOTH', draftConfig.morningPeriods);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">{copy.eyebrow}</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{copy.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{copy.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <select
            value={String(semester)}
            onChange={(e) => setSemester(Number(e.target.value) as 1 | 2)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
          >
            <option value="1">{copy.semester1}</option>
            <option value="2">{copy.semester2}</option>
          </select>

          <button
            type="button"
            onClick={handleRunSolver}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5" />
            {copy.runSolver}
          </button>

          <button
            type="button"
            onClick={() => setConfirmSaveTimetable(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Save className="h-3.5 w-3.5" />
            {copy.saveTimetable}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            {copy.print}
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 no-print">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setSubTab('schedule')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'schedule'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {copy.tabGrid(semesterSlots.length)}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'audit'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {copy.tabAudit(audit.errorCount, audit.warningCount)}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('curriculum')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'curriculum'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {copy.tabCurriculum}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1 text-slate-600">
            <RefreshCw className="h-3 w-3 text-emerald-600" />
            {copy.autoSyncedBadge(
              audit.syncedTeacherAssignments ?? 0,
              audit.activeTeacherCount ?? activeTeachers.length
            )}
          </span>
          <span aria-hidden="true">·</span>
          {audit.isFeasible ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {copy.feasible}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
              <AlertTriangle className="h-3.5 w-3.5" />
              {copy.capacityIssues(audit.errorCount)}
            </span>
          )}
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {copy.labsLabel(audit.totalLabHoursDemand, audit.totalLabHoursSupply)}
          </span>
          {hasUnsavedRules && (
            <button
              type="button"
              onClick={() => setConfirmSaveRules(true)}
              className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {copy.saveRulesToSheets}
            </button>
          )}
        </div>
      </div>

      {/* Last Run Quality Summary Strip */}
      {lastRun && subTab === 'schedule' && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7 no-print">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs text-slate-500">{copy.placedBlocks}</p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-700">
              {lastRun.placedBlocks}/{lastRun.totalBlocks}
            </p>
            {typeof lastRun.totalHours === 'number' && (
              <p className="font-mono text-[11px] tabular-nums text-slate-500">
                {lastRun.placedHours ?? 0}/{lastRun.totalHours}h
              </p>
            )}
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs text-slate-500">{copy.hardConflicts}</p>
            <p
              className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                lastRun.hardConflicts > 0 ? 'text-rose-700' : 'text-slate-900'
              }`}
            >
              {lastRun.hardConflicts}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs text-slate-500">{copy.swapRecoveries}</p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
              {lastRun.swapRecoveries}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs text-slate-500">{copy.splitFallbacks}</p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
              {lastRun.splitFallbacks}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs text-slate-500">{copy.teacherIdleGaps}</p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
              {lastRun.teacherIdleGaps}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs text-slate-500">{copy.lastResortA3}</p>
            <p
              className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                (lastRun.lastResortA3Count ?? 0) > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {lastRun.lastResortA3Count ?? 0}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs text-slate-500">{copy.solverTime}</p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
              {lastRun.elapsedMs}ms
            </p>
          </div>
        </div>
      )}

      {/* TAB 1: SCHEDULE GRID */}
      {subTab === 'schedule' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 no-print">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                {(
                  [
                    { key: 'class', label: copy.viewClass },
                    { key: 'teacher', label: copy.viewTeacher },
                    { key: 'room', label: copy.viewRoom },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setViewMode(m.key)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      viewMode === m.key
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {viewMode === 'class' && (
                <select
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono"
                >
                  {activeClasses.map((c) => (
                    <option key={c.classCode} value={c.classCode}>
                      {c.classCode} · G{c.grade} {TRACK_LABELS[c.track][lang]} ({c.shift})
                    </option>
                  ))}
                </select>
              )}
              {viewMode === 'teacher' && (
                <select
                  value={selectedTeacher}
                  onChange={(e) => setSelectedTeacher(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  {activeTeachers.map((t) => {
                    const sub = subMap.get(t.subject);
                    const subLabel = sub ? getLocalizedSubjectName(sub, lang) : t.subject;
                    return (
                      <option key={t.teacherId} value={t.teacherId}>
                        {t.teacherId} · {t.khmerName} ({subLabel})
                      </option>
                    );
                  })}
                </select>
              )}
              {viewMode === 'room' && (
                <select
                  value={selectedRoom}
                  onChange={(e) => setSelectedRoom(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono"
                >
                  {draftConfig.labRooms.map((rm) => (
                    <option key={rm} value={rm}>
                      {copy.computerLab(rm)}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 cursor-pointer whitespace-nowrap shrink-0">
                <input
                  type="checkbox"
                  checked={draftConfig.allowSplit2h}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, allowSplit2h: e.target.checked })
                  }
                  className="h-3.5 w-3.5 accent-emerald-600"
                />
                {copy.allowSplitTitle}
              </label>

              <button
                type="button"
                onClick={handleClearUnpinned}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {copy.clearUnpinned}
              </button>
            </div>
          </div>

          {/* Weekly Timetable Matrix */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden print-sheet">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="px-3 py-3 w-28 whitespace-nowrap">{copy.periodCol}</th>
                    {DAYS_OF_WEEK.map((d) => (
                      <th key={d} className="px-3 py-3 min-w-[140px]">
                        {getDayLabel(d, lang)}
                        <span className="ml-1.5 font-mono text-[10px] font-normal text-slate-400">
                          {d === 'Sat' ? '(3–4h)' : '(4–6h)'}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {periodsToRender.map((p) => {
                    const meta = PERIOD_META[p];
                    return (
                      <tr key={p}>
                        <td
                          className={`border-r border-slate-200 px-3 py-3 align-top ${
                            p === 'A3' ? 'bg-amber-50/70' : 'bg-slate-50/70'
                          }`}
                        >
                          <p className="font-mono font-semibold text-slate-900">{meta.label}</p>
                          <p className="font-mono text-[11px] text-slate-500">{meta.time}</p>
                          {p === 'A3' && (
                            <p className="mt-0.5 text-[10px] font-medium text-amber-700">
                              {copy.lastResortTag}
                            </p>
                          )}
                        </td>
                        {DAYS_OF_WEEK.map((d) => {
                          if (isPeriodClosedOnDay(d, p)) {
                            return (
                              <td
                                key={d}
                                className="border-r last:border-r-0 border-slate-200 bg-slate-100/70 px-3 py-4 text-center text-[11px] text-slate-400"
                              >
                                {p === 'M5' ? copy.satM5Closed : copy.satPmFree}
                              </td>
                            );
                          }
                          const hit = findSlotAt(d, p);
                          if (!hit) {
                            return (
                              <td
                                key={d}
                                className="border-r last:border-r-0 border-slate-200 px-3 py-4 text-slate-300"
                              >
                                —
                              </td>
                            );
                          }
                          const { slot, isContinuation } = hit;
                          const sub = subMap.get(slot.subjectCode);
                          const teacher = teacherMap.get(slot.teacherId);
                          const isLab = draftConfig.labRooms.includes(slot.roomId);
                          return (
                            <td
                              key={d}
                              className={`border-r last:border-r-0 border-slate-200 px-3 py-2.5 align-top ${
                                slot.isPinned
                                  ? 'bg-amber-50/60'
                                  : isLab
                                    ? 'bg-sky-50/50'
                                    : 'bg-emerald-50/35'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-1">
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-900 truncate">
                                    {sub ? getLocalizedSubjectName(sub, lang) : slot.subjectCode}
                                    {isContinuation ? ` ${copy.contSuffix}` : ''}
                                  </p>
                                  <p className="text-[11px] text-slate-600 truncate">
                                    {viewMode === 'class'
                                      ? teacher?.khmerName ?? slot.teacherId
                                      : slot.classCode}
                                  </p>
                                  <p className="font-mono text-[10px] text-slate-500">
                                    {slot.roomId} · {slot.duration}h
                                  </p>
                                </div>
                                {!isContinuation && (
                                  <div className="flex items-center gap-0.5 no-print shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => togglePinSlot(slot.id)}
                                      className={`rounded p-1 hover:bg-white ${
                                        slot.isPinned ? 'text-amber-600' : 'text-slate-400'
                                      }`}
                                      title={slot.isPinned ? copy.unpinSlot : copy.pinSlot}
                                    >
                                      <Pin className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => deleteSlot(slot.id)}
                                      className="rounded p-1 text-slate-400 hover:bg-white hover:text-rose-600"
                                      title={copy.removeSlot}
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Weekly Load Balance Chart + Unplaced Diagnostics */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 no-print">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-slate-900 mb-3">{copy.dailyLoadTitle}</h2>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dayDistChartData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#475569' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip />
                    <Bar
                      dataKey="hours"
                      fill="#059669"
                      radius={[4, 4, 0, 0]}
                      name={copy.scheduledHours}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-slate-900 mb-2">{copy.unplacedTitle}</h2>
              {!lastRun ? (
                <p className="text-xs text-slate-500">{copy.unplacedPrompt}</p>
              ) : lastRun.unplaced.length === 0 ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs text-emerald-800">
                  {copy.unplacedZero}
                </div>
              ) : (
                <ul className="space-y-2 max-h-40 overflow-y-auto text-xs">
                  {lastRun.unplaced.map((u, idx) => {
                    const sub = subMap.get(u.subjectCode);
                    const subName = sub ? getLocalizedSubjectName(sub, lang) : u.subjectCode;
                    return (
                      <li
                        key={idx}
                        className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-rose-900"
                      >
                        <span className="font-mono font-semibold">
                          {u.classCode} · {subName} ({u.duration}h)
                        </span>{' '}
                        — {formatUnplacedReason(u, lang)}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* Per-Class Daily Hours Compliance Table (Mon–Fri: 4–6h · Sat: 3–4h) */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden no-print">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">{copy.dailyComplianceTitle}</h2>
              {semesterSlots.length > 0 && (
                <div className="flex items-center gap-3 text-xs tabular-nums">
                  <span className="font-medium text-emerald-700">
                    {copy.dailyOkLabel}: {complianceSummary.ok}
                  </span>
                  <span className="font-medium text-amber-700">
                    {copy.dailyUnderLabel}: {complianceSummary.under}
                  </span>
                  <span className="font-medium text-rose-700">
                    {copy.dailyOverLabel}: {complianceSummary.over}
                  </span>
                </div>
              )}
            </div>

            {semesterSlots.length === 0 ? (
              <p className="px-5 py-4 text-xs text-slate-500">{copy.dailyComplianceEmpty}</p>
            ) : complianceSummary.under === 0 && complianceSummary.over === 0 ? (
              <div className="px-5 py-4 text-xs font-medium text-emerald-700">
                {copy.dailyAllOk(dailyCompliance.length)}
              </div>
            ) : (
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5">{copy.colClass}</th>
                      {DAYS_OF_WEEK.map((d) => (
                        <th key={d} className="px-2.5 py-2.5 text-center whitespace-nowrap">
                          {getDayLabel(d, lang)}
                        </th>
                      ))}
                      <th className="px-4 py-2.5 text-center whitespace-nowrap">{copy.colWeek}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dailyCompliance.map((row) => (
                      <tr key={row.classCode} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2 font-mono font-semibold text-slate-900">
                          {row.classCode}
                        </td>
                        {DAYS_OF_WEEK.map((d) => {
                          const h = row.days[d];
                          const minH = getDailyMinHours(d);
                          const maxH = getDailyMaxHours(d);
                          const tone =
                            h > maxH
                              ? 'bg-rose-50 text-rose-700 font-bold'
                              : h < minH
                                ? 'bg-amber-50 text-amber-700 font-semibold'
                                : 'text-emerald-700 font-medium';
                          return (
                            <td
                              key={d}
                              className={`px-2.5 py-2 text-center font-mono tabular-nums ${tone}`}
                            >
                              {h}h
                            </td>
                          );
                        })}
                        <td
                          className={`px-4 py-2 text-center font-mono tabular-nums font-semibold ${
                            row.weeklyTotal > WEEKLY_MAX_TARGET
                              ? 'text-rose-700'
                              : row.weeklyTotal < 23
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {row.weeklyTotal}h
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: STAGE 1 FEASIBILITY AUDIT & POLICY TOGGLES */}
      {subTab === 'audit' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">{copy.policyTitle}</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <label className="block">
                <span className="font-medium text-slate-700">{copy.morningPeriodsLabel}</span>
                <select
                  value={String(draftConfig.morningPeriods)}
                  onChange={(e) =>
                    setDraftConfig({
                      ...draftConfig,
                      morningPeriods: Number(e.target.value) === 4 ? 4 : 5,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="4">{copy.morningOption4}</option>
                  <option value="5">{copy.morningOption5}</option>
                </select>
                <span className="mt-1 block text-[11px] text-slate-500">{copy.satPolicyHint}</span>
              </label>

              <label className="block">
                <span className="font-medium text-slate-700">{copy.computerLabsLabel}</span>
                <select
                  value={String(draftConfig.labRooms.length)}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    const rooms = Array.from({ length: n }, (_, i) => `LAB_${i + 1}`);
                    setDraftConfig({ ...draftConfig, labRooms: rooms });
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="2">{copy.labsOption(2, 2 * labsPerRoom)}</option>
                  <option value="3">{copy.labsOption(3, 3 * labsPerRoom)}</option>
                </select>
              </label>

              <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftConfig.restrictIctToHighSchool}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, restrictIctToHighSchool: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 accent-emerald-600"
                />
                <span>
                  <strong className="text-slate-900 block">{copy.ictHighSchoolOnly}</strong>
                  {copy.ictHighSchoolDesc}
                </span>
              </label>

              <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftConfig.allowSplit2h}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, allowSplit2h: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 accent-emerald-600"
                />
                <span>
                  <strong className="text-slate-900 block">{copy.allowSplitTitle}</strong>
                  {copy.allowSplitDesc}
                </span>
              </label>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">{copy.auditReportTitle}</h2>
            </div>
            {audit.issues.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-emerald-700">
                {copy.auditAllPassed}
              </div>
            ) : (
              <ul className="divide-y divide-slate-200">
                {audit.issues.map((issue) => {
                  const text = formatIssueText(issue, lang);
                  const severityLabel =
                    issue.severity === 'error'
                      ? copy.severityError
                      : issue.severity === 'warning'
                        ? copy.severityWarning
                        : copy.severityInfo;
                  return (
                    <li key={issue.id} className="px-5 py-3.5 space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-xs font-semibold ${
                            issue.severity === 'error'
                              ? 'text-rose-700'
                              : issue.severity === 'warning'
                                ? 'text-amber-700'
                                : 'text-slate-600'
                          }`}
                        >
                          {severityLabel} · {copy.categoryLabels[issue.category]}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-slate-900">{text.title}</p>
                      <p className="text-xs text-slate-600">{text.detail}</p>
                      <p className="text-xs text-emerald-700">
                        {copy.suggestionLabel}: {text.suggestion}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: BASE GRADE + STREAM CURRICULUM PROFILES MATRIX (Safe against CL1/CL2/CL3 overrides) */}
      {subTab === 'curriculum' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{copy.currTitle}</h2>
              <p className="text-xs text-slate-500">{copy.currDesc}</p>
            </div>
            {hasUnsavedRules && (
              <button
                type="button"
                onClick={() => setConfirmSaveRules(true)}
                className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                {copy.saveProfilesToSheets}
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="px-4 py-3">{copy.subjectCol}</th>
                  {profileKeys.map((pk) => (
                    <th key={pk.key} className="px-2 py-3 text-center whitespace-nowrap">
                      {copy.profileLabels[pk.key]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {db.subjects.map((sub) => (
                  <tr key={sub.code} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-medium text-slate-900 whitespace-nowrap">
                      {getLocalizedSubjectName(sub, lang)}{' '}
                      {lang !== 'en' && (
                        <span className="text-slate-400 font-normal">{sub.englishName}</span>
                      )}
                    </td>
                    {profileKeys.map((pk) => {
                      const entry = draftCurriculum.find(
                        (p) =>
                          p.grade === pk.grade &&
                          p.track === pk.track &&
                          p.subjectCode === sub.code &&
                          normalizeClassType(p.classType) === ''
                      );
                      return (
                        <td key={pk.key} className="px-1.5 py-1.5 text-center">
                          <input
                            type="number"
                            min={0}
                            max={10}
                            value={entry?.weeklyHours ?? 0}
                            onChange={(e) =>
                              updateCurriculumHours(
                                pk.grade,
                                pk.track,
                                sub.code,
                                Number(e.target.value) || 0
                              )
                            }
                            className="w-12 rounded border border-slate-200 px-1.5 py-1 text-center font-mono tabular-nums text-xs"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold">
                  <td className="px-4 py-2.5">{copy.totalHoursRow}</td>
                  {profileKeys.map((pk) => {
                    const total = draftCurriculum
                      .filter(
                        (p) =>
                          p.grade === pk.grade &&
                          p.track === pk.track &&
                          p.isEnabled &&
                          normalizeClassType(p.classType) === ''
                      )
                      .reduce((s, p) => s + p.weeklyHours, 0);
                    const shiftCap = Math.min(
                      getShiftWeeklyCapacity('BOTH', draftConfig.morningPeriods),
                      WEEKLY_MAX_TARGET
                    );
                    const statusTone =
                      total > shiftCap
                        ? 'text-rose-700'
                        : total < 23
                          ? 'text-amber-700'
                          : 'text-emerald-700';
                    return (
                      <td
                        key={pk.key}
                        className={`px-2 py-2.5 text-center font-mono tabular-nums ${statusTone}`}
                      >
                        {total}/{shiftCap}
                      </td>
                    );
                  })}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmSaveTimetable}
        title={copy.confirmSaveTimetableTitle(semester)}
        description={copy.confirmSaveTimetableDesc}
        details={copy.confirmSaveTimetableDetails(
          semester,
          semesterSlots.length,
          semesterSlots.filter((s) => s.isPinned).length,
          draftSlots.length
        )}
        confirmLabel={copy.saveTimetable}
        busy={saving}
        onConfirm={async () => {
          setSaving(true);
          try {
            await onSaveTimetable(
              draftSlots,
              `Saved Semester ${semester} timetable (${semesterSlots.length} blocks)`
            );
            slotsDirtyRef.current = false;
            setConfirmSaveTimetable(false);
          } finally {
            setSaving(false);
          }
        }}
        onCancel={() => setConfirmSaveTimetable(false)}
      />

      <ConfirmModal
        open={confirmSaveRules}
        title={copy.confirmSaveRulesTitle}
        description={copy.confirmSaveRulesDesc}
        details={copy.confirmSaveRulesDetails(
          draftConfig.morningPeriods,
          draftConfig.labRooms.join(', '),
          draftCurriculum.length
        )}
        confirmLabel={copy.saveRulesConfirmBtn}
        busy={saving}
        onConfirm={async () => {
          setSaving(true);
          try {
            await onSaveConfigAndCurriculum(
              draftConfig,
              draftCurriculum,
              'Updated scheduling policy & Grade+Stream curriculum profiles'
            );
            rulesDirtyRef.current = false;
            setConfirmSaveRules(false);
          } finally {
            setSaving(false);
          }
        }}
        onCancel={() => setConfirmSaveRules(false)}
      />
    </div>
  );
}
