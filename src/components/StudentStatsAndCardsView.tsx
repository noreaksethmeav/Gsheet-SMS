import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, Copy, Download, Printer, QrCode, X } from 'lucide-react';
import { TRACK_LABELS } from '../constants/moeys';
import { downloadCsv } from '../utils/exports';
import { buildStudentQrUrl, downloadStudentQrPng } from '../utils/qrPortal';
import type { AttendanceStatus, SchoolDatabase, Student } from '../types/school';
import { StudentIdCard } from './StudentIdCard';
import { StudentQrCode } from './StudentQrCode';

export function StudentStatsView({ db }: { db: SchoolDatabase }) {
  const [gradeFilter, setGradeFilter] = useState<'ALL' | number>('ALL');

  const classStats = useMemo(() => {
    const filteredClasses =
      gradeFilter === 'ALL' ? db.classes : db.classes.filter((c) => c.grade === gradeFilter);

    return filteredClasses.map((cls) => {
      const sts = db.students.filter((s) => s.status === 'ACTIVE' && s.classCode === cls.classCode);
      const male = sts.filter((s) => s.gender === 'M').length;
      const female = sts.filter((s) => s.gender === 'F').length;
      return {
        classCode: cls.classCode,
        grade: cls.grade,
        track: cls.track,
        shift: cls.shift,
        status: cls.status,
        total: sts.length,
        male,
        female,
        capacity: cls.maxStudents,
        fillPct: cls.maxStudents > 0 ? (sts.length / cls.maxStudents) * 100 : 0,
      };
    });
  }, [db.classes, db.students, gradeFilter]);

  const gradeChartData = useMemo(() => {
    return [7, 8, 9, 10, 11, 12].map((g) => {
      const rows = classStats.filter((c) => c.grade === g);
      return {
        grade: `G${g}`,
        Male: rows.reduce((s, r) => s + r.male, 0),
        Female: rows.reduce((s, r) => s + r.female, 0),
      };
    });
  }, [classStats]);

  const totals = useMemo(
    () => ({
      total: classStats.reduce((s, r) => s + r.total, 0),
      male: classStats.reduce((s, r) => s + r.male, 0),
      female: classStats.reduce((s, r) => s + r.female, 0),
    }),
    [classStats]
  );

  const handleExportCsv = () => {
    downloadCsv('student-statistics-by-class.csv', [
      ['Class', 'Grade', 'Track', 'Shift', 'Total', 'Male', 'Female', 'Capacity', 'Occupancy %'],
      ...classStats.map((r) => [
        r.classCode,
        r.grade,
        r.track,
        r.shift,
        r.total,
        r.male,
        r.female,
        r.capacity,
        r.fillPct.toFixed(1),
      ]),
    ]);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">គ្រប់គ្រងសិស្ស · Student Management</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            ស្ថិតិសិស្សតាមថ្នាក់ · Student Statistics by Class
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Enrollment, gender balance, and classroom occupancy across {classStats.length} sections.
          </p>
        </div>
        <div className="flex items-center gap-2 no-print">
          <select
            value={gradeFilter === 'ALL' ? 'ALL' : String(gradeFilter)}
            onChange={(e) => setGradeFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
          >
            <option value="ALL">All Grades (7–12)</option>
            {[7, 8, 9, 10, 11, 12].map((g) => (
              <option key={g} value={String(g)}>
                Grade {g}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Active</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">{totals.total}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Male (ប្រុស)</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">{totals.male}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Female (ស្រី)</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">{totals.female}</p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 no-print">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">
          Gender Breakdown by Grade
        </h2>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={gradeChartData} margin={{ top: 4, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="grade" tick={{ fontSize: 12, fill: '#475569' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Male" fill="#334155" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Female" fill="#059669" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden print-sheet">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3">Class</th>
                <th className="px-4 py-3">Track</th>
                <th className="px-4 py-3">Shift</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Male</th>
                <th className="px-4 py-3 text-right">Female</th>
                <th className="px-4 py-3 text-right">Capacity</th>
                <th className="px-4 py-3 text-right">Occupancy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {classStats.map((r) => (
                <tr key={r.classCode} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">{r.classCode}</td>
                  <td className="px-4 py-2.5 text-slate-600">{TRACK_LABELS[r.track].en}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{r.shift}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {r.total}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">{r.male}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">{r.female}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">{r.capacity}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {r.fillPct.toFixed(0)}%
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

export function StudentIDCardsView({
  db,
  onMarkAttendance,
}: {
  db: SchoolDatabase;
  onMarkAttendance?: (student: Student, status: AttendanceStatus, date: string) => Promise<void>;
}) {
  const [classFilter, setClassFilter] = useState(
    db.classes.find((c) => db.students.some((s) => s.classCode === c.classCode))?.classCode ??
      db.classes[0]?.classCode ??
      ''
  );
  const [search, setSearch] = useState('');
  const [previewStudent, setPreviewStudent] = useState<Student | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [markingStatus, setMarkingStatus] = useState<AttendanceStatus | null>(null);
  const [markNotice, setMarkNotice] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  const students = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.students.filter((s) => {
      if (s.status !== 'ACTIVE') return false;
      if (classFilter !== 'ALL' && s.classCode !== classFilter) return false;
      if (q) {
        return `${s.studentId} ${s.khmerName} ${s.englishName}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [db.students, classFilter, search]);

  const handleCopyPortalLink = async (studentId: string) => {
    const url = buildStudentQrUrl(studentId);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(studentId);
      setTimeout(() => setCopiedId((prev) => (prev === studentId ? null : prev)), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const previewUrl = previewStudent ? buildStudentQrUrl(previewStudent.studentId) : '';
  const previewTodayRecord = previewStudent
    ? db.attendance.find(
        (a) =>
          a.date === today &&
          a.studentId.toUpperCase() === previewStudent.studentId.toUpperCase()
      )
    : undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 no-print">
        <div>
          <p className="text-xs font-medium text-[#721821]">គ្រប់គ្រងសិស្ស · Student Management</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            បណ្ណសម្គាល់ខ្លួនសិស្ស · Student ID Cards
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Print-ready bilingual ID cards with QR codes linking directly to each student&apos;s portal account and attendance verification.
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] whitespace-nowrap shrink-0"
        >
          <Printer className="h-3.5 w-3.5" />
          Print ID Cards ({students.length})
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E8DAC6] bg-white p-4 no-print">
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm font-mono"
        >
          <option value="ALL">All Classes</option>
          {db.classes.map((c) => (
            <option key={c.classCode} value={c.classCode}>
              {c.classCode}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search student name or ID..."
          className="flex-1 min-w-[200px] max-w-sm rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
        />
        <span className="text-xs text-[#7A6258] tabular-nums ml-auto">
          Showing {students.length} QR-enabled ID card{students.length === 1 ? '' : 's'}
        </span>
      </div>

      {students.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center text-sm text-slate-500">
          No active students match this class or search filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {students.map((st) => {
            const cls = db.classes.find((c) => c.classCode === st.classCode);
            const isCopied = copiedId === st.studentId;
            return (
              <StudentIdCard
                key={st.studentId}
                student={st}
                schoolClass={cls}
                academicYear={db.config.activeAcademicYear}
                qrSize={70}
                footerSlot={
                  <div className="flex items-center justify-between gap-2 border-t border-[#E8DAC6] bg-white px-3 py-2 no-print">
                    <button
                      type="button"
                      onClick={() => {
                        setMarkNotice(null);
                        setPreviewStudent(st);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-[#DFCEB8] bg-[#FAF6F0] px-2.5 py-1 text-[11px] font-semibold text-[#721821] hover:bg-[#F3EAD9] transition-colors"
                    >
                      <QrCode className="h-3 w-3" />
                      Verify / QR
                    </button>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyPortalLink(st.studentId)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#E3D5C1] bg-white px-2 py-1 text-[11px] font-medium text-[#5A423A] hover:bg-[#FAF6F0] transition-colors"
                        title="Copy student portal QR link"
                      >
                        {isCopied ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Link
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadStudentQrPng(
                            st.studentId,
                            st.khmerName || st.englishName,
                            buildStudentQrUrl(st.studentId)
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-[#E3D5C1] bg-white px-2 py-1 text-[11px] font-medium text-[#5A423A] hover:bg-[#FAF6F0] transition-colors"
                        title="Download QR code PNG"
                      >
                        <Download className="h-3 w-3" />
                        PNG
                      </button>
                    </div>
                  </div>
                }
              />
            );
          })}
        </div>
      )}

      {/* QR Code Preview & Quick Attendance Verification Modal */}
      {previewStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 no-print"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E8DAC6] bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E8DAC6] bg-[#FAF5EC] px-5 py-3.5">
              <div>
                <h2 className="text-sm font-bold text-[#2B1512]">
                  QR Portal &amp; Attendance Verification
                </h2>
                <p className="text-xs font-mono text-[#721821]">{previewStudent.studentId}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewStudent(null)}
                className="rounded-md p-1 text-[#7A6258] hover:text-[#2B1512]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex flex-col items-center gap-2 rounded-xl border border-[#E8DAC6] bg-[#FAF6F0] p-4">
                <StudentQrCode
                  value={previewUrl}
                  size={180}
                  title={`QR code for ${previewStudent.studentId}`}
                  className="rounded-lg border border-[#E8DAC6] p-2"
                />
                <p className="font-bold text-sm text-[#2B1512]">{previewStudent.khmerName}</p>
                <p className="text-xs text-[#6A5248]">
                  Class <span className="font-mono font-semibold">{previewStudent.classCode}</span> · ID{' '}
                  <span className="font-mono font-semibold">{previewStudent.studentId}</span>
                </p>
                <p className="text-[11px] font-mono text-[#7A6258] break-all text-center max-w-full">
                  {previewUrl}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyPortalLink(previewStudent.studentId)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3 py-2 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF6F0]"
                >
                  {copiedId === previewStudent.studentId ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copied Link
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Portal Link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void downloadStudentQrPng(
                      previewStudent.studentId,
                      previewStudent.khmerName || previewStudent.englishName,
                      previewUrl
                    )
                  }
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#721821] px-3 py-2 text-xs font-semibold text-white hover:bg-[#5B1118]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download PNG
                </button>
              </div>

              {onMarkAttendance && (
                <div className="rounded-lg border border-[#E8DAC6] bg-[#FDF9F3] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#4A2520]">
                      Attendance Today ({today})
                    </span>
                    <span className="font-mono font-bold text-[#721821]">
                      {previewTodayRecord?.status ?? 'NOT RECORDED'}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(['PRESENT', 'LATE', 'EXCUSED', 'ABSENT'] as AttendanceStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={markingStatus !== null}
                        onClick={async () => {
                          setMarkingStatus(st);
                          setMarkNotice(null);
                          try {
                            await onMarkAttendance(previewStudent, st, today);
                            setMarkNotice(`Saved ${st} for ${previewStudent.studentId} (${today}).`);
                          } finally {
                            setMarkingStatus(null);
                          }
                        }}
                        className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                          st === 'PRESENT'
                            ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
                            : st === 'LATE'
                              ? 'border-sky-600 bg-sky-600 text-white hover:bg-sky-700'
                              : st === 'EXCUSED'
                                ? 'border-amber-500 bg-amber-500 text-white hover:bg-amber-600'
                                : 'border-rose-600 bg-rose-600 text-white hover:bg-rose-700'
                        }`}
                      >
                        {st === 'PRESENT'
                          ? 'Present'
                          : st === 'LATE'
                            ? 'Late'
                            : st === 'EXCUSED'
                              ? 'Excused'
                              : 'Absent'}
                      </button>
                    ))}
                  </div>
                  {markNotice && (
                    <p className="text-[11px] font-medium text-emerald-700">{markNotice}</p>
                  )}
                </div>
              )}

              <p className="text-[11px] text-[#7A6258] leading-relaxed">
                Students can scan this QR code to open the portal login pre-filled with their Student ID (<span className="font-mono font-semibold">{previewStudent.studentId}</span>, default password <span className="font-mono font-semibold">123</span>). Staff can scan it to verify identity and record daily attendance.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
