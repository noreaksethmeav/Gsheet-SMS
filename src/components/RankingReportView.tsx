import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import {
  MENTION_META,
  MENTION_ORDER,
  SCHOOL_NAME_EN,
  SCHOOL_NAME_KM,
  TRACK_LABELS,
} from '../constants/moeys';
import type { ComputedCohortAnalytics } from '../utils/analytics';
import {
  buildRankingExportSheets,
  downloadCsv,
  downloadWorkbook,
} from '../utils/exports';
import type { ExamFilterState, SchoolClass } from '../types/school';
import { ConfirmModal } from './ConfirmModal';
import { MultiCriteriaFilterBar } from './MultiCriteriaFilterBar';

export function RankingReportView({
  authorizedClasses,
  filters,
  onFiltersChange,
  analytics,
  onExportToGoogleSheet,
}: {
  authorizedClasses: SchoolClass[];
  filters: ExamFilterState;
  onFiltersChange: (next: ExamFilterState) => void;
  analytics: ComputedCohortAnalytics;
  onExportToGoogleSheet: (title: string, sheets: Array<{ name: string; rows: (string | number)[][] }>) => Promise<void>;
}) {
  const [confirmSheets, setConfirmSheets] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Chart 1: Mention A-F distribution
  const mentionChartData = useMemo(
    () =>
      MENTION_ORDER.map((m) => ({
        mention: m,
        count: analytics.overallAFSummary.mentions[m].total,
        female: analytics.overallAFSummary.mentions[m].female,
        color: MENTION_META[m].barColor,
      })),
    [analytics.overallAFSummary]
  );

  // Chart 2: Subject Mean Scores OR Per-Class Mean Scores when single subject focused across multi-class
  const showClassMeansChart = analytics.isSubjectFocus && analytics.isMultiClass;
  const meanChartData = useMemo(() => {
    if (showClassMeansChart) {
      return analytics.classBreakdownRows.map((b) => ({
        label: b.classCode,
        mean: b.avgScore !== null ? Number(b.avgScore.toFixed(2)) : 0,
      }));
    }
    return analytics.subjectAFSummaries.map((s) => ({
      label: s.subject.englishName.slice(0, 7),
      mean: s.meanScore !== null ? Number(s.meanScore.toFixed(2)) : 0,
    }));
  }, [showClassMeansChart, analytics.classBreakdownRows, analytics.subjectAFSummaries]);

  // Chart 3: Pass / Fail ratio
  const passFailData = useMemo(
    () =>
      [
        { name: 'Passed', value: analytics.kpis.passed, color: '#059669' },
        { name: 'Failed', value: analytics.kpis.failed, color: '#DC2626' },
        ...(analytics.kpis.noScore > 0
          ? [{ name: 'No Score', value: analytics.kpis.noScore, color: '#CBD5E1' }]
          : []),
      ].filter((d) => d.value > 0),
    [analytics.kpis]
  );

  const exportSheets = () =>
    buildRankingExportSheets({
      filterSummary: analytics.filterSummaryText,
      rows: analytics.filteredRows,
      classBreakdown: analytics.classBreakdownRows,
      isMultiClass: analytics.isMultiClass,
      focusedSubject: analytics.focusedSubject,
    });

  const handleCsv = () => {
    const sheets = exportSheets();
    downloadCsv(`ranking-report-${filters.termId}.csv`, sheets[0].rows);
  };

  const handleExcel = () => {
    downloadWorkbook(`ranking-report-${filters.termId}.xlsx`, exportSheets());
  };

  const handleConfirmSheets = async () => {
    setExporting(true);
    try {
      await onExportToGoogleSheet(
        `SATKHS Ranking · ${analytics.filterSummaryText}`,
        exportSheets()
      );
      setConfirmSheets(false);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">៤. របាយការណ៍ចំណាត់ថ្នាក់</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Ranking Report
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {analytics.isSubjectFocus && analytics.focusedSubject
              ? `Ranked by ${analytics.focusedSubject.khmerName} (${analytics.focusedSubject.englishName}) using MoEYS 50-point scale.`
              : analytics.isMultiClass
                ? `Combined ranking across ${analytics.targetClasses.length} classes with per-class divisor fairness.`
                : `Single-class ranking · ${analytics.targetClasses[0]?.classCode ?? '—'}.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={handleCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={handleExcel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => setConfirmSheets(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Google Sheets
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

      {/* Print header */}
      <div className="print-only border-b border-slate-300 pb-3 mb-4">
        <p className="font-bold text-base">{SCHOOL_NAME_KM} · {SCHOOL_NAME_EN}</p>
        <p className="text-xs text-slate-600">Ranking Report · {analytics.filterSummaryText}</p>
      </div>

      <MultiCriteriaFilterBar
        filters={filters}
        onChange={onFiltersChange}
        authorizedClasses={authorizedClasses}
        unionSubjects={analytics.unionSubjects}
        activeFilterCount={analytics.activeFilterCount}
        scopeSummaryText={analytics.filterSummaryText}
      />

      {/* 5-Metric Dynamic KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Students</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {analytics.kpis.totalStudents}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
            {analytics.kpis.femalesTotal} female
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Passed</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
            {analytics.kpis.passed}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
            {analytics.kpis.passRate.toFixed(1)}% of evaluated
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Failed</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-rose-700">
            {analytics.kpis.failed}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
            {analytics.kpis.failRate.toFixed(1)}% of evaluated
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Females Passed</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {analytics.kpis.femalesPassed}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
            {analytics.kpis.femalesPassRate.toFixed(1)}% of females
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 col-span-2 lg:col-span-1">
          <p className="text-xs text-slate-500">
            {analytics.isSubjectFocus ? 'Subject Avg / High' : 'Cohort Avg / High'}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {analytics.kpis.cohortAverage !== null ? analytics.kpis.cohortAverage.toFixed(2) : '—'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums truncate">
            Max {analytics.kpis.highestScore !== null ? (analytics.isSubjectFocus ? Number(analytics.kpis.highestScore.toFixed(2)) : analytics.kpis.highestScore.toFixed(2)) : '—'} · {analytics.kpis.topStudentName}
          </p>
        </div>
      </div>

      {/* 3 Reactive Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 no-print">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Mention A–F Distribution
          </h2>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={mentionChartData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="mention" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="count" radius={[4, 4, 0, 0]} name="Students">
                  {mentionChartData.map((d) => (
                    <Cell key={d.mention} fill={d.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            {showClassMeansChart ? 'Per-Class Mean Score' : 'Subject Mean Scores'}
          </h2>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={meanChartData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="mean" fill="#059669" radius={[4, 4, 0, 0]} name="Mean Score" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Pass / Fail Ratio
          </h2>
          <div className="h-52 flex items-center justify-center">
            {passFailData.length === 0 ? (
              <p className="text-xs text-slate-400">No evaluated scores</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={passFailData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={2}
                  >
                    {passFailData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="flex justify-center gap-4 text-xs text-slate-600 mt-1">
            <span className="font-mono tabular-nums">Passed: {analytics.kpis.passed}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Failed: {analytics.kpis.failed}</span>
          </div>
        </div>
      </div>

      {/* Per-Class Comparison Breakdown (Multi-Class Mode) */}
      {analytics.isMultiClass && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden print-break-avoid">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Per-Class Comparison Breakdown
              </h2>
              <p className="text-xs text-slate-500">
                Click any class row to drill down into that single room.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {analytics.classBreakdownRows.length} classes
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Track</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Females</th>
                  <th className="px-4 py-3 text-right">Passed</th>
                  <th className="px-4 py-3 text-right">Failed</th>
                  <th className="px-4 py-3 text-right">Pass Rate</th>
                  <th className="px-4 py-3 text-right">Class Avg</th>
                  <th className="px-4 py-3 text-right">Highest</th>
                  <th className="px-4 py-3">Top Student</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {analytics.classBreakdownRows.map((b) => (
                  <tr
                    key={b.classCode}
                    onClick={() =>
                      onFiltersChange({
                        ...filters,
                        classSelection: b.classCode,
                        gradeFilter: b.schoolClass.grade,
                      })
                    }
                    className="cursor-pointer hover:bg-emerald-50/40 transition-colors"
                  >
                    <td className="px-4 py-2.5 font-mono font-semibold text-emerald-700">
                      {b.classCode}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{TRACK_LABELS[b.track].en}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{b.totalStudents}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">{b.females}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700 font-medium">{b.passed}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-700 font-medium">{b.failed}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{b.passRate.toFixed(1)}%</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {b.avgScore !== null ? b.avgScore.toFixed(2) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {b.highestScore !== null ? (analytics.isSubjectFocus ? Number(b.highestScore.toFixed(2)) : b.highestScore.toFixed(2)) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-800 whitespace-nowrap">
                      {b.topStudentName}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Combined Ranking Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden print-sheet">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            {analytics.isMultiClass ? 'Combined Ranking Table' : 'Class Ranking Table'}
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {analytics.filteredRows.length} rows
          </span>
        </div>

        {analytics.filteredRows.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            No students match the selected filter criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Rank</th>
                  {analytics.isMultiClass && <th className="px-4 py-3">Class</th>}
                  <th className="px-4 py-3">Student ID</th>
                  <th className="px-4 py-3">Khmer Name</th>
                  <th className="px-4 py-3">Gender</th>
                  <th className="px-4 py-3 text-right">
                    {analytics.isSubjectFocus && analytics.focusedSubject
                      ? `${analytics.focusedSubject.englishName} (/${analytics.focusedSubject.maxScore})`
                      : 'Total'}
                  </th>
                  <th className="px-4 py-3 text-right">
                    {analytics.isSubjectFocus ? 'Scaled /50' : 'Average /50'}
                  </th>
                  <th className="px-4 py-3">Mention</th>
                  <th className="px-4 py-3">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {analytics.filteredRows.map((r) => {
                  const m = r.activeMention;
                  return (
                    <tr key={`${r.classCode}-${r.student.studentId}`} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono tabular-nums font-semibold text-slate-900">
                        {r.activeRank !== null ? `#${r.activeRank}` : '—'}
                      </td>
                      {analytics.isMultiClass && (
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{r.classCode}</td>
                      )}
                      <td className="px-4 py-2.5 font-mono tabular-nums text-xs text-slate-600">
                        {r.student.studentId}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                        {r.student.khmerName}
                        <span className="ml-2 text-xs font-normal text-slate-400">
                          {r.student.englishName}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">{r.student.gender}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-800">
                        {analytics.isSubjectFocus
                          ? r.subjectScore !== null
                            ? Number(r.subjectScore.toFixed(2))
                            : '—'
                          : r.total !== null
                            ? Number(r.total.toFixed(2))
                            : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {analytics.isSubjectFocus
                          ? r.subjectNormalized50 !== null
                            ? r.subjectNormalized50.toFixed(2)
                            : '—'
                          : r.average !== null
                            ? r.average.toFixed(2)
                            : '—'}
                      </td>
                      <td className={`px-4 py-2.5 font-medium ${m ? MENTION_META[m].textClass : 'text-slate-400'}`}>
                        {m ? `${m} · ${MENTION_META[m].labelEn}` : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium">
                        {r.activeStatus === 'pass' ? (
                          <span className="text-emerald-700">Passed</span>
                        ) : r.activeStatus === 'fail' ? (
                          <span className="text-rose-700">Failed</span>
                        ) : (
                          <span className="text-slate-400">No Score</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmModal
        open={confirmSheets}
        title="Export Ranking Report to Google Sheets?"
        description="Creates a new Google Spreadsheet with the filtered ranking cohort (and Per-Class Breakdown tab when viewing multiple classes)."
        details={[
          `Active Scope: ${analytics.filterSummaryText}`,
          `Ranked Students: ${analytics.filteredRows.length}`,
          analytics.isMultiClass
            ? `Includes Per-Class Breakdown tab (${analytics.classBreakdownRows.length} classes)`
            : 'Single-class ranking sheet',
        ]}
        confirmLabel="Create Export Sheet"
        busy={exporting}
        onConfirm={handleConfirmSheets}
        onCancel={() => setConfirmSheets(false)}
      />
    </div>
  );
}
