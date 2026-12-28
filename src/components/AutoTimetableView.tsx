import { useMemo, useState } from 'react';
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
  Save,
  Trash2,
} from 'lucide-react';
import { DAYS_OF_WEEK, PERIOD_META, TRACK_LABELS } from '../constants/moeys';
import {
  getPeriodsForShift,
  runFeasibilityAudit,
  runSmartTimetableSolver,
} from '../utils/timetableSolver';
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
  const [subTab, setSubTab] = useState<'schedule' | 'audit' | 'curriculum'>('schedule');
  const [semester, setSemester] = useState<1 | 2>(db.config.activeSemester);
  const [viewMode, setViewMode] = useState<'class' | 'teacher' | 'room'>('class');
  const [selectedClass, setSelectedClass] = useState(
    db.classes.find((c) => c.status === 'ACTIVE' && c.grade >= 10)?.classCode ??
      db.classes[0]?.classCode ??
      ''
  );
  const [selectedTeacher, setSelectedTeacher] = useState(db.teachers[0]?.teacherId ?? '');
  const [selectedRoom, setSelectedRoom] = useState(db.config.labRooms[0] ?? 'LAB_1');

  // Local editable config & curriculum drafts
  const [draftConfig, setDraftConfig] = useState<SchoolConfig>(db.config);
  const [draftCurriculum, setDraftCurriculum] = useState<CurriculumProfile[]>(db.curriculum);
  const [draftSlots, setDraftSlots] = useState<TimetableSlot[]>(db.timetable);
  const [lastRun, setLastRun] = useState<TimetableRunResult | null>(null);

  const [confirmSaveTimetable, setConfirmSaveTimetable] = useState(false);
  const [confirmSaveRules, setConfirmSaveRules] = useState(false);
  const [saving, setSaving] = useState(false);

  const semesterSlots = useMemo(
    () => draftSlots.filter((s) => s.semester === semester),
    [draftSlots, semester]
  );

  // Stage 1: Live Feasibility Audit
  const audit = useMemo(
    () =>
      runFeasibilityAudit({
        classes: db.classes,
        subjects: db.subjects,
        curriculum: draftCurriculum,
        teachers: db.teachers,
        config: draftConfig,
        existingPinned: semesterSlots.filter((s) => s.isPinned || s.isManualLock),
      }),
    [db.classes, db.subjects, draftCurriculum, db.teachers, draftConfig, semesterSlots]
  );

  const handleRunSolver = () => {
    const res = runSmartTimetableSolver({
      semester,
      classes: db.classes,
      subjects: db.subjects,
      curriculum: draftCurriculum,
      teachers: db.teachers,
      config: draftConfig,
      existingSlots: draftSlots,
    });
    const otherSemesterSlots = draftSlots.filter((s) => s.semester !== semester);
    setDraftSlots([...otherSemesterSlots, ...res.slots]);
    setLastRun(res);
  };

  const handleClearUnpinned = () => {
    setDraftSlots((prev) =>
      prev.filter((s) => s.semester !== semester || s.isPinned || s.isManualLock)
    );
    setLastRun(null);
  };

  const togglePinSlot = (slotId: string) => {
    setDraftSlots((prev) =>
      prev.map((s) => (s.id === slotId ? { ...s, isPinned: !s.isPinned } : s))
    );
  };

  const deleteSlot = (slotId: string) => {
    setDraftSlots((prev) => prev.filter((s) => s.id !== slotId));
  };

  const periodsToRender = useMemo(
    () => getPeriodsForShift('BOTH', draftConfig.morningPeriods),
    [draftConfig.morningPeriods]
  );

  const subMap = useMemo(() => new Map(db.subjects.map((s) => [s.code, s])), [db.subjects]);
  const teacherMap = useMemo(() => new Map(db.teachers.map((t) => [t.teacherId, t])), [db.teachers]);

  // Find slot covering (day, period) for selected entity
  const findSlotAt = (day: string, period: PeriodCode): { slot: TimetableSlot; isContinuation: boolean } | null => {
    const amOrder: PeriodCode[] =
      draftConfig.morningPeriods === 5 ? ['M1', 'M2', 'M3', 'M4', 'M5'] : ['M1', 'M2', 'M3', 'M4'];
    const nextInShift = (p: PeriodCode): PeriodCode | null => {
      const i = amOrder.indexOf(p);
      if (i >= 0 && i < amOrder.length - 1) return amOrder[i + 1];
      if (p === 'A1') return 'A2';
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
    for (const sl of semesterSlots) counts[sl.day] += sl.duration;
    return DAYS_OF_WEEK.map((d) => ({ day: d, hours: counts[d] }));
  }, [semesterSlots]);

  // Curriculum editor matrix profile list (Grade + Track)
  const profileKeys: Array<{ grade: number; track: TrackType; label: string }> = [
    { grade: 7, track: 'general', label: 'G7 General' },
    { grade: 8, track: 'general', label: 'G8 General' },
    { grade: 9, track: 'general', label: 'G9 General' },
    { grade: 10, track: 'general', label: 'G10 General' },
    { grade: 11, track: 'science', label: 'G11 Science' },
    { grade: 11, track: 'social', label: 'G11 Social' },
    { grade: 12, track: 'science', label: 'G12 Science' },
    { grade: 12, track: 'social', label: 'G12 Social' },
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
        (p) => p.grade === grade && p.track === track && p.subjectCode === subjectCode
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], weeklyHours: clean, isEnabled: clean > 0 };
        return copy;
      }
      const sub = subMap.get(subjectCode);
      return [
        ...prev,
        {
          grade,
          track,
          subjectCode,
          weeklyHours: clean,
          maxScore: sub?.maxScore ?? 50,
          isEnabled: clean > 0,
        },
      ];
    });
  };

  const hasUnsavedRules =
    JSON.stringify(draftConfig) !== JSON.stringify(db.config) ||
    JSON.stringify(draftCurriculum) !== JSON.stringify(db.curriculum);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">៨. កាលវិភាគស្វ័យប្រវត្តិ</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Smart Auto-Timetable
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Pre-schedule feasibility audit, Dynamic MRV scheduling, balanced days, and 1-step repair swaps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <select
            value={String(semester)}
            onChange={(e) => setSemester(Number(e.target.value) as 1 | 2)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
          >
            <option value="1">Semester 1</option>
            <option value="2">Semester 2</option>
          </select>

          <button
            type="button"
            onClick={handleRunSolver}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5" />
            Run Smart Scheduler
          </button>

          <button
            type="button"
            onClick={() => setConfirmSaveTimetable(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Save className="h-3.5 w-3.5" />
            Save Timetable
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 no-print">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setSubTab('schedule')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'schedule' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Timetable Grid ({semesterSlots.length} blocks)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'audit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Feasibility Audit ({audit.errorCount} err · {audit.warningCount} warn)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('curriculum')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'curriculum' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Curriculum Profiles (G7–12)
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-600">
          {audit.isFeasible ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Feasible
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
              <AlertTriangle className="h-3.5 w-3.5" />
              {audit.errorCount} capacity issue(s)
            </span>
          )}
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            Labs: {audit.totalLabHoursDemand}h / {audit.totalLabHoursSupply}h
          </span>
          {hasUnsavedRules && (
            <button
              type="button"
              onClick={() => setConfirmSaveRules(true)}
              className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Save Rules to Sheets
            </button>
          )}
        </div>
      </div>

      {/* Last Run Quality Summary Strip */}
      {lastRun && subTab === 'schedule' && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6 no-print">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs text-slate-500">Placed Blocks</p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-700">
              {lastRun.placedBlocks}/{lastRun.totalBlocks}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs text-slate-500">Hard Conflicts</p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
              {lastRun.hardConflicts}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs text-slate-500">Swap Recoveries</p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
              {lastRun.swapRecoveries}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs text-slate-500">2h → 1+1 Splits</p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
              {lastRun.splitFallbacks}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs text-slate-500">Teacher Idle Gaps</p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
              {lastRun.teacherIdleGaps}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs text-slate-500">Solver Time</p>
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
                {(['class', 'teacher', 'room'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setViewMode(m)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                      viewMode === m ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    By {m}
                  </button>
                ))}
              </div>

              {viewMode === 'class' && (
                <select
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono"
                >
                  {db.classes.map((c) => (
                    <option key={c.classCode} value={c.classCode}>
                      {c.classCode} · G{c.grade} {TRACK_LABELS[c.track].en} ({c.shift})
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
                  {db.teachers.map((t) => (
                    <option key={t.teacherId} value={t.teacherId}>
                      {t.teacherId} · {t.khmerName} ({t.subject})
                    </option>
                  ))}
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
                      Computer Lab: {rm}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <button
              type="button"
              onClick={handleClearUnpinned}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Unpinned
            </button>
          </div>

          {/* Weekly Timetable Matrix */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden print-sheet">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="px-3 py-3 w-28">Period</th>
                    {DAYS_OF_WEEK.map((d) => (
                      <th key={d} className="px-3 py-3 min-w-[140px]">
                        {d}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {periodsToRender.map((p) => {
                    const meta = PERIOD_META[p];
                    return (
                      <tr key={p}>
                        <td className="border-r border-slate-200 bg-slate-50/70 px-3 py-3 align-top">
                          <p className="font-mono font-semibold text-slate-900">{meta.label}</p>
                          <p className="font-mono text-[11px] text-slate-500">{meta.time}</p>
                        </td>
                        {DAYS_OF_WEEK.map((d) => {
                          if (d === 'Sat' && meta.shift === 'PM') {
                            return (
                              <td
                                key={d}
                                className="border-r last:border-r-0 border-slate-200 bg-slate-100/70 px-3 py-4 text-center text-[11px] text-slate-400"
                              >
                                Sat PM Free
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
                                    {sub?.khmerName ?? slot.subjectCode}
                                    {isContinuation ? ' (cont.)' : ''}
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
                                      title={slot.isPinned ? 'Unpin slot' : 'Pin slot'}
                                    >
                                      <Pin className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => deleteSlot(slot.id)}
                                      className="rounded p-1 text-slate-400 hover:bg-white hover:text-rose-600"
                                      title="Remove slot"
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
              <h2 className="text-sm font-semibold text-slate-900 mb-3">
                Daily Load Balance (School-Wide Hours)
              </h2>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dayDistChartData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#475569' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip />
                    <Bar dataKey="hours" fill="#059669" radius={[4, 4, 0, 0]} name="Scheduled hrs" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-slate-900 mb-2">
                Unplaced Blocks
              </h2>
              {!lastRun ? (
                <p className="text-xs text-slate-500">
                  Click &ldquo;Run Smart Scheduler&rdquo; to execute the Dynamic MRV solver and review placement diagnostics.
                </p>
              ) : lastRun.unplaced.length === 0 ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs text-emerald-800">
                  100% of assigned teacher blocks were placed with 0 hard conflicts.
                </div>
              ) : (
                <ul className="space-y-2 max-h-40 overflow-y-auto text-xs">
                  {lastRun.unplaced.map((u, idx) => (
                    <li
                      key={idx}
                      className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-rose-900"
                    >
                      <span className="font-mono font-semibold">
                        {u.classCode} · {u.subjectCode} ({u.duration}h)
                      </span>{' '}
                      — {u.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: STAGE 1 FEASIBILITY AUDIT & POLICY TOGGLES */}
      {subTab === 'audit' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Capacity Policy Controls (Resolve Gaps A &amp; B)
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <label className="block">
                <span className="font-medium text-slate-700">Morning Shift Periods/Day (Gap A)</span>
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
                  <option value="4">4 periods (AM = 24h/wk)</option>
                  <option value="5">5 periods (AM = 30h/wk)</option>
                </select>
              </label>

              <label className="block">
                <span className="font-medium text-slate-700">Computer Labs (Gap B)</span>
                <select
                  value={String(draftConfig.labRooms.length)}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    const rooms = Array.from({ length: n }, (_, i) => `LAB_${i + 1}`);
                    setDraftConfig({ ...draftConfig, labRooms: rooms });
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="2">2 Labs ({2 * (draftConfig.morningPeriods * 6 + 10)}h/wk)</option>
                  <option value="3">3 Labs ({3 * (draftConfig.morningPeriods * 6 + 10)}h/wk)</option>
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
                  <strong className="text-slate-900 block">ICT High School Only</strong>
                  Restrict computer lab demand to Grades 10–12.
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
                  <strong className="text-slate-900 block">Allow 2h → 1+1 Split Fallback</strong>
                  Split blocked double-periods into single hours when needed.
                </span>
              </label>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">
                Pre-Schedule Feasibility Report
              </h2>
            </div>
            {audit.issues.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-emerald-700">
                All capacity, lab, and teacher working-day checks passed.
              </div>
            ) : (
              <ul className="divide-y divide-slate-200">
                {audit.issues.map((issue) => (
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
                        {issue.severity.toUpperCase()} · {issue.category}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900">{issue.title}</p>
                    <p className="text-xs text-slate-600">{issue.detail}</p>
                    <p className="text-xs text-emerald-700">Suggestion: {issue.suggestion}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: GRADE + STREAM CURRICULUM PROFILES MATRIX (Gap C) */}
      {subTab === 'curriculum' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Weekly Hours by Grade &amp; Stream (MoEYS Fidelity)
              </h2>
              <p className="text-xs text-slate-500">
                Configure separate hours for Grade 11–12 Science vs. Social tracks.
              </p>
            </div>
            {hasUnsavedRules && (
              <button
                type="button"
                onClick={() => setConfirmSaveRules(true)}
                className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Save Profiles to Sheets
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="px-4 py-3">Subject</th>
                  {profileKeys.map((pk) => (
                    <th key={pk.label} className="px-2 py-3 text-center whitespace-nowrap">
                      {pk.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {db.subjects.map((sub) => (
                  <tr key={sub.code} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-medium text-slate-900 whitespace-nowrap">
                      {sub.khmerName} <span className="text-slate-400 font-normal">{sub.englishName}</span>
                    </td>
                    {profileKeys.map((pk) => {
                      const entry = draftCurriculum.find(
                        (p) => p.grade === pk.grade && p.track === pk.track && p.subjectCode === sub.code
                      );
                      return (
                        <td key={pk.label} className="px-1.5 py-1.5 text-center">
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
                  <td className="px-4 py-2.5">Total Hours / Week</td>
                  {profileKeys.map((pk) => {
                    const total = draftCurriculum
                      .filter((p) => p.grade === pk.grade && p.track === pk.track && p.isEnabled)
                      .reduce((s, p) => s + p.weeklyHours, 0);
                    const cap = pk.grade <= 9 ? draftConfig.morningPeriods * 6 : draftConfig.morningPeriods * 6 + 10;
                    return (
                      <td
                        key={pk.label}
                        className={`px-2 py-2.5 text-center font-mono tabular-nums ${
                          total > cap ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {total}/{cap}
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
        title={`Save Semester ${semester} Timetable to Google Sheets?`}
        description="Overwrites the Timetable tab in your connected Google Sheets database with the current schedule blocks."
        details={[
          `Semester ${semester} blocks: ${semesterSlots.length}`,
          `Pinned blocks preserved: ${semesterSlots.filter((s) => s.isPinned).length}`,
          `Total blocks across both semesters: ${draftSlots.length}`,
        ]}
        confirmLabel="Save Timetable"
        busy={saving}
        onConfirm={async () => {
          setSaving(true);
          try {
            await onSaveTimetable(draftSlots, `Saved Semester ${semester} timetable (${semesterSlots.length} blocks)`);
            setConfirmSaveTimetable(false);
          } finally {
            setSaving(false);
          }
        }}
        onCancel={() => setConfirmSaveTimetable(false)}
      />

      <ConfirmModal
        open={confirmSaveRules}
        title="Save Scheduling Policy & Curriculum Profiles?"
        description="Updates both the Config and CurriculumProfiles tabs in your Google Sheets database."
        details={[
          `Morning shift: ${draftConfig.morningPeriods} periods/day`,
          `Computer Labs: ${draftConfig.labRooms.join(', ')}`,
          `Curriculum rows: ${draftCurriculum.length}`,
        ]}
        confirmLabel="Save Rules"
        busy={saving}
        onConfirm={async () => {
          setSaving(true);
          try {
            await onSaveConfigAndCurriculum(
              draftConfig,
              draftCurriculum,
              'Updated scheduling policy & Grade+Stream curriculum profiles'
            );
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
