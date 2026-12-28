import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import {
  EXAM_TERMS,
  SCHOOL_LOGO_URL,
  SCHOOL_NAME_EN,
  SCHOOL_NAME_KM,
  TRACK_LABELS,
} from '../constants/moeys';
import type { SchoolClass, SchoolDatabase } from '../types/school';
import { getClassCurriculum } from '../utils/analytics';
import { downloadCsv } from '../utils/exports';

export function ScoreTranscriptView({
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
  const [mode, setMode] = useState<'prefilled' | 'blank'>('prefilled');
  const [subjectScope, setSubjectScope] = useState<string>('ALL');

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

  const visibleSubjects = useMemo(() => {
    if (subjectScope === 'ALL') return classSubjects;
    return classSubjects.filter((s) => s.subject.code === subjectScope);
  }, [classSubjects, subjectScope]);

  const students = useMemo(() => {
    if (!selectedClass) return [];
    return db.students
      .filter((s) => s.classCode === selectedClass.classCode && s.status !== 'TRANSFERRED')
      .sort((a, b) => a.khmerName.localeCompare(b.khmerName, 'km'));
  }, [db.students, selectedClass]);

  const scoreLookup = useMemo(() => {
    const map = new Map<string, number>();
    for (const sc of db.scores) {
      if (sc.academicYear === db.config.activeAcademicYear && sc.termId === termId) {
        map.set(`${sc.studentId}|${sc.subjectCode}`, sc.score);
      }
    }
    return map;
  }, [db.scores, db.config.activeAcademicYear, termId]);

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

  const femaleCount = students.filter((s) => s.gender === 'F').length;

  const handleExportCsv = () => {
    if (!selectedClass) return;
    const header = [
      'No',
      'StudentID',
      'KhmerName',
      'EnglishName',
      'Gender',
      ...visibleSubjects.map((s) => `${s.subject.khmerName} (${s.maxScore})`),
      'Total',
      'Average (/50)',
      'Signature',
    ];
    const rows = students.map((st, idx) => {
      let sum = 0;
      let maxSum = 0;
      let hasAny = false;
      const cells = visibleSubjects.map((s) => {
        if (mode === 'blank') return '';
        const val = scoreLookup.get(`${st.studentId}|${s.subject.code}`);
        if (val === undefined) return '';
        hasAny = true;
        sum += val;
        maxSum += s.maxScore;
        return Number(val.toFixed(1));
      });
      const avg50 = hasAny && maxSum > 0 ? Number(((sum / maxSum) * 50).toFixed(2)) : '';
      return [
        idx + 1,
        st.studentId,
        st.khmerName,
        st.englishName,
        st.gender === 'F' ? 'ស្រី' : 'ប្រុស',
        ...cells,
        mode === 'blank' ? '' : hasAny ? Number(sum.toFixed(1)) : '',
        mode === 'blank' ? '' : avg50,
        '',
      ];
    });
    downloadCsv(
      `score_transcript_${selectedClass.classCode}_${termId}_${mode}.csv`,
      [
        [`${SCHOOL_NAME_KM} (${SCHOOL_NAME_EN}) - បញ្ជីសម្រង់ពិន្ទុ`],
        [`ថ្នាក់: ${selectedClass.classCode}`, `សម័យប្រឡង: ${termMeta.labelKm}`, `ឆ្នាំសិក្សា: ${db.config.activeAcademicYear}`],
        [],
        header,
        ...rows,
      ]
    );
  };

  if (!selectedClass) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        មិនទាន់មានថ្នាក់រៀនសកម្មទេ។ · No active classes available.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Controls bar */}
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
                  setSubjectScope('ALL');
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none"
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
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none"
              >
                {EXAM_TERMS.filter((t) => !t.isAggregate).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.labelKm} · {t.labelEn}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                មុខវិជ្ជា · Subjects
              </label>
              <select
                value={subjectScope}
                onChange={(e) => setSubjectScope(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none"
              >
                <option value="ALL">គ្រប់មុខវិជ្ជា ({classSubjects.length})</option>
                {classSubjects.map((s) => (
                  <option key={s.subject.code} value={s.subject.code}>
                    {s.subject.khmerName} ({s.maxScore})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                ទម្រង់បញ្ជី · Mode
              </label>
              <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setMode('prefilled')}
                  className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                    mode === 'prefilled'
                      ? 'bg-[#721821] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  មានពិន្ទុ
                </button>
                <button
                  type="button"
                  onClick={() => setMode('blank')}
                  className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                    mode === 'blank'
                      ? 'bg-[#721821] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ទម្រង់ទទេ (សរសេរដៃ)
                </button>
              </div>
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
              បោះពុម្ព · Print
            </button>
          </div>
        </div>
      </div>

      {/* Printable Official MoEYS Score Transcript */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm print-sheet overflow-x-auto">
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-slate-300 pb-3">
          <div className="flex items-center gap-3">
            <img
              src={SCHOOL_LOGO_URL}
              alt={SCHOOL_NAME_EN}
              className="h-12 w-12 rounded-full object-contain border border-slate-200 p-0.5"
            />
            <div>
              <p className="text-xs font-semibold text-slate-600">
                ព្រះរាជាណាចក្រកម្ពុជា · ក្រសួងអប់រំ យុវជន និងកីឡា
              </p>
              <h2 className="text-base font-bold text-[#59131A]">{SCHOOL_NAME_KM}</h2>
              <p className="text-[11px] text-slate-500">{SCHOOL_NAME_EN}</p>
            </div>
          </div>
          <div className="text-right text-xs text-slate-700 space-y-0.5">
            <p className="inline-flex items-center gap-1.5 font-bold text-sm text-[#721821]">
              <FileSpreadsheet className="h-4 w-4 no-print" />
              បញ្ជីសម្រង់ពិន្ទុប្រចាំ{termMeta.labelKm}
            </p>
            <p>
              ថ្នាក់: <strong className="font-mono">{selectedClass.classCode}</strong> · សិស្សសរុប:{' '}
              <strong>{students.length}</strong> នាក់ (ស្រី <strong>{femaleCount}</strong>)
            </p>
            <p>
              ឆ្នាំសិក្សា: <strong>{db.config.activeAcademicYear}</strong>
              {homeroomTeacher ? ` · គ្រូបន្ទុកថ្នាក់: ${homeroomTeacher.khmerName}` : ''}
            </p>
          </div>
        </div>

        <table className="w-full min-w-[720px] border-collapse text-[11px]">
          <thead>
            <tr className="bg-[#FAF4EA] text-[#4A0F14]">
              <th className="border border-slate-300 px-2 py-2 text-center w-9">ល.រ</th>
              <th className="border border-slate-300 px-2 py-2 text-left w-24">អត្តលេខ</th>
              <th className="border border-slate-300 px-2 py-2 text-left min-w-[140px]">គោត្តនាម និងនាម</th>
              <th className="border border-slate-300 px-2 py-2 text-center w-12">ភេទ</th>
              {visibleSubjects.map((s) => (
                <th
                  key={s.subject.code}
                  className="border border-slate-300 px-1.5 py-2 text-center leading-tight min-w-[54px]"
                >
                  <div>{s.subject.khmerName}</div>
                  <div className="text-[10px] font-normal text-slate-500">({s.maxScore})</div>
                </th>
              ))}
              {subjectScope === 'ALL' && (
                <>
                  <th className="border border-slate-300 px-2 py-2 text-center w-14">សរុប</th>
                  <th className="border border-slate-300 px-2 py-2 text-center w-14">ម.ភាគ</th>
                </>
              )}
              <th className="border border-slate-300 px-2 py-2 text-center w-20">ផ្សេងៗ</th>
            </tr>
          </thead>
          <tbody>
            {students.length === 0 ? (
              <tr>
                <td
                  colSpan={5 + visibleSubjects.length + (subjectScope === 'ALL' ? 2 : 0)}
                  className="border border-slate-300 px-3 py-8 text-center text-slate-500"
                >
                  មិនមានសិស្សក្នុងថ្នាក់នេះទេ។
                </td>
              </tr>
            ) : (
              students.map((st, idx) => {
                let sum = 0;
                let maxSum = 0;
                let hasAny = false;
                return (
                  <tr key={st.studentId} className="hover:bg-slate-50 print-break-avoid">
                    <td className="border border-slate-300 px-2 py-1.5 text-center tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 font-mono text-[10px] text-slate-700">
                      {st.studentId}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 font-medium text-slate-900">
                      {st.khmerName}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center">
                      {st.gender === 'F' ? 'ស' : 'ប'}
                    </td>
                    {visibleSubjects.map((s) => {
                      const val = scoreLookup.get(`${st.studentId}|${s.subject.code}`);
                      if (mode === 'prefilled' && val !== undefined) {
                        hasAny = true;
                        sum += val;
                        maxSum += s.maxScore;
                      }
                      return (
                        <td
                          key={s.subject.code}
                          className={`border border-slate-300 px-1.5 py-1.5 text-center tabular-nums ${
                            mode === 'prefilled' && val !== undefined && val < s.maxScore * 0.5
                              ? 'text-rose-700 font-semibold'
                              : 'text-slate-800'
                          }`}
                        >
                          {mode === 'blank' ? '' : val !== undefined ? Math.round(val) : ''}
                        </td>
                      );
                    })}
                    {subjectScope === 'ALL' && (
                      <>
                        <td className="border border-slate-300 px-2 py-1.5 text-center font-semibold tabular-nums">
                          {mode === 'blank' || !hasAny ? '' : Math.round(sum)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-center font-semibold tabular-nums text-[#721821]">
                          {mode === 'blank' || !hasAny || maxSum === 0
                            ? ''
                            : ((sum / maxSum) * 50).toFixed(2)}
                        </td>
                      </>
                    )}
                    <td className="border border-slate-300 px-2 py-1.5 text-center" />
                  </tr>
                );
              })
            )}
          </tbody>
        </table>

        {/* Signature Footer */}
        <div className="mt-6 grid grid-cols-3 gap-4 text-center text-xs text-slate-700 print-break-avoid">
          <div>
            <p className="font-semibold">បានពិនិត្យ និងឯកភាព</p>
            <p className="mt-1 font-bold text-[#59131A]">នាយកវិទ្យាល័យ</p>
            <div className="h-12" />
            <p className="text-slate-400">....................................</p>
          </div>
          <div>
            <p className="font-semibold">ប្រធានក្រុមបច្ចេកទេស</p>
            <p className="mt-1 text-slate-500">ហត្ថលេខា និងឈ្មោះ</p>
            <div className="h-12" />
            <p className="text-slate-400">....................................</p>
          </div>
          <div>
            <p className="font-semibold">
              ថ្ងៃ.......... ខែ.......... ឆ្នាំ.......... ព.ស. ២៥......
            </p>
            <p className="mt-1 font-bold text-[#59131A]">
              {subjectScope === 'ALL' ? 'គ្រូបន្ទុកថ្នាក់' : 'គ្រូបង្រៀនមុខវិជ្ជា'}
            </p>
            <div className="h-12" />
            <p className="font-medium text-slate-700">
              {homeroomTeacher && subjectScope === 'ALL'
                ? homeroomTeacher.khmerName
                : '....................................'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
