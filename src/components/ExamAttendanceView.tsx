import { useMemo, useState } from 'react';
import { ClipboardList, Download, Printer } from 'lucide-react';
import {
  EXAM_TERMS,
  SCHOOL_LOGO_URL,
  SCHOOL_NAME_EN,
  SCHOOL_NAME_KM,
} from '../constants/moeys';
import type { SchoolClass, SchoolDatabase } from '../types/school';
import { downloadCsv } from '../utils/exports';

export function ExamAttendanceView({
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
  const [termId, setTermId] = useState<string>('s1_exam');
  const [examRoom, setExamRoom] = useState<string>('');
  const [examDate, setExamDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [subjectName, setSubjectName] = useState<string>('');
  const [seatPrefix, setSeatPrefix] = useState<string>('A');

  const selectedClass = useMemo(
    () => activeClasses.find((c) => c.classCode === classCode) || activeClasses[0] || null,
    [activeClasses, classCode]
  );

  const termMeta = useMemo(
    () => EXAM_TERMS.find((t) => t.id === termId) || EXAM_TERMS[0],
    [termId]
  );

  const students = useMemo(() => {
    if (!selectedClass) return [];
    return db.students
      .filter((s) => s.classCode === selectedClass.classCode && s.status !== 'TRANSFERRED')
      .sort((a, b) => a.khmerName.localeCompare(b.khmerName, 'km'));
  }, [db.students, selectedClass]);

  const femaleCount = students.filter((s) => s.gender === 'F').length;
  const resolvedRoom = examRoom.trim() || selectedClass?.roomName || selectedClass?.classCode || '';

  const handleExportCsv = () => {
    if (!selectedClass) return;
    downloadCsv(`exam_attendance_${selectedClass.classCode}_${termId}.csv`, [
      [`${SCHOOL_NAME_KM} - បញ្ជីវត្តមានប្រឡង`],
      [
        `ថ្នាក់: ${selectedClass.classCode}`,
        `បន្ទប់ប្រឡង: ${resolvedRoom}`,
        `កាលបរិច្ឆេទ: ${examDate}`,
        `មុខវិជ្ជា: ${subjectName || 'ទាំងអស់'}`,
      ],
      [],
      ['No', 'SeatNo', 'StudentID', 'KhmerName', 'EnglishName', 'Gender', 'DOB', 'Signature', 'Status / Note'],
      ...students.map((st, idx) => [
        idx + 1,
        `${seatPrefix}${String(idx + 1).padStart(2, '0')}`,
        st.studentId,
        st.khmerName,
        st.englishName,
        st.gender === 'F' ? 'ស្រី' : 'ប្រុស',
        st.dob || '',
        '',
        '',
      ]),
    ]);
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
      <div className="rounded-xl border border-[#E7DAC6] bg-white p-4 shadow-sm no-print">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 flex-1">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                ថ្នាក់ · Class
              </label>
              <select
                value={selectedClass.classCode}
                onChange={(e) => setClassCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-800"
              >
                {activeClasses.map((c) => (
                  <option key={c.classCode} value={c.classCode}>
                    {c.classCode}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                សម័យប្រឡង · Term
              </label>
              <select
                value={termId}
                onChange={(e) => setTermId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-800"
              >
                {EXAM_TERMS.filter((t) => !t.isAggregate).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.labelKm}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                បន្ទប់ប្រឡង · Room
              </label>
              <input
                type="text"
                value={examRoom}
                onChange={(e) => setExamRoom(e.target.value)}
                placeholder={selectedClass.roomName || 'បន្ទប់ 01'}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                កាលបរិច្ឆេទ · Date
              </label>
              <input
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                មុខវិជ្ជា · Subject
              </label>
              <select
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800"
              >
                <option value="">ទូទៅ (គ្រប់មុខវិជ្ជា)</option>
                {db.subjects
                  .filter((s) => s.isActive)
                  .map((s) => (
                    <option key={s.code} value={s.khmerName}>
                      {s.khmerName}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                លេខតុ · Seat Prefix
              </label>
              <input
                type="text"
                maxLength={4}
                value={seatPrefix}
                onChange={(e) => setSeatPrefix(e.target.value.toUpperCase())}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono text-slate-800"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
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

      {/* Printable Sheet */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm print-sheet">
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
            <p className="inline-flex items-center gap-1.5 text-sm font-bold text-[#721821]">
              <ClipboardList className="h-4 w-4 no-print" />
              បញ្ជីវត្តមានបេក្ខជនប្រឡង
            </p>
            <p>
              សម័យប្រឡង: <strong>{termMeta.labelKm}</strong> · ថ្នាក់:{' '}
              <strong className="font-mono">{selectedClass.classCode}</strong> · បន្ទប់:{' '}
              <strong>{resolvedRoom}</strong>
            </p>
            <p>
              កាលបរិច្ឆេទ: <strong>{examDate}</strong> · មុខវិជ្ជា:{' '}
              <strong>{subjectName || '........................'}</strong>
            </p>
          </div>
        </div>

        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-[#FAF4EA] text-[#4A0F14]">
              <th className="border border-slate-300 px-2 py-2 text-center w-10">ល.រ</th>
              <th className="border border-slate-300 px-2 py-2 text-center w-16">លេខតុ</th>
              <th className="border border-slate-300 px-2 py-2 text-left w-24">អត្តលេខ</th>
              <th className="border border-slate-300 px-2 py-2 text-left">គោត្តនាម និងនាម</th>
              <th className="border border-slate-300 px-2 py-2 text-left">ឈ្មោះឡាតាំង</th>
              <th className="border border-slate-300 px-2 py-2 text-center w-12">ភេទ</th>
              <th className="border border-slate-300 px-2 py-2 text-center w-24">ថ្ងៃកំណើត</th>
              <th className="border border-slate-300 px-2 py-2 text-center w-28">ហត្ថលេខា / ស្នាមមេដៃ</th>
              <th className="border border-slate-300 px-2 py-2 text-center w-24">វត្តមាន / កំណត់</th>
            </tr>
          </thead>
          <tbody>
            {students.map((st, idx) => (
              <tr key={st.studentId} className="print-break-avoid">
                <td className="border border-slate-300 px-2 py-2 text-center tabular-nums">
                  {idx + 1}
                </td>
                <td className="border border-slate-300 px-2 py-2 text-center font-mono font-semibold text-[#721821]">
                  {seatPrefix}
                  {String(idx + 1).padStart(2, '0')}
                </td>
                <td className="border border-slate-300 px-2 py-2 font-mono text-[11px] text-slate-700">
                  {st.studentId}
                </td>
                <td className="border border-slate-300 px-2 py-2 font-medium text-slate-900">
                  {st.khmerName}
                </td>
                <td className="border border-slate-300 px-2 py-2 text-slate-600">
                  {st.englishName}
                </td>
                <td className="border border-slate-300 px-2 py-2 text-center">
                  {st.gender === 'F' ? 'ស' : 'ប'}
                </td>
                <td className="border border-slate-300 px-2 py-2 text-center text-[11px] text-slate-600 tabular-nums">
                  {st.dob || '—'}
                </td>
                <td className="border border-slate-300 px-2 py-2 h-9" />
                <td className="border border-slate-300 px-2 py-2 text-center text-[10px] text-slate-400">
                  ☐ មាន ☐ អវត្ត.
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Room Summary & Invigilator Signatures */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-slate-700 print-break-avoid">
          <div className="rounded-lg border border-slate-300 p-3 space-y-1">
            <p className="font-bold text-[#59131A]">សរុបស្ថិតិបេក្ខជនក្នុងបន្ទប់ប្រឡង</p>
            <p>
              • បេក្ខជនក្នុងបញ្ជីសរុប: <strong>{students.length}</strong> នាក់ (ស្រី{' '}
              <strong>{femaleCount}</strong> នាក់)
            </p>
            <p>• វត្តមាន: ............ នាក់ (ស្រី ............ នាក់)</p>
            <p>• អវត្តមាន: ............ នាក់ (ស្រី ............ នាក់)</p>
          </div>
          <div className="grid grid-cols-2 gap-3 text-center pt-2">
            <div>
              <p className="font-bold text-[#59131A]">អនុរក្សទី ១</p>
              <div className="h-12" />
              <p className="text-slate-400">..............................</p>
            </div>
            <div>
              <p className="font-bold text-[#59131A]">អនុរក្សទី ២</p>
              <div className="h-12" />
              <p className="text-slate-400">..............................</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
