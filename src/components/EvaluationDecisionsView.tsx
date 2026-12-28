import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  HelpCircle,
  Printer,
  TrendingUp,
} from 'lucide-react';
import {
  EXAM_TERMS,
  SCHOOL_NAME_KM,
  TRACK_LABELS,
} from '../constants/moeys';
import type { SchoolClass, SchoolDatabase } from '../types/school';
import { getClassCurriculum } from '../utils/analytics';
import { downloadCsv } from '../utils/exports';

type DecisionCategory = 'HONOR' | 'ON_TRACK' | 'SUPPORT' | 'AT_RISK' | 'MISSING';

const CATEGORY_META: Record<
  DecisionCategory,
  { labelKm: string; labelEn: string; badgeClass: string; rowBorder: string }
> = {
  HONOR: {
    labelKm: 'ល្អប្រសើរ / ប័ណ្ណសរសើរ',
    labelEn: 'Honor & Excellence',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    rowBorder: 'border-l-emerald-500',
  },
  ON_TRACK: {
    labelKm: 'ជាប់ស្ថិតក្នុងកម្រិតល្អ',
    labelEn: 'On Track',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
    rowBorder: 'border-l-sky-500',
  },
  SUPPORT: {
    labelKm: 'គួរតាមដាន / បំប៉នបន្ថែម',
    labelEn: 'Needs Support',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    rowBorder: 'border-l-amber-500',
  },
  AT_RISK: {
    labelKm: 'ប្រឈមធ្លាក់ / សម្រេចចិត្តបន្ទាន់',
    labelEn: 'At Risk',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    rowBorder: 'border-l-rose-500',
  },
  MISSING: {
    labelKm: 'ខ្វះទិន្នន័យពិន្ទុ',
    labelEn: 'Missing Scores',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    rowBorder: 'border-l-slate-400',
  },
};

export function EvaluationDecisionsView({
  db,
  authorizedClasses,
}: {
  db: SchoolDatabase;
  authorizedClasses: SchoolClass[];
}) {
  const activeClasses = useMemo(
    () =>
      authorizedClasses
        .filter((c) => c.status === 'ACTIVE')
        .sort((a, b) => a.grade - b.grade || a.classCode.localeCompare(b.classCode)),
    [authorizedClasses]
  );

  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [termId, setTermId] = useState<string>('nov');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | DecisionCategory>('ALL');

  const termMeta = useMemo(
    () => EXAM_TERMS.find((t) => t.id === termId) || EXAM_TERMS[0],
    [termId]
  );

  const evaluations = useMemo(() => {
    const classMap = new Map(activeClasses.map((c) => [c.classCode, c]));
    const targetClasses =
      classFilter === 'ALL'
        ? activeClasses
        : activeClasses.filter((c) => c.classCode === classFilter);
    const allowedCodes = new Set(targetClasses.map((c) => c.classCode));

    const constituents =
      termMeta.isAggregate && termMeta.constituentTerms ? termMeta.constituentTerms : [termId];

    // Score buckets
    const buckets = new Map<string, number[]>();
    for (const sc of db.scores) {
      if (sc.academicYear !== db.config.activeAcademicYear) continue;
      if (termId === 'annual' || constituents.includes(sc.termId)) {
        const key = `${sc.studentId}|${sc.subjectCode}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key)!.push(sc.score);
      }
    }
    const avgScoreMap = new Map<string, number>();
    buckets.forEach((vals, key) => {
      avgScoreMap.set(key, vals.reduce((a, b) => a + b, 0) / vals.length);
    });

    // Attendance unexcused absences + lates
    const absenceMap = new Map<string, number>();
    for (const rec of db.attendance) {
      if (!allowedCodes.has(rec.classCode)) continue;
      if (rec.status === 'ABSENT') {
        absenceMap.set(rec.studentId, (absenceMap.get(rec.studentId) || 0) + 1);
      }
    }

    // Curriculum cache per class
    const currCache = new Map<string, ReturnType<typeof getClassCurriculum>>();
    for (const c of targetClasses) {
      currCache.set(c.classCode, getClassCurriculum(c, db.curriculum, db.subjects));
    }

    return db.students
      .filter((st) => allowedCodes.has(st.classCode) && st.status !== 'TRANSFERRED')
      .map((st) => {
        const schoolClass = classMap.get(st.classCode)!;
        const curr = currCache.get(st.classCode) || [];
        let sum = 0;
        let maxSum = 0;
        let scoredCount = 0;
        const weakSubjects: string[] = [];

        for (const sub of curr) {
          const val = avgScoreMap.get(`${st.studentId}|${sub.subject.code}`);
          if (val !== undefined) {
            scoredCount += 1;
            sum += val;
            maxSum += sub.maxScore;
            if (val < sub.maxScore * 0.5) {
              weakSubjects.push(sub.subject.khmerName);
            }
          }
        }

        const avg = scoredCount > 0 && maxSum > 0 ? (sum / maxSum) * 50 : null;
        const absences = absenceMap.get(st.studentId) || 0;
        const missingCount = Math.max(0, curr.length - scoredCount);

        let category: DecisionCategory;
        let recommendationKm: string;

        if (avg === null || scoredCount === 0) {
          category = 'MISSING';
          recommendationKm = 'បញ្ចូលពិន្ទុដែលខ្វះដើម្បីវាយតម្លៃបានត្រឹមត្រូវ។';
        } else if (avg >= 40 && weakSubjects.length === 0 && absences < 3) {
          category = 'HONOR';
          recommendationKm = 'ស្នើសុំប័ណ្ណសរសើរ និងលើកទឹកចិត្តឱ្យបន្តរក្សាជ័យលាភី។';
        } else if (avg >= 30 && weakSubjects.length <= 1 && absences < 5) {
          category = 'ON_TRACK';
          recommendationKm =
            weakSubjects.length === 1
              ? `រៀនបានល្អ គួរពង្រឹងមុខវិជ្ជា ${weakSubjects[0]} បន្ថែម។`
              : 'បន្តការសិក្សាតាមផែនការធម្មតា។';
        } else if (avg < 25 || weakSubjects.length >= 4 || absences >= 8) {
          category = 'AT_RISK';
          const parts: string[] = [];
          if (weakSubjects.length > 0) {
            parts.push(`បង្រៀនបំប៉នមុខវិជ្ជា: ${weakSubjects.slice(0, 3).join(', ')}`);
          }
          if (absences >= 5) {
            parts.push(`ទំនាក់ទំនងអាណាព្យាបាលរឿងអវត្តមាន (${absences} ដង)`);
          }
          recommendationKm =
            parts.length > 0
              ? `អន្តរាគមន៍បន្ទាន់៖ ${parts.join(' · ')}។`
              : 'រៀបចំផែនការតាមដាន និងពិគ្រោះជាមួយអាណាព្យាបាល។';
        } else {
          category = 'SUPPORT';
          recommendationKm =
            weakSubjects.length > 0
              ? `គួរតាមដាន និងបំប៉នមុខវិជ្ជា: ${weakSubjects.slice(0, 3).join(', ')}។`
              : `តាមដានវត្តមាន និងលើកទឹកចិត្តបន្ថែម (អវត្តមាន ${absences} ដង)។`;
        }

        return {
          student: st,
          schoolClass,
          avg,
          scoredCount,
          missingCount,
          weakSubjects,
          absences,
          category,
          recommendationKm,
        };
      })
      .sort((a, b) => {
        const order: Record<DecisionCategory, number> = {
          AT_RISK: 0,
          SUPPORT: 1,
          MISSING: 2,
          ON_TRACK: 3,
          HONOR: 4,
        };
        const diff = order[a.category] - order[b.category];
        if (diff !== 0) return diff;
        return (a.avg ?? 999) - (b.avg ?? 999);
      });
  }, [activeClasses, classFilter, termId, termMeta, db.scores, db.attendance, db.students, db.curriculum, db.subjects, db.config.activeAcademicYear]);

  const counts = useMemo(() => {
    const c: Record<DecisionCategory, number> = {
      HONOR: 0,
      ON_TRACK: 0,
      SUPPORT: 0,
      AT_RISK: 0,
      MISSING: 0,
    };
    for (const row of evaluations) c[row.category] += 1;
    return c;
  }, [evaluations]);

  const visibleRows = useMemo(() => {
    if (categoryFilter === 'ALL') return evaluations;
    return evaluations.filter((e) => e.category === categoryFilter);
  }, [evaluations, categoryFilter]);

  const handleExportCsv = () => {
    downloadCsv(`evaluation_decisions_${classFilter}_${termId}.csv`, [
      [`${SCHOOL_NAME_KM} - របាយការណ៍វាយតម្លៃ និងសម្រេចចិត្ត`],
      [`សម័យ: ${termMeta.labelKm}`, `ថ្នាក់: ${classFilter}`, `ឆ្នាំសិក្សា: ${db.config.activeAcademicYear}`],
      [],
      ['StudentID', 'KhmerName', 'Class', 'Gender', 'Average (/50)', 'WeakSubjects', 'UnexcusedAbsences', 'Decision', 'Recommendation'],
      ...visibleRows.map((r) => [
        r.student.studentId,
        r.student.khmerName,
        r.student.classCode,
        r.student.gender === 'F' ? 'ស្រី' : 'ប្រុស',
        r.avg !== null ? Number(r.avg.toFixed(2)) : '',
        r.weakSubjects.join('; '),
        r.absences,
        CATEGORY_META[r.category].labelKm,
        r.recommendationKm,
      ]),
    ]);
  };

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="rounded-xl border border-[#E7DAC6] bg-white p-4 shadow-sm no-print">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                ថ្នាក់ · Class
              </label>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800"
              >
                <option value="ALL">គ្រប់ថ្នាក់ ({activeClasses.length})</option>
                {activeClasses.map((c) => (
                  <option key={c.classCode} value={c.classCode}>
                    {c.classCode} ({TRACK_LABELS[c.track].km})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                ខែ / ឆមាស · Period
              </label>
              <select
                value={termId}
                onChange={(e) => setTermId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800"
              >
                {EXAM_TERMS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.labelKm} · {t.labelEn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5B1118]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
          </div>
        </div>
      </div>

      {/* Category KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {(
          [
            { key: 'AT_RISK', icon: AlertTriangle, color: 'text-rose-700 bg-rose-50 border-rose-200' },
            { key: 'SUPPORT', icon: TrendingUp, color: 'text-amber-700 bg-amber-50 border-amber-200' },
            { key: 'ON_TRACK', icon: CheckCircle2, color: 'text-sky-700 bg-sky-50 border-sky-200' },
            { key: 'HONOR', icon: Award, color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
            { key: 'MISSING', icon: HelpCircle, color: 'text-slate-700 bg-slate-50 border-slate-200' },
          ] as const
        ).map(({ key, icon: Icon, color }) => {
          const active = categoryFilter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setCategoryFilter(active ? 'ALL' : key)}
              className={`rounded-xl border p-3 text-left transition-all ${color} ${
                active ? 'ring-2 ring-[#721821]' : 'hover:opacity-90'
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon className="h-4 w-4" />
                <span className="text-2xl font-bold tabular-nums">{counts[key]}</span>
              </div>
              <p className="mt-1.5 text-[11px] font-bold leading-snug">
                {CATEGORY_META[key].labelKm}
              </p>
              <p className="text-[10px] opacity-75">{CATEGORY_META[key].labelEn}</p>
            </button>
          );
        })}
      </div>

      {/* Decision Matrix Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden print-sheet">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#FAF4EA] px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-[#59131A]">
              តារាងវាយតម្លៃ និងសម្រេចចិត្ត ({termMeta.labelKm})
            </h2>
            <p className="text-[11px] text-slate-600">
              បង្ហាញ {visibleRows.length} នាក់ / សរុប {evaluations.length} នាក់ · គណនាដោយស្វ័យប្រវត្តិពីពិន្ទុ និងវត្តមានពិតប្រាកដ
            </p>
          </div>
          {categoryFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => setCategoryFilter('ALL')}
              className="text-xs font-semibold text-[#721821] underline no-print"
            >
              បង្ហាញទាំងអស់
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5 text-left">សិស្ស · Student</th>
                <th className="px-3 py-2.5 text-center">ថ្នាក់</th>
                <th className="px-3 py-2.5 text-center">ម.ភាគ (/50)</th>
                <th className="px-3 py-2.5 text-center">អវត្តមាន</th>
                <th className="px-3 py-2.5 text-left">មុខវិជ្ជាខ្សោយ</th>
                <th className="px-3 py-2.5 text-left">ចំណាត់ថ្នាក់វាយតម្លៃ</th>
                <th className="px-3 py-2.5 text-left">អនុសាសន៍ និងការសម្រេចចិត្ត</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    មិនមានសិស្សក្នុងក្រុមនេះទេ។
                  </td>
                </tr>
              ) : (
                visibleRows.map((row) => (
                  <tr
                    key={row.student.studentId}
                    className={`border-l-4 ${CATEGORY_META[row.category].rowBorder} hover:bg-slate-50`}
                  >
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-900">{row.student.khmerName}</p>
                      <p className="font-mono text-[10px] text-slate-500">
                        {row.student.studentId} · {row.student.gender === 'F' ? 'ស្រី' : 'ប្រុស'}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono font-medium text-slate-700">
                      {row.student.classCode}
                    </td>
                    <td className="px-3 py-2.5 text-center font-bold tabular-nums text-[#721821]">
                      {row.avg !== null ? row.avg.toFixed(2) : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-center tabular-nums">
                      <span
                        className={
                          row.absences >= 5 ? 'font-bold text-rose-700' : 'text-slate-600'
                        }
                      >
                        {row.absences}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">
                      {row.weakSubjects.length > 0 ? (
                        <span className="text-[11px]">{row.weakSubjects.join(', ')}</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                          CATEGORY_META[row.category].badgeClass
                        }`}
                      >
                        {CATEGORY_META[row.category].labelKm}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 leading-relaxed max-w-[300px]">
                      {row.recommendationKm}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
