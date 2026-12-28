import { useMemo, useState } from 'react';
import { BookMarked, Printer } from 'lucide-react';
import {
  EXAM_TERMS,
  SCHOOL_LOGO_URL,
  SCHOOL_NAME_EN,
  SCHOOL_NAME_KM,
  TRACK_LABELS,
} from '../constants/moeys';
import type { SchoolClass, SchoolDatabase } from '../types/school';
import { getClassCurriculum } from '../utils/analytics';

const MENTION_BADGE: Record<string, string> = {
  A: 'bg-emerald-100 text-emerald-800',
  B: 'bg-teal-100 text-teal-800',
  C: 'bg-sky-100 text-sky-800',
  D: 'bg-amber-100 text-amber-800',
  E: 'bg-orange-100 text-orange-800',
  F: 'bg-rose-100 text-rose-800',
};

function computeMention50(avg: number | null): string {
  if (avg === null) return '—';
  if (avg >= 45) return 'A';
  if (avg >= 40) return 'B';
  if (avg >= 35) return 'C';
  if (avg >= 30) return 'D';
  if (avg >= 25) return 'E';
  return 'F';
}

export function TrackingBookView({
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
  const [selectedStudentId, setSelectedStudentId] = useState<string>('ALL');

  const selectedClass = useMemo(
    () => activeClasses.find((c) => c.classCode === classCode) || activeClasses[0] || null,
    [activeClasses, classCode]
  );

  const termMeta = useMemo(
    () => EXAM_TERMS.find((t) => t.id === termId) || EXAM_TERMS[0],
    [termId]
  );

  const classSubjects = useMemo(() => {
    if (!selectedClass) return [];
    return getClassCurriculum(selectedClass, db.curriculum, db.subjects);
  }, [selectedClass, db.curriculum, db.subjects]);

  const students = useMemo(() => {
    if (!selectedClass) return [];
    return db.students
      .filter((s) => s.classCode === selectedClass.classCode && s.status !== 'TRANSFERRED')
      .sort((a, b) => a.khmerName.localeCompare(b.khmerName, 'km'));
  }, [db.students, selectedClass]);

  const homeroomTeacher = useMemo(() => {
    if (!selectedClass) return null;
    return (
      db.teachers.find(
        (t) =>
          t.teacherId === selectedClass.homeroomTeacherId ||
          t.homeroomClass === selectedClass.classCode
      ) || null
    );
  }, [db.teachers, selectedClass]);

  // Compute scores and rank map for the selected class + term
  const { scoreMap, studentStats, rankMap } = useMemo(() => {
    const sMap = new Map<string, number>();
    const activeYear = db.config.activeAcademicYear;
    const constituentTerms =
      termMeta.isAggregate && termMeta.constituentTerms
        ? termMeta.constituentTerms
        : [termId];

    const buckets = new Map<string, number[]>();
    for (const sc of db.scores) {
      if (sc.academicYear !== activeYear) continue;
      if (termId === 'annual') {
        const key = `${sc.studentId}|${sc.subjectCode}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key)!.push(sc.score);
      } else if (constituentTerms.includes(sc.termId)) {
        const key = `${sc.studentId}|${sc.subjectCode}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key)!.push(sc.score);
      }
    }
    buckets.forEach((vals, key) => {
      sMap.set(key, vals.reduce((a, b) => a + b, 0) / vals.length);
    });

    const stats = new Map<
      string,
      { total: number | null; maxTotal: number; avg: number | null; mention: string }
    >();
    const ranked: Array<{ studentId: string; avg: number }> = [];

    for (const st of students) {
      let sum = 0;
      let maxSum = 0;
      let hasAny = false;
      for (const sub of classSubjects) {
        const val = sMap.get(`${st.studentId}|${sub.subject.code}`);
        if (val !== undefined) {
          hasAny = true;
          sum += val;
          maxSum += sub.maxScore;
        }
      }
      const avg = hasAny && maxSum > 0 ? (sum / maxSum) * 50 : null;
      stats.set(st.studentId, {
        total: hasAny ? sum : null,
        maxTotal: maxSum,
        avg,
        mention: computeMention50(avg),
      });
      if (avg !== null) ranked.push({ studentId: st.studentId, avg });
    }

    ranked.sort((a, b) => b.avg - a.avg);
    const rMap = new Map<string, number>();
    let curRank = 0;
    let lastAvg: number | null = null;
    ranked.forEach((item, idx) => {
      if (lastAvg === null || Math.abs(item.avg - lastAvg) > 0.0001) {
        curRank = idx + 1;
        lastAvg = item.avg;
      }
      rMap.set(item.studentId, curRank);
    });

    return { scoreMap: sMap, studentStats: stats, rankMap: rMap };
  }, [db.scores, db.config.activeAcademicYear, termId, termMeta, students, classSubjects]);

  // Attendance tally per student
  const attendanceByStudent = useMemo(() => {
    const map = new Map<string, { present: number; absent: number; excused: number; late: number }>();
    for (const rec of db.attendance) {
      if (!selectedClass || rec.classCode !== selectedClass.classCode) continue;
      if (!map.has(rec.studentId)) {
        map.set(rec.studentId, { present: 0, absent: 0, excused: 0, late: 0 });
      }
      const entry = map.get(rec.studentId)!;
      if (rec.status === 'PRESENT') entry.present += 1;
      else if (rec.status === 'ABSENT') entry.absent += 1;
      else if (rec.status === 'EXCUSED') entry.excused += 1;
      else if (rec.status === 'LATE') entry.late += 1;
    }
    return map;
  }, [db.attendance, selectedClass]);

  const targetStudents = useMemo(() => {
    if (selectedStudentId === 'ALL') return students;
    return students.filter((s) => s.studentId === selectedStudentId);
  }, [students, selectedStudentId]);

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
                onChange={(e) => {
                  setClassCode(e.target.value);
                  setSelectedStudentId('ALL');
                }}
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
                សិស្ស · Student
              </label>
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 min-w-[200px]"
              >
                <option value="ALL">សិស្សទាំងអស់ក្នុងថ្នាក់ ({students.length})</option>
                {students.map((st) => (
                  <option key={st.studentId} value={st.studentId}>
                    {st.studentId} · {st.khmerName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118]"
          >
            <Printer className="h-3.5 w-3.5" />
            បោះពុម្ពសៀវភៅតាមដាន · Print ({targetStudents.length})
          </button>
        </div>
      </div>

      {/* Booklet cards (1 per student on print) */}
      <div className="grid grid-cols-1 gap-5">
        {targetStudents.map((st) => {
          const stat = studentStats.get(st.studentId);
          const rank = rankMap.get(st.studentId);
          const att = attendanceByStudent.get(st.studentId) || {
            present: 0,
            absent: 0,
            excused: 0,
            late: 0,
          };
          const avg = stat?.avg ?? null;
          const remark =
            avg === null
              ? 'មិនទាន់មានពិន្ទុគ្រប់គ្រាន់។'
              : avg >= 40
                ? 'សិស្សខិតខំរៀនសូត្របានល្អប្រសើរ សូមបន្តការខិតខំនេះ។'
                : avg >= 30
                  ? 'ការសិក្សាស្ថិតក្នុងកម្រិតល្អ គួរបង្កើនការអនុវត្តលំហាត់បន្ថែម។'
                  : avg >= 25
                    ? 'លទ្ធផលជាប់មធ្យម សូមអាណាព្យាបាលជួយតាមដានការរៀននៅផ្ទះ។'
                    : 'លទ្ធផលទាបជាងមធ្យមភាគ ត្រូវការការបង្រៀនបំប៉ន និងតាមដានជាបន្ទាន់។';

          return (
            <article
              key={st.studentId}
              className="rounded-xl border-2 border-[#C89B62] bg-white p-5 shadow-sm print-break-avoid print:break-after-page print:mb-0"
            >
              {/* Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#59131A]/20 pb-3 mb-4">
                <div className="flex items-center gap-3">
                  <img
                    src={SCHOOL_LOGO_URL}
                    alt={SCHOOL_NAME_EN}
                    className="h-12 w-12 rounded-full object-contain border border-[#E7DAC6] p-0.5"
                  />
                  <div>
                    <p className="text-[11px] font-semibold text-[#721821] flex items-center gap-1">
                      <BookMarked className="h-3.5 w-3.5 no-print" />
                      សៀវភៅតាមដានការសិក្សារបស់សិស្ស
                    </p>
                    <h3 className="text-base font-bold text-[#4A0F14]">{SCHOOL_NAME_KM}</h3>
                    <p className="text-[11px] text-slate-500">
                      {SCHOOL_NAME_EN} · ឆ្នាំសិក្សា {db.config.activeAcademicYear}
                    </p>
                  </div>
                </div>
                <div className="rounded-lg bg-[#FAF4EA] border border-[#E7DAC6] px-3 py-2 text-right text-xs">
                  <p className="font-bold text-[#721821]">{termMeta.labelKm}</p>
                  <p className="text-slate-600">{termMeta.labelEn}</p>
                </div>
              </div>

              {/* Student Profile Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 text-xs bg-slate-50 rounded-lg p-3 border border-slate-200">
                <div>
                  <span className="text-slate-500 block">គោត្តនាម និងនាម</span>
                  <strong className="text-slate-900">{st.khmerName}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">អត្តលេខ / ភេទ</span>
                  <strong className="font-mono text-slate-800">
                    {st.studentId} · {st.gender === 'F' ? 'ស្រី' : 'ប្រុស'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">ថ្នាក់ / គ្រូបន្ទុក</span>
                  <strong className="text-slate-900">
                    {selectedClass.classCode}
                    {homeroomTeacher ? ` · ${homeroomTeacher.khmerName}` : ''}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">អាណាព្យាបាល</span>
                  <strong className="text-slate-800">
                    {st.guardianName || '—'} {st.guardianPhone ? `(${st.guardianPhone})` : ''}
                  </strong>
                </div>
              </div>

              {/* Subject Scores Table */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
                <div className="lg:col-span-2 overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#FAF4EA] text-[#4A0F14]">
                        <th className="border border-slate-300 px-2.5 py-1.5 text-left">មុខវិជ្ជា · Subject</th>
                        <th className="border border-slate-300 px-2.5 py-1.5 text-center w-20">ពិន្ទុ</th>
                        <th className="border border-slate-300 px-2.5 py-1.5 text-center w-20">អតិបរមា</th>
                        <th className="border border-slate-300 px-2.5 py-1.5 text-center w-20">និទ្ទេស</th>
                      </tr>
                    </thead>
                    <tbody>
                      {classSubjects.map((sub) => {
                        const val = scoreMap.get(`${st.studentId}|${sub.subject.code}`);
                        const norm50 = val !== undefined ? (val / sub.maxScore) * 50 : null;
                        const m = computeMention50(norm50);
                        return (
                          <tr key={sub.subject.code}>
                            <td className="border border-slate-300 px-2.5 py-1.5 font-medium text-slate-800">
                              {sub.subject.khmerName}{' '}
                              <span className="text-[10px] text-slate-400">({sub.subject.englishName})</span>
                            </td>
                            <td
                              className={`border border-slate-300 px-2.5 py-1.5 text-center font-semibold tabular-nums ${
                                val !== undefined && val < sub.maxScore * 0.5 ? 'text-rose-700' : 'text-slate-900'
                              }`}
                            >
                              {val !== undefined ? Math.round(val) : '—'}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1.5 text-center text-slate-500 tabular-nums">
                              {sub.maxScore}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1.5 text-center">
                              {m !== '—' ? (
                                <span
                                  className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                    MENTION_BADGE[m] || 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {m}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Result & Attendance Summary Box */}
                <div className="space-y-3 text-xs">
                  <div className="rounded-lg border border-[#E7DAC6] bg-[#FAF4EA] p-3 space-y-2">
                    <p className="font-bold text-[#59131A]">លទ្ធផលសិក្សាសរុប</p>
                    <div className="flex justify-between">
                      <span className="text-slate-600">ពិន្ទុសរុប</span>
                      <strong className="tabular-nums">
                        {stat?.total !== null && stat?.total !== undefined
                          ? `${Math.round(stat.total)} / ${stat.maxTotal}`
                          : '—'}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">មធ្យមភាគ (/50)</span>
                      <strong className="text-[#721821] tabular-nums">
                        {avg !== null ? avg.toFixed(2) : '—'}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">ចំណាត់ថ្នាក់</span>
                      <strong className="tabular-nums">
                        {rank ? `លេខ ${rank} / ${students.length}` : '—'}
                      </strong>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-600">និទ្ទេស</span>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                          MENTION_BADGE[stat?.mention || ''] || 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {stat?.mention || '—'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
                    <p className="font-bold text-slate-800">សង្ខេបវត្តមាន</p>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      <div className="rounded bg-emerald-50 px-2 py-1 text-emerald-800">
                        វត្តមាន: <strong>{att.present}</strong>
                      </div>
                      <div className="rounded bg-amber-50 px-2 py-1 text-amber-800">
                        សុំច្បាប់: <strong>{att.excused}</strong>
                      </div>
                      <div className="rounded bg-rose-50 px-2 py-1 text-rose-800">
                        អវត្តមាន: <strong>{att.absent}</strong>
                      </div>
                      <div className="rounded bg-sky-50 px-2 py-1 text-sky-800">
                        យឺត: <strong>{att.late}</strong>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Teacher & Parent Feedback */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-dashed border-slate-300 p-3">
                  <p className="font-bold text-[#59131A] mb-1">មតិយោបល់គ្រូបន្ទុកថ្នាក់</p>
                  <p className="text-slate-700 leading-relaxed min-h-[38px]">{remark}</p>
                  <p className="mt-4 text-right text-slate-500">
                    ហត្ថលេខាគ្រូ: {homeroomTeacher ? homeroomTeacher.khmerName : '......................'}
                  </p>
                </div>
                <div className="rounded-lg border border-dashed border-slate-300 p-3">
                  <p className="font-bold text-[#59131A] mb-1">មតិ និងការទទួលស្គាល់របស់អាណាព្យាបាល</p>
                  <div className="h-[38px] border-b border-dotted border-slate-300" />
                  <p className="mt-4 text-right text-slate-500">
                    ហត្ថលេខាអាណាព្យាបាល: ............................
                  </p>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
