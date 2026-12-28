import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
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
} from '../constants/moeys';
import type { ComputedCohortAnalytics } from '../utils/analytics';
import {
  buildSummaryAFExportSheets,
  downloadCsv,
  downloadWorkbook,
} from '../utils/exports';
import type { ExamFilterState, SchoolClass } from '../types/school';
import { ConfirmModal } from './ConfirmModal';
import { MultiCriteriaFilterBar } from './MultiCriteriaFilterBar';

export function SummaryAFView({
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

  const stackedData = useMemo(
    () =>
      analytics.subjectAFSummaries.map((s) => ({
        subject: s.subject.englishName.slice(0, 8),
        A: s.mentions.A.total,
        B: s.mentions.B.total,
        C: s.mentions.C.total,
        D: s.mentions.D.total,
        E: s.mentions.E.total,
        F: s.mentions.F.total,
      })),
    [analytics.subjectAFSummaries]
  );

  const overallPieData = useMemo(
    () =>
      MENTION_ORDER.map((m) => ({
        name: `Grade ${m}`,
        value: analytics.overallAFSummary.mentions[m].total,
        color: MENTION_META[m].barColor,
      })).filter((d) => d.value > 0),
    [analytics.overallAFSummary]
  );

  const exportSheets = () =>
    buildSummaryAFExportSheets({
      filterSummary: analytics.filterSummaryText,
      subjectSummaries: analytics.subjectAFSummaries,
      classBreakdown: analytics.classBreakdownRows,
      isMultiClass: analytics.isMultiClass,
    });

  const handleCsv = () => {
    const sheets = exportSheets();
    downloadCsv(`summary-af-${filters.termId}.csv`, sheets[0].rows);
  };

  const handleExcel = () => {
    downloadWorkbook(`summary-af-${filters.termId}.xlsx`, exportSheets());
  };

  const handleConfirmSheets = async () => {
    setExporting(true);
    try {
      await onExportToGoogleSheet(
        `SATKHS Summary A-F · ${analytics.filterSummaryText}`,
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
          <p className="text-xs font-medium text-emerald-700">៥. បូកសរុបនិទ្ទេស</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Summary A–F
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Total and female grade counts across A–F calculated strictly over the filtered student cohort.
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

      {/* Print Header */}
      <div className="print-only border-b border-slate-300 pb-3 mb-4">
        <p className="font-bold text-base">{SCHOOL_NAME_KM} · {SCHOOL_NAME_EN}</p>
        <p className="text-xs text-slate-600">Summary A–F · {analytics.filterSummaryText}</p>
      </div>

      <MultiCriteriaFilterBar
        filters={filters}
        onChange={onFiltersChange}
        authorizedClasses={authorizedClasses}
        unionSubjects={analytics.unionSubjects}
        activeFilterCount={analytics.activeFilterCount}
        scopeSummaryText={analytics.filterSummaryText}
      />

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 no-print">
        <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-2">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Per-Subject A–F Stacked Distribution
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stackedData} margin={{ top: 4, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="subject" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {MENTION_ORDER.map((m) => (
                  <Bar
                    key={m}
                    dataKey={m}
                    stackId="af"
                    fill={MENTION_META[m].barColor}
                    name={`Grade ${m}`}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Overall A–F Distribution
          </h2>
          <div className="h-56 flex items-center justify-center">
            {overallPieData.length === 0 ? (
              <p className="text-xs text-slate-400">No evaluated scores</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={overallPieData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={2}
                  >
                    {overallPieData.map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <p className="text-center text-xs font-mono tabular-nums text-slate-500">
            {analytics.overallAFSummary.evaluated} evaluated student(s)
          </p>
        </div>
      </div>

      {/* Per-Subject A–F Matrix */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden print-sheet">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Per-Subject A–F Matrix <span className="font-normal text-slate-500">· format: Total (Female)</span>
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <th className="px-4 py-3">Subject</th>
                <th className="px-3 py-3 text-right">Evaluated</th>
                <th className="px-3 py-3 text-right">Mean</th>
                {MENTION_ORDER.map((m) => (
                  <th key={m} className={`px-3 py-3 text-center ${MENTION_META[m].textClass}`}>
                    {m}
                  </th>
                ))}
                <th className="px-4 py-3 text-right">Pass Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {analytics.subjectAFSummaries.map((s) => (
                <tr key={s.subject.code} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                    {s.subject.khmerName}
                    <span className="ml-1.5 text-slate-400 font-normal">{s.subject.englishName}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {s.evaluated}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {s.meanScore !== null ? s.meanScore.toFixed(1) : '—'}
                  </td>
                  {MENTION_ORDER.map((m) => (
                    <td key={m} className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-800">
                      {s.mentions[m].total}{' '}
                      <span className="text-slate-400">({s.mentions[m].female})</span>
                    </td>
                  ))}
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium text-emerald-700">
                    {s.passRate.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                <td className="px-4 py-3">Overall Summary (Cohort Average)</td>
                <td className="px-3 py-3 text-right font-mono tabular-nums">
                  {analytics.overallAFSummary.evaluated}
                </td>
                <td className="px-3 py-3 text-right font-mono tabular-nums">
                  {analytics.kpis.cohortAverage !== null
                    ? analytics.kpis.cohortAverage.toFixed(2)
                    : '—'}
                </td>
                {MENTION_ORDER.map((m) => (
                  <td key={m} className="px-3 py-3 text-center font-mono tabular-nums">
                    {analytics.overallAFSummary.mentions[m].total}{' '}
                    <span className="font-normal text-slate-500">
                      ({analytics.overallAFSummary.mentions[m].female})
                    </span>
                  </td>
                ))}
                <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                  {analytics.kpis.passRate.toFixed(1)}%
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Per-Class A–F Breakdown Table (Multi-Class Mode) */}
      {analytics.isMultiClass && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden print-break-avoid">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Per-Class A–F Breakdown
              </h2>
              <p className="text-xs text-slate-500">
                Click any class row to focus on that room.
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
                  <th className="px-3 py-3 text-right">Evaluated</th>
                  {MENTION_ORDER.map((m) => (
                    <th key={m} className={`px-3 py-3 text-center ${MENTION_META[m].textClass}`}>
                      {m} (Tot/F)
                    </th>
                  ))}
                  <th className="px-4 py-3 text-right">Pass Rate</th>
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
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{b.evaluated}</td>
                    {MENTION_ORDER.map((m) => (
                      <td key={m} className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-700">
                        {b.mentions[m].total}/{b.mentions[m].female}
                      </td>
                    ))}
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium text-emerald-700">
                      {b.passRate.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <ConfirmModal
        open={confirmSheets}
        title="Export Summary A–F to Google Sheets?"
        description="Creates a new Google Spreadsheet containing the filtered Per-Subject A–F Matrix (plus Per-Class A–F Breakdown in multi-class mode)."
        details={[
          `Active Scope: ${analytics.filterSummaryText}`,
          `Subjects: ${analytics.subjectAFSummaries.length}`,
          `Evaluated Students: ${analytics.overallAFSummary.evaluated}`,
        ]}
        confirmLabel="Create Export Sheet"
        busy={exporting}
        onConfirm={handleConfirmSheets}
        onCancel={() => setConfirmSheets(false)}
      />
    </div>
  );
}
