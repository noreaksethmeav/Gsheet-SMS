import { useMemo, useState } from 'react';
import { Award, Printer } from 'lucide-react';
import {
  EXAM_TERMS,
  SCHOOL_LOGO_URL,
  SCHOOL_NAME_EN,
  SCHOOL_NAME_KM,
  TRACK_LABELS,
} from '../constants/moeys';
import type { SchoolClass, SchoolDatabase } from '../types/school';
import { getClassCurriculum } from '../utils/analytics';

const KHMER_RANK_TITLE: Record<number, string> = {
  1: 'លេខ ១ (ជ័យលាភីលេខមួយ)',
  2: 'លេខ ២ (ជ័យលាភីលេខពីរ)',
  3: 'លេខ ៣ (ជ័យលាភីលេខបី)',
  4: 'លេខ ៤ (កិត្តិយស)',
  5: 'លេខ ៥ (កិត្តិយស)',
};

const RANK_RIBBON: Record<number, string> = {
  1: 'from-amber-400 via-yellow-300 to-amber-500 text-[#4A0F14]',
  2: 'from-slate-300 via-slate-100 to-slate-400 text-slate-900',
  3: 'from-orange-300 via-amber-200 to-orange-400 text-[#4A0F14]',
};

function computeMention50(avg: number): string {
  if (avg >= 45) return 'A';
  if (avg >= 40) return 'B';
  if (avg >= 35) return 'C';
  if (avg >= 30) return 'D';
  if (avg >= 25) return 'E';
  return 'F';
}

export function HonorCertificatesView({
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

  const [classCode, setClassCode] = useState<string>(activeClasses[0]?.classCode || '');
  const [termId, setTermId] = useState<string>('nov');
  const [topN, setTopN] = useState<number>(5);
  const [issueDate, setIssueDate] = useState<string>(
    new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })
  );
  const [principalName, setPrincipalName] = useState<string>('');

  const selectedClass = useMemo(
    () => activeClasses.find((c) => c.classCode === classCode) || activeClasses[0] || null,
    [activeClasses, classCode]
  );

  const termMeta = useMemo(
    () => EXAM_TERMS.find((t) => t.id === termId) || EXAM_TERMS[0],
    [termId]
  );

  const topStudents = useMemo(() => {
    if (!selectedClass) return [];
    const curriculum = getClassCurriculum(selectedClass, db.curriculum, db.subjects);
    const students = db.students.filter(
      (s) => s.classCode === selectedClass.classCode && s.status !== 'TRANSFERRED'
    );
    const constituents =
      termMeta.isAggregate && termMeta.constituentTerms ? termMeta.constituentTerms : [termId];

    const buckets = new Map<string, number[]>();
    for (const sc of db.scores) {
      if (sc.academicYear !== db.config.activeAcademicYear) continue;
      if (termId === 'annual' || constituents.includes(sc.termId)) {
        const key = `${sc.studentId}|${sc.subjectCode}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key)!.push(sc.score);
      }
    }

    const avgMap = new Map<string, number>();
    buckets.forEach((vals, key) => {
      avgMap.set(key, vals.reduce((a, b) => a + b, 0) / vals.length);
    });

    const scored = students
      .map((st) => {
        let sum = 0;
        let maxSum = 0;
        let count = 0;
        for (const sub of curriculum) {
          const val = avgMap.get(`${st.studentId}|${sub.subject.code}`);
          if (val !== undefined) {
            sum += val;
            maxSum += sub.maxScore;
            count += 1;
          }
        }
        if (count === 0 || maxSum === 0) return null;
        const avg = (sum / maxSum) * 50;
        return { student: st, total: sum, maxTotal: maxSum, avg, mention: computeMention50(avg), rank: 0 };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.avg - a.avg);

    let rank = 0;
    let lastAvg: number | null = null;
    for (let i = 0; i < scored.length; i += 1) {
      if (lastAvg === null || Math.abs(scored[i].avg - lastAvg) > 0.0001) {
        rank = i + 1;
        lastAvg = scored[i].avg;
      }
      scored[i].rank = rank;
    }

    return scored.filter((item) => item.rank <= topN);
  }, [selectedClass, db.curriculum, db.subjects, db.students, db.scores, db.config.activeAcademicYear, termId, termMeta, topN]);

  if (!selectedClass) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        មិនទាន់មានថ្នាក់រៀនសកម្មទេ។ · No active classes available.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#E7DAC6] bg-white p-4 shadow-sm no-print">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                ថ្នាក់ · Class
              </label>
              <select
                value={selectedClass.classCode}
                onChange={(e) => setClassCode(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800"
              >
                {activeClasses.map((c) => (
                  <option key={c.classCode} value={c.classCode}>
                    {c.classCode} (ថ្នាក់ទី{c.grade} · {TRACK_LABELS[c.track].km})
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
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                ចំនួនប័ណ្ណ · Top Rank
              </label>
              <select
                value={topN}
                onChange={(e) => setTopN(Number(e.target.value))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800"
              >
                <option value={3}>Top 1–3</option>
                <option value={5}>Top 1–5</option>
                <option value={10}>Top 1–10</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                កាលបរិច្ឆេទចេញប័ណ្ណ
              </label>
              <input
                type="text"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                ឈ្មោះនាយកសាលា (ស្រេចចិត្ត)
              </label>
              <input
                type="text"
                value={principalName}
                onChange={(e) => setPrincipalName(e.target.value)}
                placeholder="ឧ. លោកនាយក..."
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={topStudents.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] disabled:opacity-50"
          >
            <Printer className="h-3.5 w-3.5" />
            បោះពុម្ពប័ណ្ណសរសើរ ({topStudents.length})
          </button>
        </div>
      </div>

      {topStudents.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          មិនទាន់មានទិន្នន័យពិន្ទុសម្រាប់ថ្នាក់ <strong>{selectedClass.classCode}</strong> ក្នុងសម័យ{' '}
          <strong>{termMeta.labelKm}</strong> ទេ។
        </div>
      ) : (
        <div className="space-y-6">
          {topStudents.map((item) => (
            <section
              key={item.student.studentId}
              className="mx-auto max-w-[920px] rounded-xl bg-[#FDF9F1] p-3 shadow-md print-break-avoid print:break-after-page print:shadow-none print:max-w-none"
            >
              {/* Ceremonial Double Border */}
              <div className="rounded-lg border-[6px] border-[#59131A] p-2">
                <div className="rounded border-2 border-[#C89B62] bg-gradient-to-b from-[#FFFDF9] via-white to-[#FBF3E4] px-8 py-9 text-center relative overflow-hidden">
                  {/* Ornamental corner marks */}
                  <div className="pointer-events-none absolute top-2 left-2 h-6 w-6 border-t-2 border-l-2 border-[#C89B62]" />
                  <div className="pointer-events-none absolute top-2 right-2 h-6 w-6 border-t-2 border-r-2 border-[#C89B62]" />
                  <div className="pointer-events-none absolute bottom-2 left-2 h-6 w-6 border-b-2 border-l-2 border-[#C89B62]" />
                  <div className="pointer-events-none absolute bottom-2 right-2 h-6 w-6 border-b-2 border-r-2 border-[#C89B62]" />

                  <p className="text-xs font-semibold tracking-wide text-[#59131A]">
                    ព្រះរាជាណាចក្រកម្ពុជា · ជាតិ សាសនា ព្រះមហាក្សត្រ
                  </p>
                  <p className="mt-1 text-[11px] font-medium text-[#8B6232]">
                    ក្រសួងអប់រំ យុវជន និងកីឡា
                  </p>

                  <div className="my-4 flex flex-col items-center gap-2">
                    <img
                      src={SCHOOL_LOGO_URL}
                      alt={SCHOOL_NAME_EN}
                      className="h-16 w-16 rounded-full object-contain border-2 border-[#C89B62] bg-white p-1 shadow-sm"
                    />
                    <h2 className="text-lg font-bold text-[#59131A]">{SCHOOL_NAME_KM}</h2>
                    <p className="text-xs text-slate-500">{SCHOOL_NAME_EN}</p>
                  </div>

                  <div className="inline-flex items-center gap-2 rounded-full border border-[#C89B62] bg-[#59131A] px-6 py-2 text-[#FBE6BE] shadow-sm">
                    <Award className="h-5 w-5 text-[#E0B073]" />
                    <span className="text-xl font-bold tracking-wide">ប័ណ្ណសរសើរ</span>
                  </div>
                  <p className="mt-1 text-xs font-semibold tracking-[0.2em] uppercase text-[#8B6232]">
                    Certificate of Honor
                  </p>

                  <p className="mt-5 text-sm text-slate-700">
                    នាយកវិទ្យាល័យ សូមប្រគល់ប័ណ្ណសរសើរនេះជូនសិស្សឈ្មោះ
                  </p>

                  <p className="mt-2 text-3xl font-bold text-[#4A0F14]">
                    {item.student.khmerName}
                  </p>
                  {item.student.englishName && (
                    <p className="mt-0.5 text-sm font-semibold tracking-wide text-slate-600 uppercase">
                      {item.student.englishName}
                    </p>
                  )}

                  <div className="mt-4 flex justify-center">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r px-5 py-1.5 text-sm font-bold shadow-sm ${
                        RANK_RIBBON[item.rank] || 'from-[#E8D5B7] to-[#D4B483] text-[#4A0F14]'
                      }`}
                    >
                      ចំណាត់ថ្នាក់ {KHMER_RANK_TITLE[item.rank] || `លេខ ${item.rank}`}
                    </span>
                  </div>

                  <p className="mt-4 text-sm text-slate-700 max-w-xl mx-auto leading-relaxed">
                    ដែលបានខិតខំប្រឹងប្រែងរៀនសូត្រយ៉ាងសកម្ម និងទទួលបានជោគជ័យក្នុងការប្រឡង{' '}
                    <strong className="text-[#59131A]">{termMeta.labelKm}</strong> ថ្នាក់ទី{' '}
                    <strong className="font-mono text-[#59131A]">{selectedClass.classCode}</strong>{' '}
                    ដោយទទួលបានមធ្យមភាគ{' '}
                    <strong className="font-mono text-[#721821]">{item.avg.toFixed(2)} / 50</strong>{' '}
                    (និទ្ទេស <strong className="text-[#721821]">{item.mention}</strong>) ឆ្នាំសិក្សា{' '}
                    <strong>{db.config.activeAcademicYear}</strong>។
                  </p>

                  <div className="mt-8 grid grid-cols-2 gap-8 text-xs text-slate-700">
                    <div>
                      <p className="font-semibold text-slate-600">អត្តលេខសិស្ស: {item.student.studentId}</p>
                      <p className="mt-1 text-slate-500">ពិន្ទុសរុប: {Math.round(item.total)} / {item.maxTotal}</p>
                    </div>
                    <div>
                      <p className="font-medium text-slate-600">កាលបរិច្ឆេទ: {issueDate}</p>
                      <p className="mt-1 font-bold text-[#59131A]">នាយកវិទ្យាល័យ</p>
                      <div className="h-12" />
                      <p className="font-semibold text-slate-800">
                        {principalName.trim() || '........................................'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
