import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download } from 'lucide-react';
import { EXAM_TERMS } from '../constants/moeys';
import { getClassCurriculum } from '../utils/analytics';
import { downloadCsv } from '../utils/exports';
import type { SchoolDatabase } from '../types/school';

export function ScoreAuditView({ db }: { db: SchoolDatabase }) {
  const nonAggTerms = EXAM_TERMS.filter((t) => !t.isAggregate);
  const [termId, setTermId] = useState(nonAggTerms[0]?.id ?? 'nov');
  const [gradeFilter, setGradeFilter] = useState<'ALL' | number>('ALL');

  const auditRows = useMemo(() => {
    const scoreIndex = new Set(
      db.scores
        .filter((sc) => sc.academicYear === db.config.activeAcademicYear && sc.termId === termId)
        .map((sc) => `${sc.classCode}|${sc.studentId}|${sc.subjectCode}`)
    );

    const classes = db.classes.filter(
      (c) => c.status === 'ACTIVE' && (gradeFilter === 'ALL' || c.grade === gradeFilter)
    );

    return classes.map((cls) => {
      const sts = db.students.filter((s) => s.status === 'ACTIVE' && s.classCode === cls.classCode);
      const curr = getClassCurriculum(cls, db.curriculum, db.subjects);
      const expected = sts.length * curr.length;
      let entered = 0;
      const missingSubjects: string[] = [];

      for (const entry of curr) {
        let subCount = 0;
        for (const st of sts) {
          if (scoreIndex.has(`${cls.classCode}|${st.studentId}|${entry.subject.code}`)) {
            entered++;
            subCount++;
          }
        }
        if (sts.length > 0 && subCount < sts.length) {
          missingSubjects.push(`${entry.subject.englishName} (${subCount}/${sts.length})`);
        }
      }

      const pct = expected > 0 ? (entered / expected) * 100 : 0;
      return {
        classCode: cls.classCode,
        grade: cls.grade,
        students: sts.length,
        subjects: curr.length,
        expected,
        entered,
        missing: Math.max(0, expected - entered),
        pct,
        missingSubjects,
      };
    });
  }, [db, termId, gradeFilter]);

  const totals = useMemo(() => {
    const expected = auditRows.reduce((s, r) => s + r.expected, 0);
    const entered = auditRows.reduce((s, r) => s + r.entered, 0);
    return {
      expected,
      entered,
      missing: Math.max(0, expected - entered),
      pct: expected > 0 ? (entered / expected) * 100 : 0,
    };
  }, [auditRows]);

  const handleExport = () => {
    downloadCsv(`score-audit-${termId}.csv`, [
      ['Class', 'Grade', 'Students', 'Subjects', 'Entered', 'Expected', 'Missing', 'Completion %'],
      ...auditRows.map((r) => [
        r.classCode,
        r.grade,
        r.students,
        r.subjects,
        r.entered,
        r.expected,
        r.missing,
        r.pct.toFixed(1),
      ]),
    ]);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">៣. របាយការណ៍សវនកម្មពិន្ទុ</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Score Audit &amp; Completion
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Check score entry completeness and missing subject entries across all active classes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={gradeFilter === 'ALL' ? 'ALL' : String(gradeFilter)}
            onChange={(e) => setGradeFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
          >
            <option value="ALL">All Grades</option>
            {[7, 8, 9, 10, 11, 12].map((g) => (
              <option key={g} value={String(g)}>
                Grade {g}
              </option>
            ))}
          </select>
          <select
            value={termId}
            onChange={(e) => setTermId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
          >
            {nonAggTerms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.labelEn}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Overall Completion</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
            {totals.pct.toFixed(1)}%
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Scores Entered</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {totals.entered.toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Missing Entries</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-rose-700">
            {totals.missing.toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Expected Total</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-700">
            {totals.expected.toLocaleString()}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3">Class</th>
                <th className="px-4 py-3 text-right">Students</th>
                <th className="px-4 py-3 text-right">Entered / Expected</th>
                <th className="px-4 py-3 text-right">Completion</th>
                <th className="px-4 py-3">Missing Subjects</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {auditRows.map((r) => (
                <tr key={r.classCode} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                    {r.classCode}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {r.students}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {r.entered} / {r.expected}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {r.students === 0 ? (
                      <span className="text-slate-400">No students</span>
                    ) : r.missing === 0 ? (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        100%
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {r.pct.toFixed(0)}%
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-600">
                    {r.students === 0
                      ? '—'
                      : r.missingSubjects.length === 0
                        ? 'Complete'
                        : r.missingSubjects.join(', ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
