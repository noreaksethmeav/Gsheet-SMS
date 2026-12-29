import { useMemo, useState } from 'react';
import { Award, Download, FileSpreadsheet, Printer, Table2, X } from 'lucide-react';
import {
  EXAM_TERMS,
  MENTION_META,
  SCHOOL_NAME_EN,
  SCHOOL_NAME_KM,
  getLocalizedSubjectName,
  getMentionLabel,
  getSchoolName,
  getTermLabel,
  getTrackLabel,
} from '../constants/moeys';
import { useLanguage } from '../i18n/LanguageContext';
import type { ComputedCohortAnalytics } from '../utils/analytics';
import {
  buildPerClassExportSheets,
  downloadCsv,
  downloadWorkbook,
  type PerClassExportGroup,
} from '../utils/exports';
import type {
  EvaluatedStudentRow,
  ExamFilterState,
  SchoolClass,
  SchoolDatabase,
} from '../types/school';
import { ConfirmModal } from './ConfirmModal';
import { MultiCriteriaFilterBar } from './MultiCriteriaFilterBar';

function rankWithinClass(
  rows: EvaluatedStudentRow[],
  isSubjectFocus: boolean
): EvaluatedStudentRow[] {
  const withScore = rows
    .map((r) => ({
      row: r,
      score: isSubjectFocus ? r.subjectScore : r.average,
    }))
    .filter((x): x is { row: EvaluatedStudentRow; score: number } => x.score !== null);

  withScore.sort((a, b) => b.score - a.score);

  const rankMap = new Map<string, number>();
  let currentRank = 0;
  let lastScore: number | null = null;
  withScore.forEach((entry, idx) => {
    if (lastScore === null || Math.abs(entry.score - lastScore) > 0.0001) {
      currentRank = idx + 1;
      lastScore = entry.score;
    }
    rankMap.set(entry.row.student.studentId, currentRank);
  });

  const ranked = rows.map((r) => {
    const classRank = rankMap.get(r.student.studentId) ?? null;
    return {
      ...r,
      overallRank: isSubjectFocus ? r.overallRank : classRank,
      focusedRank: isSubjectFocus ? classRank : r.focusedRank,
      activeRank: classRank,
    };
  });

  ranked.sort((a, b) => {
    if (a.activeRank !== null && b.activeRank !== null) {
      if (a.activeRank !== b.activeRank) return a.activeRank - b.activeRank;
    } else if (a.activeRank !== null) {
      return -1;
    } else if (b.activeRank !== null) {
      return 1;
    }
    return a.student.khmerName.localeCompare(b.student.khmerName, 'km');
  });

  return ranked;
}

export function CheckingScoresView({
  db,
  authorizedClasses,
  filters,
  onFiltersChange,
  analytics,
  onExportToGoogleSheet,
}: {
  db: SchoolDatabase;
  authorizedClasses: SchoolClass[];
  filters: ExamFilterState;
  onFiltersChange: (next: ExamFilterState) => void;
  analytics: ComputedCohortAnalytics;
  onExportToGoogleSheet: (
    title: string,
    sheets: Array<{ name: string; rows: (string | number)[][] }>
  ) => Promise<void>;
}) {
  const { lang, t, pick } = useLanguage();
  const [viewMode, setViewMode] = useState<'matrix' | 'honor'>('matrix');
  const [selectedStudent, setSelectedStudent] = useState<EvaluatedStudentRow | null>(null);
  const [confirmSheetsExport, setConfirmSheetsExport] = useState(false);
  const [exporting, setExporting] = useState(false);

  const termObj = EXAM_TERMS.find((termItem) => termItem.id === filters.termId);
  const termLabel = termObj ? getTermLabel(termObj, lang) : filters.termId;
  const exportTitle =
    analytics.isSubjectFocus && analytics.focusedSubject
      ? `${pick('Checking Scores', 'ផ្ទៀងផ្ទាត់ពិន្ទុ', '成绩核对')} — ${getLocalizedSubjectName(analytics.focusedSubject, lang)}`
      : pick('Checking Scores Matrix', 'ផ្ទៀងផ្ទាត់ពិន្ទុ', '成绩核对表');

  // Calculate EVERY class strictly individually (never rank or average classes together!)
  const classGroups: PerClassExportGroup[] = useMemo(() => {
    const search = filters.studentSearch.trim().toLowerCase();
    const sortedClasses = [...analytics.targetClasses].sort(
      (a, b) => a.grade - b.grade || a.classCode.localeCompare(b.classCode)
    );

    const groups: PerClassExportGroup[] = [];

    for (const cls of sortedClasses) {
      const classScoped = analytics.scopedRows.filter((r) => r.classCode === cls.classCode);
      if (classScoped.length === 0) continue;

      // Step 1: Rank strictly inside THIS class across all students in THIS class
      const rankedInClass = rankWithinClass(classScoped, analytics.isSubjectFocus);

      // Step 2: Apply display filters (gender, mention, pass/fail, search, top-N per class)
      const visible = rankedInClass.filter((r) => {
        if (filters.genderFilter !== 'ALL' && r.student.gender !== filters.genderFilter) {
          return false;
        }
        if (filters.mentionFilter !== 'ALL' && r.activeMention !== filters.mentionFilter) {
          return false;
        }
        if (filters.passFailFilter !== 'ALL' && r.activeStatus !== filters.passFailFilter) {
          return false;
        }
        if (filters.topNFilter !== 'ALL') {
          if (r.activeRank === null || r.activeRank > filters.topNFilter) return false;
        }
        if (search) {
          const hay = `${r.student.studentId} ${r.student.khmerName} ${r.student.englishName} ${r.classCode}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });

      if (visible.length === 0) continue;

      // Step 3: Individual class KPIs from THIS class's visible rows
      const totalStudents = visible.length;
      const evalRows = visible.filter((r) => r.activeStatus !== 'no_score');
      const evaluated = evalRows.length;
      const passed = evalRows.filter((r) => r.activeStatus === 'pass').length;
      const failed = evalRows.filter((r) => r.activeStatus === 'fail').length;
      const passRate = evaluated > 0 ? (passed / evaluated) * 100 : 0;
      const failRate = evaluated > 0 ? (failed / evaluated) * 100 : 0;

      const avgVals = evalRows
        .map((r) =>
          analytics.isSubjectFocus ? r.subjectScore : r.average
        )
        .filter((v): v is number => v !== null);
      const classAverage =
        avgVals.length > 0 ? avgVals.reduce((a, b) => a + b, 0) / avgVals.length : null;

      // Step 4: Only show subjects that belong to THIS class
      const enabledSet = new Set<string>();
      for (const r of visible) {
        for (const code of r.enabledSubjects) enabledSet.add(code);
      }
      const classSubjects = analytics.unionSubjects.filter((s) => enabledSet.has(s.code));

      groups.push({
        classCode: cls.classCode,
        grade: cls.grade,
        trackLabel: getTrackLabel(cls.track, lang),
        subjects: classSubjects,
        rows: visible,
        totalStudents,
        evaluated,
        passed,
        failed,
        passRate,
        failRate,
        classAverage,
      });
    }

    return groups;
  }, [
    analytics.targetClasses,
    analytics.scopedRows,
    analytics.isSubjectFocus,
    analytics.unionSubjects,
    filters.genderFilter,
    filters.mentionFilter,
    filters.passFailFilter,
    filters.topNFilter,
    filters.studentSearch,
    lang,
  ]);

  const exportSheets = useMemo(
    () =>
      buildPerClassExportSheets({
        title: exportTitle,
        termLabel,
        groups: classGroups,
        focusedSubject: analytics.focusedSubject,
        lang,
      }),
    [exportTitle, termLabel, classGroups, analytics.focusedSubject, lang]
  );

  const handleCsv = () => {
    const combinedSections: (string | number)[][] = [];
    exportSheets.forEach((sheet, idx) => {
      if (idx > 0) combinedSections.push([], []);
      combinedSections.push(...sheet.rows);
    });
    downloadCsv(`checking-scores-${filters.termId}-per-class.csv`, combinedSections);
  };

  const handleExcel = () => {
    downloadWorkbook(`checking-scores-${filters.termId}-separate-classes.xlsx`, exportSheets);
  };

  const handleConfirmSheets = async () => {
    setExporting(true);
    try {
      await onExportToGoogleSheet(
        `SATKHS Scores (Per Class) · ${termObj?.labelEn ?? filters.termId}`,
        exportSheets
      );
      setConfirmSheetsExport(false);
    } finally {
      setExporting(false);
    }
  };

  const scrollToClass = (classCode: string) => {
    const el = document.getElementById(`class-section-${classCode}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">{t.menu.checking_scores}</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {pick('Checking Scores', 'ផ្ទៀងផ្ទាត់ពិន្ទុ', '成绩核对')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {classGroups.length > 1
              ? pick(
                  `${classGroups.length} classes calculated individually — each class is ranked separately and exported to its own sheet tab.`,
                  `គណនា ${classGroups.length} ថ្នាក់ដាច់ដោយឡែក — ថ្នាក់នីមួយៗមានចំណាត់ថ្នាក់ និងសន្លឹក Export ផ្ទាល់ខ្លួន។`,
                  `共 ${classGroups.length} 个班级独立计算 — 每个班级单独排名并导出到独立工作表。`
                )
              : pick(
                  `Single-class verification · ${classGroups[0]?.classCode ?? 'No class selected'}.`,
                  `ផ្ទៀងផ្ទាត់ថ្នាក់ទោល · ${classGroups[0]?.classCode ?? 'មិនទាន់ជ្រើសថ្នាក់'}។`,
                  `单班核对 · ${classGroups[0]?.classCode ?? '未选择班级'}。`
                )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'matrix'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              {pick('Score Matrix', 'តារាងពិន្ទុ', '成绩矩阵')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('honor')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'honor'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Award className="h-3.5 w-3.5" />
              {pick('Honor Roll', 'តារាងកិត្តិយស', '光荣榜')}
            </button>
          </div>

          <button
            type="button"
            disabled={exportSheets.length === 0}
            onClick={handleCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            disabled={exportSheets.length === 0}
            onClick={handleExcel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A56A] bg-[#FAF3E8] px-3 py-2 text-xs font-semibold text-[#59131A] hover:bg-[#F3E5CF] whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {classGroups.length > 1
              ? pick(`Excel (${classGroups.length} Sheets)`, `Excel (${classGroups.length} សន្លឹក)`, `Excel (${classGroups.length} 张表)`)
              : 'Excel'}
          </button>
          <button
            type="button"
            disabled={exportSheets.length === 0}
            onClick={() => setConfirmSheetsExport(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {classGroups.length > 1
              ? pick(`Google Sheets (${classGroups.length} Tabs)`, `Sheets (${classGroups.length} ផ្ទាំង)`, `Sheets (${classGroups.length} 页)`)
              : 'Google Sheets'}
          </button>
          <button
            type="button"
            disabled={classGroups.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Printer className="h-3.5 w-3.5" />
            {classGroups.length > 1
              ? pick(`Print (${classGroups.length} Pages)`, `បោះពុម្ព (${classGroups.length} ទំព័រ)`, `打印 (${classGroups.length} 页)`)
              : t.actions.print}
          </button>
        </div>
      </div>

      {/* Shared Multi-Criteria Filter Panel */}
      <MultiCriteriaFilterBar
        filters={filters}
        onChange={onFiltersChange}
        authorizedClasses={authorizedClasses}
        unionSubjects={analytics.unionSubjects}
        activeFilterCount={analytics.activeFilterCount}
        scopeSummaryText={analytics.filterSummaryText}
      />

      {/* Quick Class Jump Strip (when viewing multiple classes individually) */}
      {classGroups.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E7DAC6] bg-[#FAF5EC] px-4 py-3 no-print">
          <span className="text-xs font-semibold text-[#59131A] mr-1">
            {pick(
              `Individual Classes (${classGroups.length}):`,
              `ថ្នាក់នីមួយៗ (${classGroups.length})៖`,
              `各班级 (${classGroups.length})：`
            )}
          </span>
          {classGroups.map((g) => (
            <button
              key={g.classCode}
              type="button"
              onClick={() => scrollToClass(g.classCode)}
              className="rounded-lg border border-[#D8C6AA] bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:border-[#721821] hover:text-[#721821] transition-colors"
            >
              {g.classCode}{' '}
              <span className="font-mono font-normal text-slate-500">({g.totalStudents})</span>
            </button>
          ))}
        </div>
      )}

      {/* Per-Class Separate Results */}
      {classGroups.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
          <p className="text-sm font-medium text-slate-800">
            {pick(
              'No students match the selected filter criteria.',
              'គ្មានសិស្សត្រូវនឹងលក្ខខណ្ឌតម្រងដែលបានជ្រើសរើសទេ។',
              '没有符合所选筛选条件的学生。'
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {pick(
              'Adjust filters or reset to see all students in your active scope.',
              'កែតម្រូវតម្រង ឬកំណត់ឡើងវិញដើម្បីមើលសិស្សទាំងអស់។',
              '请调整筛选条件或重置以查看所有学生。'
            )}
          </p>
          <button
            type="button"
            onClick={() =>
              onFiltersChange({
                ...filters,
                gradeFilter: 'ALL',
                classSelection: 'ALL',
                trackFilter: 'ALL',
                subjectFilter: 'ALL',
                genderFilter: 'ALL',
                mentionFilter: 'ALL',
                passFailFilter: 'ALL',
                topNFilter: 'ALL',
                studentSearch: '',
              })
            }
            className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            {t.actions.resetFilters}
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {classGroups.map((group, gIdx) => {
            const honorRows = group.rows
              .filter((r) => r.activeRank !== null && r.activeRank <= 10)
              .slice(0, 10);

            return (
              <section
                key={group.classCode}
                id={`class-section-${group.classCode}`}
                className={`rounded-xl border border-slate-200 bg-white overflow-hidden print-sheet ${
                  gIdx < classGroups.length - 1 ? 'print:break-after-page' : ''
                }`}
              >
                {/* Print-only school letterhead per class */}
                <div className="print-only border-b border-slate-300 px-5 pt-4 pb-2">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="font-bold text-base">{getSchoolName(lang)}</p>
                      <p className="text-xs text-slate-600">{lang === 'en' ? SCHOOL_NAME_KM : SCHOOL_NAME_EN}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-sm">
                        {exportTitle} — {pick(`Class ${group.classCode}`, `ថ្នាក់ ${group.classCode}`, `${group.classCode} 班`)}
                      </p>
                      <p className="text-xs text-slate-600">
                        {termLabel} · {pick(`Grade ${group.grade}`, `ថ្នាក់ទី ${group.grade}`, `${group.grade}年级`)} · {group.trackLabel}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Individual Class Header & KPIs */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7DAC6] bg-[#FAF5EC] px-4 py-3">
                  <div>
                    <h2 className="text-base font-bold text-[#59131A]">
                      {pick(`Class ${group.classCode}`, `ថ្នាក់ ${group.classCode}`, `${group.classCode} 班`)}{' '}
                      <span className="text-xs font-medium text-slate-600">
                        · {pick(`Grade ${group.grade}`, `ថ្នាក់ទី ${group.grade}`, `${group.grade}年级`)} · {group.trackLabel} · {termLabel}
                      </span>
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      {pick(
                        `Ranked individually (#1–#${group.evaluated}) — not combined with other classes`,
                        `រៀបចំណាត់ថ្នាក់ដាច់ដោយឡែក (#1–#${group.evaluated}) — មិនបូកបញ្ចូលជាមួយថ្នាក់ផ្សេង`,
                        `独立排名 (#1–#${group.evaluated}) — 不与其他班级合并`
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                      <span className="text-slate-500 mr-1">{pick('Students:', 'សិស្ស៖', '人数：')}</span>
                      <strong className="font-mono tabular-nums text-slate-900">
                        {group.totalStudents}
                      </strong>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                      <span className="text-slate-500 mr-1">{pick('Passed:', 'ជាប់៖', '及格：')}</span>
                      <strong className="font-mono tabular-nums text-emerald-700">
                        {group.passed} ({group.passRate.toFixed(1)}%)
                      </strong>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                      <span className="text-slate-500 mr-1">{pick('Failed:', 'ធ្លាក់៖', '不及格：')}</span>
                      <strong className="font-mono tabular-nums text-rose-700">
                        {group.failed} ({group.failRate.toFixed(1)}%)
                      </strong>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                      <span className="text-slate-500 mr-1">
                        {analytics.isSubjectFocus
                          ? pick('Mean:', 'ម.ភាគ៖', '均分：')
                          : pick('Avg /50:', 'ម.ភាគ /50៖', '平均 /50：')}
                      </span>
                      <strong className="font-mono tabular-nums text-[#721821]">
                        {group.classAverage !== null ? group.classAverage.toFixed(2) : '—'}
                      </strong>
                    </div>
                  </div>
                </div>

                {viewMode === 'matrix' ? (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                            <th className="px-2.5 py-2.5 whitespace-nowrap">
                              {pick('Rank', 'ចំ.ថ្នាក់', '排名')}
                            </th>
                            <th className="px-2.5 py-2.5 whitespace-nowrap">
                              {pick('ID', 'អត្តលេខ', '学号')}
                            </th>
                            <th className="px-3 py-2.5 whitespace-nowrap">
                              {pick('Student Name', 'គោត្តនាម និងនាម', '姓名')}
                            </th>
                            <th className="px-2.5 py-2.5 text-center whitespace-nowrap">
                              {pick('Gender', 'ភេទ', '性别')}
                            </th>
                            {analytics.isSubjectFocus && analytics.focusedSubject ? (
                              <>
                                <th className="px-3 py-2.5 text-right whitespace-nowrap bg-emerald-50 text-emerald-900">
                                  {getLocalizedSubjectName(analytics.focusedSubject, lang, true)} (/{analytics.focusedSubject.maxScore})
                                </th>
                                <th className="px-3 py-2.5 text-right whitespace-nowrap">
                                  {pick('Avg /50', 'ម.ភាគ /50', '平均 /50')}
                                </th>
                              </>
                            ) : (
                              <>
                                {group.subjects.map((sub) => (
                                  <th
                                    key={sub.code}
                                    className="px-2 py-2.5 text-right whitespace-nowrap"
                                    title={`${sub.khmerName} (${sub.englishName})`}
                                  >
                                    {getLocalizedSubjectName(sub, lang, true)}
                                  </th>
                                ))}
                                <th className="px-2.5 py-2.5 text-right whitespace-nowrap">
                                  {pick('Total', 'សរុប', '总分')}
                                </th>
                                <th className="px-2.5 py-2.5 text-right whitespace-nowrap">
                                  {pick('Avg /50', 'ម.ភាគ', '平均')}
                                </th>
                              </>
                            )}
                            <th className="px-2.5 py-2.5 text-center whitespace-nowrap">
                              {pick('Mention', 'និទ្ទេស', '等级')}
                            </th>
                            <th className="px-2.5 py-2.5 whitespace-nowrap">
                              {pick('Result', 'លទ្ធផល', '结果')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {group.rows.map((row) => {
                            const m = row.activeMention;
                            return (
                              <tr
                                key={`${row.classCode}-${row.student.studentId}`}
                                onClick={() => setSelectedStudent(row)}
                                className="cursor-pointer hover:bg-slate-50 transition-colors"
                              >
                                <td className="px-3 py-2 font-mono tabular-nums font-semibold text-slate-900">
                                  {row.activeRank !== null ? `#${row.activeRank}` : '—'}
                                </td>
                                <td className="px-3 py-2 font-mono tabular-nums text-slate-600">
                                  {row.student.studentId}
                                </td>
                                <td className="px-3 py-2 whitespace-nowrap">
                                  <span className="font-medium text-slate-900">
                                    {row.student.khmerName}
                                  </span>
                                  {row.student.englishName && (
                                    <span className="ml-1.5 text-slate-400">
                                      {row.student.englishName}
                                    </span>
                                  )}
                                </td>
                                <td className="px-2.5 py-2 text-center text-slate-600">
                                  {row.student.gender === 'F' ? t.status.femaleShort : t.status.maleShort}
                                </td>
                                {analytics.isSubjectFocus && analytics.focusedSubject ? (
                                  <>
                                    <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-emerald-900 bg-emerald-50/40">
                                      {row.subjectScore !== null ? Number(row.subjectScore.toFixed(2)) : '—'}
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                                      {row.subjectNormalized50 !== null
                                        ? row.subjectNormalized50.toFixed(2)
                                        : '—'}
                                    </td>
                                  </>
                                ) : (
                                  <>
                                    {group.subjects.map((sub) => {
                                      const enabled = row.enabledSubjects.includes(sub.code);
                                      const val = row.subjectScores[sub.code];
                                      return (
                                        <td
                                          key={sub.code}
                                          className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-700"
                                        >
                                          {!enabled
                                            ? '—'
                                            : val !== null && val !== undefined
                                              ? Number(val.toFixed(2))
                                              : ''}
                                        </td>
                                      );
                                    })}
                                    <td className="px-3 py-2 text-right font-mono tabular-nums font-medium text-slate-900">
                                      {row.total !== null ? Number(row.total.toFixed(2)) : '—'}
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                                      {row.average !== null ? row.average.toFixed(2) : '—'}
                                    </td>
                                  </>
                                )}
                                <td className="px-2.5 py-2 text-center font-medium whitespace-nowrap">
                                  {m ? (
                                    <span className={MENTION_META[m].textClass}>{m}</span>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td className="px-2.5 py-2 font-medium whitespace-nowrap">
                                  {row.activeStatus === 'pass' ? (
                                    <span className="text-emerald-700">{t.status.pass}</span>
                                  ) : row.activeStatus === 'fail' ? (
                                    <span className="text-rose-700">{t.status.fail}</span>
                                  ) : (
                                    <span className="text-slate-400">{t.status.noScore}</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500 no-print">
                      {pick(
                        'Click any student row to open their printable Individual Report Card.',
                        'ចុចលើឈ្មោះសិស្សណាម្នាក់ដើម្បីបើកព្រឹត្តិបត្រពិន្ទុបោះពុម្ព។',
                        '点击任意学生行即可打开可打印的个人成绩单。'
                      )}
                    </div>
                  </>
                ) : (
                  /* Per-Class Official 2-Panel Honor Roll */
                  <div className="p-5 space-y-4">
                    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                      <div className="space-y-2.5">
                        <h3 className="text-xs font-semibold text-slate-900 border-b border-slate-200 pb-1.5">
                          {pick(
                            `Ranks 1–5 (Class ${group.classCode})`,
                            `ចំណាត់ថ្នាក់ ១–៥ (ថ្នាក់ ${group.classCode})`,
                            `第 1–5 名 (${group.classCode} 班)`
                          )}
                        </h3>
                        {honorRows.slice(0, 5).map((r) => (
                          <button
                            key={r.student.studentId}
                            type="button"
                            onClick={() => setSelectedStudent(r)}
                            className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5 text-left hover:bg-slate-50 transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="font-mono text-base font-bold tabular-nums text-emerald-700 w-7 shrink-0">
                                #{r.activeRank}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-slate-900">
                                  {r.student.khmerName}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {r.student.studentId} · {r.student.gender === 'F' ? t.status.femaleShort : t.status.maleShort}
                                </p>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="font-mono text-xs font-bold tabular-nums text-slate-900">
                                {analytics.isSubjectFocus
                                  ? `${r.subjectScore !== null ? Number(r.subjectScore.toFixed(2)) : '—'} / ${r.subjectMax ?? ''}`
                                  : `${r.average?.toFixed(2) ?? '—'} / 50`}
                              </p>
                              <p
                                className={`text-[11px] font-medium ${
                                  r.activeMention ? MENTION_META[r.activeMention].textClass : 'text-slate-400'
                                }`}
                              >
                                {pick('Mention', 'និទ្ទេស', '等级')} {r.activeMention ?? '—'}
                              </p>
                            </div>
                          </button>
                        ))}
                        {honorRows.slice(0, 5).length === 0 && (
                          <p className="text-xs text-slate-500 py-3">
                            {pick(
                              'No ranked students in this class.',
                              'មិនទាន់មានសិស្សមានចំណាត់ថ្នាក់ក្នុងថ្នាក់នេះទេ។',
                              '该班级暂无已排名学生。'
                            )}
                          </p>
                        )}
                      </div>

                      <div className="space-y-2.5">
                        <h3 className="text-xs font-semibold text-slate-900 border-b border-slate-200 pb-1.5">
                          {pick(
                            `Ranks 6–10 (Class ${group.classCode})`,
                            `ចំណាត់ថ្នាក់ ៦–១០ (ថ្នាក់ ${group.classCode})`,
                            `第 6–10 名 (${group.classCode} 班)`
                          )}
                        </h3>
                        {honorRows.slice(5, 10).map((r) => (
                          <button
                            key={r.student.studentId}
                            type="button"
                            onClick={() => setSelectedStudent(r)}
                            className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5 text-left hover:bg-slate-50 transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="font-mono text-base font-bold tabular-nums text-slate-600 w-7 shrink-0">
                                #{r.activeRank}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-slate-900">
                                  {r.student.khmerName}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {r.student.studentId} · {r.student.gender === 'F' ? t.status.femaleShort : t.status.maleShort}
                                </p>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="font-mono text-xs font-bold tabular-nums text-slate-900">
                                {analytics.isSubjectFocus
                                  ? `${r.subjectScore !== null ? Number(r.subjectScore.toFixed(2)) : '—'} / ${r.subjectMax ?? ''}`
                                  : `${r.average?.toFixed(2) ?? '—'} / 50`}
                              </p>
                              <p
                                className={`text-[11px] font-medium ${
                                  r.activeMention ? MENTION_META[r.activeMention].textClass : 'text-slate-400'
                                }`}
                              >
                                {pick('Mention', 'និទ្ទេស', '等级')} {r.activeMention ?? '—'}
                              </p>
                            </div>
                          </button>
                        ))}
                        {honorRows.slice(5, 10).length === 0 && (
                          <p className="text-xs text-slate-500 py-3">
                            {pick(
                              'Fewer than 6 ranked students in this class.',
                              'សិស្សមានចំណាត់ថ្នាក់តិចជាង ៦ នាក់ក្នុងថ្នាក់នេះ។',
                              '该班级已排名学生少于 6 人。'
                            )}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Printable Individual Report Card Modal */}
      {selectedStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl print-sheet">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 no-print">
              <h2 className="text-base font-semibold text-slate-900">
                {pick('Individual Report Card', 'ព្រឹត្តិបត្រពិន្ទុបុគ្គល', '个人成绩单')}
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Printer className="h-3.5 w-3.5" />
                  {pick('Print Card', 'បោះពុម្ពព្រឹត្តិបត្រ', '打印成绩单')}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedStudent(null)}
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label={t.actions.close}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-5">
              <div className="text-center border-b border-slate-200 pb-4">
                <p className="text-sm font-bold text-slate-900">{getSchoolName(lang)}</p>
                <p className="text-xs text-slate-600">{lang === 'en' ? SCHOOL_NAME_KM : SCHOOL_NAME_EN}</p>
                <p className="mt-2 text-base font-semibold text-slate-900">
                  {pick('Student Report Card', 'ព្រឹត្តិបត្រពិន្ទុសិស្ស', '学生个人成绩单')} ({termLabel})
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-xs text-slate-500">{pick('Student Name', 'ឈ្មោះសិស្ស', '学生姓名')}</span>
                  <p className="font-semibold text-slate-900">
                    {selectedStudent.student.khmerName}{' '}
                    {selectedStudent.student.englishName ? `(${selectedStudent.student.englishName})` : ''}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">{pick('ID · Class · Track', 'អត្តលេខ · ថ្នាក់ · ផ្នែក', '学号 · 班级 · 分科')}</span>
                  <p className="font-mono text-slate-900">
                    {selectedStudent.student.studentId} · {selectedStudent.classCode} ·{' '}
                    {getTrackLabel(selectedStudent.track, lang)}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">{pick('Gender · DOB', 'ភេទ · ថ្ងៃកំណើត', '性别 · 出生日期')}</span>
                  <p className="text-slate-900">
                    {selectedStudent.student.gender === 'F' ? t.status.female : t.status.male} ·{' '}
                    {selectedStudent.student.dob || '—'}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">{pick('Academic Year', 'ឆ្នាំសិក្សា', '学年')}</span>
                  <p className="font-mono text-slate-900">{db.config.activeAcademicYear}</p>
                </div>
              </div>

              <table className="w-full border-collapse text-sm border border-slate-200">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="px-3 py-2 text-left">{pick('Subject', 'មុខវិជ្ជា', '科目')}</th>
                    <th className="px-3 py-2 text-right">{pick('Score', 'ពិន្ទុ', '成绩')}</th>
                    <th className="px-3 py-2 text-right">{pick('Max', 'អតិបរមា', '满分')}</th>
                    <th className="px-3 py-2 text-left">{pick('Mention', 'និទ្ទេស', '等级')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {selectedStudent.enabledSubjects.map((code) => {
                    const sub = db.subjects.find((s) => s.code === code);
                    const sc = selectedStudent.subjectScores[code];
                    const mx = selectedStudent.subjectMaxes[code];
                    const mn = selectedStudent.subjectMentions[code];
                    return (
                      <tr key={code}>
                        <td className="px-3 py-2 text-slate-900">
                          {sub ? getLocalizedSubjectName(sub, lang) : code}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {sc !== null && sc !== undefined ? Number(sc.toFixed(2)) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500">
                          {mx}
                        </td>
                        <td
                          className={`px-3 py-2 text-xs font-medium ${
                            mn ? MENTION_META[mn].textClass : 'text-slate-400'
                          }`}
                        >
                          {mn ? `${mn} · ${getMentionLabel(mn, lang)}` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t border-slate-200 font-semibold">
                    <td className="px-3 py-2.5">
                      {pick(
                        `Total & Average (Divisor ${selectedStudent.divisor.toFixed(1)})`,
                        `សរុប និងមធ្យមភាគ (តួចែក ${selectedStudent.divisor.toFixed(1)})`,
                        `总分与平均分 (除数 ${selectedStudent.divisor.toFixed(1)})`
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {selectedStudent.total !== null ? Number(selectedStudent.total.toFixed(2)) : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {pick('Avg:', 'ម.ភាគ៖', '平均：')} {selectedStudent.average !== null ? selectedStudent.average.toFixed(2) : '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      {pick('Class Rank', 'ចំ.ថ្នាក់', '班级排名')} #{selectedStudent.activeRank ?? '—'} · {selectedStudent.mention ?? '—'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmSheetsExport}
        title={pick(
          'Export Separate Class Tabs to Google Sheets?',
          'នាំចេញថ្នាក់នីមួយៗទៅជាផ្ទាំងដាច់ដោយឡែកក្នុង Google Sheets?',
          '将各班级分别导出到 Google Sheets 工作表？'
        )}
        description={pick(
          'Creates one new Google Spreadsheet where each class has its own tab, individually calculated and ranked.',
          'បង្កើត Google Spreadsheet ថ្មីមួយ ដែលថ្នាក់នីមួយៗមានផ្ទាំងដាច់ដោយឡែក គណនា និងរៀបចំណាត់ថ្នាក់ដាច់ដោយឡែក។',
          '将创建一个新的 Google 电子表格，每个班级拥有独立工作表并单独计算和排名。'
        )}
        details={[
          `${pick('Exam Period', 'សម័យប្រឡង', '考试期间')}: ${termLabel}`,
          `${pick('Class Tabs', 'ផ្ទាំងថ្នាក់', '班级工作表')}: ${classGroups.map((g) => g.classCode).join(', ')} (${classGroups.length})`,
          pick(
            'No combined multi-class ranking sheet is created.',
            'មិនបង្កើតផ្ទាំងចំណាត់ថ្នាក់រួមបញ្ចូលគ្នាទេ។',
            '不会创建跨班合并排名表。'
          ),
        ]}
        confirmLabel={pick(
          `Create ${classGroups.length} Tab${classGroups.length === 1 ? '' : 's'}`,
          `បង្កើត ${classGroups.length} ផ្ទាំង`,
          `创建 ${classGroups.length} 个工作表`
        )}
        busy={exporting}
        onConfirm={handleConfirmSheets}
        onCancel={() => setConfirmSheetsExport(false)}
      />
    </div>
  );
}
