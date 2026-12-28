import { useState } from 'react';
import { Award, Download, FileSpreadsheet, Printer, Table2, X } from 'lucide-react';
import {
  EXAM_TERMS,
  MENTION_META,
  SCHOOL_NAME_EN,
  SCHOOL_NAME_KM,
  TRACK_LABELS,
} from '../constants/moeys';
import type { ComputedCohortAnalytics } from '../utils/analytics';
import {
  buildScoresMatrixExportRows,
  downloadCsv,
  downloadWorkbook,
} from '../utils/exports';
import type {
  EvaluatedStudentRow,
  ExamFilterState,
  SchoolClass,
  SchoolDatabase,
} from '../types/school';
import { ConfirmModal } from './ConfirmModal';
import { MultiCriteriaFilterBar } from './MultiCriteriaFilterBar';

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
  onExportToGoogleSheet: (title: string, sheets: Array<{ name: string; rows: (string | number)[][] }>) => Promise<void>;
}) {
  const [viewMode, setViewMode] = useState<'matrix' | 'honor'>('matrix');
  const [selectedStudent, setSelectedStudent] = useState<EvaluatedStudentRow | null>(null);
  const [confirmSheetsExport, setConfirmSheetsExport] = useState(false);
  const [exporting, setExporting] = useState(false);

  const termObj = EXAM_TERMS.find((t) => t.id === filters.termId);
  const exportTitle = analytics.isSubjectFocus && analytics.focusedSubject
    ? `Checking Scores — ${analytics.focusedSubject.englishName}`
    : 'Checking Scores Matrix';

  const makeExportRows = () =>
    buildScoresMatrixExportRows({
      title: exportTitle,
      filterSummary: analytics.filterSummaryText,
      rows: analytics.filteredRows,
      subjects: analytics.unionSubjects,
      isMultiClass: analytics.isMultiClass,
      focusedSubject: analytics.focusedSubject,
    });

  const handleCsv = () => {
    downloadCsv(`checking-scores-${filters.termId}.csv`, makeExportRows());
  };

  const handleExcel = () => {
    downloadWorkbook(`checking-scores-${filters.termId}.xlsx`, [
      { name: 'Checking Scores', rows: makeExportRows() },
    ]);
  };

  const handleConfirmSheets = async () => {
    setExporting(true);
    try {
      await onExportToGoogleSheet(
        `SATKHS Scores · ${analytics.filterSummaryText}`,
        [{ name: 'Checking Scores', rows: makeExportRows() }]
      );
      setConfirmSheetsExport(false);
    } finally {
      setExporting(false);
    }
  };

  const honorRows = analytics.filteredRows
    .filter((r) => r.activeRank !== null && r.activeRank <= 10)
    .slice(0, 10);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">២. ផ្ទៀងផ្ទាត់ពិន្ទុ</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Checking Scores
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {analytics.isMultiClass
              ? `Multi-class view across ${analytics.targetClasses.length} classes using per-class MoEYS divisors.`
              : `Single-class verification · ${analytics.targetClasses[0]?.classCode ?? 'No class selected'}.`}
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
              Score Matrix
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
              Honor Roll
            </button>
          </div>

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
            onClick={() => setConfirmSheetsExport(true)}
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

      {/* Print-only Header */}
      <div className="print-only border-b border-slate-300 pb-3 mb-4">
        <div className="flex justify-between items-start">
          <div>
            <p className="font-bold text-base">{SCHOOL_NAME_KM}</p>
            <p className="text-xs text-slate-600">{SCHOOL_NAME_EN}</p>
          </div>
          <div className="text-right">
            <p className="font-semibold text-sm">{exportTitle}</p>
            <p className="text-xs text-slate-600">{analytics.filterSummaryText}</p>
          </div>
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

      {/* Compact KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <p className="text-xs text-slate-500">Matched Students</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
            {analytics.kpis.totalStudents}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <p className="text-xs text-slate-500">Evaluated</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
            {analytics.kpis.evaluated}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <p className="text-xs text-slate-500">Passed</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-emerald-700">
            {analytics.kpis.passed}{' '}
            <span className="text-xs font-medium text-slate-500">
              ({analytics.kpis.passRate.toFixed(1)}%)
            </span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <p className="text-xs text-slate-500">Failed</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-rose-700">
            {analytics.kpis.failed}{' '}
            <span className="text-xs font-medium text-slate-500">
              ({analytics.kpis.failRate.toFixed(1)}%)
            </span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 col-span-2 sm:col-span-1">
          <p className="text-xs text-slate-500">
            {analytics.isSubjectFocus ? 'Subject Mean' : 'Cohort Avg (/50)'}
          </p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
            {analytics.kpis.cohortAverage !== null
              ? analytics.kpis.cohortAverage.toFixed(2)
              : '—'}
          </p>
        </div>
      </div>

      {/* Main Content */}
      {analytics.filteredRows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
          <p className="text-sm font-medium text-slate-800">
            No students match the selected filter criteria.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Adjust filters or reset to see all students in your active scope.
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
            Reset Filters
          </button>
        </div>
      ) : viewMode === 'matrix' ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden print-sheet">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="px-3 py-3 whitespace-nowrap">Rank</th>
                  {analytics.isMultiClass && (
                    <th className="px-3 py-3 whitespace-nowrap">Class</th>
                  )}
                  <th className="px-3 py-3 whitespace-nowrap">ID</th>
                  <th className="px-3 py-3 whitespace-nowrap">Student Name</th>
                  <th className="px-3 py-3 whitespace-nowrap">Gender</th>
                  {analytics.isSubjectFocus && analytics.focusedSubject ? (
                    <>
                      <th className="px-3 py-3 text-right whitespace-nowrap bg-emerald-50 text-emerald-900">
                        {analytics.focusedSubject.khmerName} (/{analytics.focusedSubject.maxScore})
                      </th>
                      <th className="px-3 py-3 text-right whitespace-nowrap">Scaled /50</th>
                    </>
                  ) : (
                    <>
                      {analytics.unionSubjects.map((sub) => (
                        <th
                          key={sub.code}
                          className="px-2.5 py-3 text-right whitespace-nowrap"
                          title={sub.englishName}
                        >
                          {sub.englishName.slice(0, 5)}
                        </th>
                      ))}
                      <th className="px-3 py-3 text-right whitespace-nowrap">Total</th>
                      <th className="px-3 py-3 text-right whitespace-nowrap">Avg /50</th>
                    </>
                  )}
                  <th className="px-3 py-3 whitespace-nowrap">Mention</th>
                  <th className="px-3 py-3 whitespace-nowrap">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {analytics.filteredRows.map((row) => {
                  const m = row.activeMention;
                  return (
                    <tr
                      key={`${row.classCode}-${row.student.studentId}`}
                      onClick={() => setSelectedStudent(row)}
                      className="cursor-pointer hover:bg-slate-50 transition-colors"
                      title="Click to open Individual Report Card"
                    >
                      <td className="px-3 py-2.5 font-mono tabular-nums font-semibold text-slate-900">
                        {row.activeRank !== null ? `#${row.activeRank}` : '—'}
                      </td>
                      {analytics.isMultiClass && (
                        <td className="px-3 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                          {row.classCode}
                        </td>
                      )}
                      <td className="px-3 py-2.5 font-mono tabular-nums text-slate-600">
                        {row.student.studentId}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="font-medium text-slate-900">{row.student.khmerName}</span>
                        <span className="ml-1.5 text-slate-400">{row.student.englishName}</span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{row.student.gender}</td>
                      {analytics.isSubjectFocus && analytics.focusedSubject ? (
                        <>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-900 bg-emerald-50/40">
                            {row.subjectScore !== null ? Math.round(row.subjectScore) : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {row.subjectNormalized50 !== null
                              ? row.subjectNormalized50.toFixed(2)
                              : '—'}
                          </td>
                        </>
                      ) : (
                        <>
                          {analytics.unionSubjects.map((sub) => {
                            const enabled = row.enabledSubjects.includes(sub.code);
                            const val = row.subjectScores[sub.code];
                            return (
                              <td
                                key={sub.code}
                                className="px-2.5 py-2.5 text-right font-mono tabular-nums text-slate-700"
                              >
                                {!enabled
                                  ? '—'
                                  : val !== null && val !== undefined
                                    ? Math.round(val)
                                    : ''}
                              </td>
                            );
                          })}
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900">
                            {row.total !== null ? Math.round(row.total) : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {row.average !== null ? row.average.toFixed(2) : '—'}
                          </td>
                        </>
                      )}
                      <td className="px-3 py-2.5 font-medium whitespace-nowrap">
                        {m ? (
                          <span className={MENTION_META[m].textClass}>
                            {m}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-medium whitespace-nowrap">
                        {row.activeStatus === 'pass' ? (
                          <span className="text-emerald-700">Passed</span>
                        ) : row.activeStatus === 'fail' ? (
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
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-500 no-print">
            Click any student row to open their printable Individual Report Card.
          </div>
        </div>
      ) : (
        /* Official 2-Panel Honor Roll View */
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-6 print-sheet">
          <div className="text-center border-b border-slate-200 pb-4">
            <p className="text-xs font-medium text-slate-500">
              {SCHOOL_NAME_KM} · {SCHOOL_NAME_EN}
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">
              តារាងកិត្តិយស · Official Honor Roll
            </h2>
            <p className="mt-1 text-xs text-slate-600">{analytics.filterSummaryText}</p>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Panel 1: Top 5 */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-200 pb-2">
                Ranks 1–5
              </h3>
              {honorRows.slice(0, 5).map((r) => (
                <button
                  key={r.student.studentId}
                  type="button"
                  onClick={() => setSelectedStudent(r)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3 text-left hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-lg font-bold tabular-nums text-emerald-700 w-8 shrink-0">
                      #{r.activeRank}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{r.student.khmerName}</p>
                      <p className="text-xs text-slate-500">
                        {r.student.englishName} · {r.classCode} · {r.student.gender}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm font-bold tabular-nums text-slate-900">
                      {analytics.isSubjectFocus
                        ? `${r.subjectScore !== null ? Math.round(r.subjectScore) : '—'} / ${r.subjectMax ?? ''}`
                        : `${r.average?.toFixed(2) ?? '—'} / 50`}
                    </p>
                    <p className={`text-xs font-medium ${r.activeMention ? MENTION_META[r.activeMention].textClass : 'text-slate-400'}`}>
                      Mention {r.activeMention ?? '—'}
                    </p>
                  </div>
                </button>
              ))}
              {honorRows.slice(0, 5).length === 0 && (
                <p className="text-xs text-slate-500 py-4">No ranked students in this view.</p>
              )}
            </div>

            {/* Panel 2: Ranks 6–10 */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-200 pb-2">
                Ranks 6–10
              </h3>
              {honorRows.slice(5, 10).map((r) => (
                <button
                  key={r.student.studentId}
                  type="button"
                  onClick={() => setSelectedStudent(r)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3 text-left hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-lg font-bold tabular-nums text-slate-600 w-8 shrink-0">
                      #{r.activeRank}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{r.student.khmerName}</p>
                      <p className="text-xs text-slate-500">
                        {r.student.englishName} · {r.classCode} · {r.student.gender}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm font-bold tabular-nums text-slate-900">
                      {analytics.isSubjectFocus
                        ? `${r.subjectScore !== null ? Math.round(r.subjectScore) : '—'} / ${r.subjectMax ?? ''}`
                        : `${r.average?.toFixed(2) ?? '—'} / 50`}
                    </p>
                    <p className={`text-xs font-medium ${r.activeMention ? MENTION_META[r.activeMention].textClass : 'text-slate-400'}`}>
                      Mention {r.activeMention ?? '—'}
                    </p>
                  </div>
                </button>
              ))}
              {honorRows.slice(5, 10).length === 0 && (
                <p className="text-xs text-slate-500 py-4">Fewer than 6 students match the current filters.</p>
              )}
            </div>
          </div>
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
                Individual Report Card
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Card
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedStudent(null)}
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-5">
              <div className="text-center border-b border-slate-200 pb-4">
                <p className="text-sm font-bold text-slate-900">{SCHOOL_NAME_KM}</p>
                <p className="text-xs text-slate-600">{SCHOOL_NAME_EN}</p>
                <p className="mt-2 text-base font-semibold text-slate-900">
                  ព្រឹត្តិបត្រពិន្ទុ · Student Report Card ({termObj?.labelEn ?? filters.termId})
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-xs text-slate-500">Student Name</span>
                  <p className="font-semibold text-slate-900">
                    {selectedStudent.student.khmerName} ({selectedStudent.student.englishName})
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">ID · Class · Track</span>
                  <p className="font-mono text-slate-900">
                    {selectedStudent.student.studentId} · {selectedStudent.classCode} ·{' '}
                    {TRACK_LABELS[selectedStudent.track].en}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Gender · DOB</span>
                  <p className="text-slate-900">
                    {selectedStudent.student.gender === 'F' ? 'Female (ស្រី)' : 'Male (ប្រុស)'} ·{' '}
                    {selectedStudent.student.dob || '—'}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Academic Year</span>
                  <p className="font-mono text-slate-900">{db.config.activeAcademicYear}</p>
                </div>
              </div>

              <table className="w-full border-collapse text-sm border border-slate-200">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="px-3 py-2 text-left">Subject</th>
                    <th className="px-3 py-2 text-right">Score</th>
                    <th className="px-3 py-2 text-right">Max</th>
                    <th className="px-3 py-2 text-left">Mention</th>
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
                          {sub ? `${sub.khmerName} · ${sub.englishName}` : code}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {sc !== null && sc !== undefined ? Math.round(sc) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500">
                          {mx}
                        </td>
                        <td className={`px-3 py-2 text-xs font-medium ${mn ? MENTION_META[mn].textClass : 'text-slate-400'}`}>
                          {mn ? `${mn} · ${MENTION_META[mn].labelEn}` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t border-slate-200 font-semibold">
                    <td className="px-3 py-2.5">Total &amp; Average (Divisor {selectedStudent.divisor.toFixed(1)})</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {selectedStudent.total !== null ? Math.round(selectedStudent.total) : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      Avg: {selectedStudent.average !== null ? selectedStudent.average.toFixed(2) : '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      Rank #{selectedStudent.overallRank ?? '—'} · {selectedStudent.mention ?? '—'}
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
        title="Export Filtered Scores to Google Sheets?"
        description="Creates a new Google Spreadsheet containing only the currently filtered cohort and active filter metadata."
        details={[
          `Active Scope: ${analytics.filterSummaryText}`,
          `Student Rows: ${analytics.filteredRows.length}`,
          `Columns: ${analytics.isSubjectFocus && analytics.focusedSubject ? `Subject Focus (${analytics.focusedSubject.englishName})` : `${analytics.unionSubjects.length} subjects + Totals & Rank`}`,
        ]}
        confirmLabel="Create Export Sheet"
        busy={exporting}
        onConfirm={handleConfirmSheets}
        onCancel={() => setConfirmSheetsExport(false)}
      />
    </div>
  );
}
