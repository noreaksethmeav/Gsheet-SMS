import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, QrCode, Save, X } from 'lucide-react';
import { downloadCsv } from '../utils/exports';
import { parseStudentQrInput } from '../utils/qrPortal';
import type {
  AttendanceRecord,
  AttendanceStatus,
  SchoolDatabase,
  Student,
} from '../types/school';
import { ConfirmModal } from './ConfirmModal';

const STATUS_OPTIONS: Array<{ value: AttendanceStatus; label: string; color: string }> = [
  { value: 'PRESENT', label: 'Present', color: 'bg-emerald-600 text-white border-emerald-600' },
  { value: 'ABSENT', label: 'Absent', color: 'bg-rose-600 text-white border-rose-600' },
  { value: 'EXCUSED', label: 'Excused', color: 'bg-amber-500 text-white border-amber-500' },
  { value: 'LATE', label: 'Late', color: 'bg-sky-600 text-white border-sky-600' },
];

export function AttendanceView({
  db,
  userEmail,
  onSaveAttendance,
}: {
  db: SchoolDatabase;
  userEmail: string;
  onSaveAttendance: (next: AttendanceRecord[], msg: string) => Promise<void>;
}) {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [classCode, setClassCode] = useState(
    db.classes.find((c) => db.students.some((s) => s.classCode === c.classCode))?.classCode ??
      db.classes[0]?.classCode ??
      ''
  );
  const [draftStatus, setDraftStatus] = useState<Record<string, AttendanceStatus>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [qrInput, setQrInput] = useState('');
  const [scannedStudent, setScannedStudent] = useState<Student | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrSaving, setQrSaving] = useState(false);

  const classStudents = useMemo(
    () =>
      db.students
        .filter((s) => s.status === 'ACTIVE' && s.classCode === classCode)
        .sort((a, b) => a.khmerName.localeCompare(b.khmerName)),
    [db.students, classCode]
  );

  useEffect(() => {
    const nextSt: Record<string, AttendanceStatus> = {};
    const nextNt: Record<string, string> = {};
    for (const st of classStudents) {
      const existing = db.attendance.find(
        (a) => a.date === date && a.classCode === classCode && a.studentId === st.studentId
      );
      nextSt[st.studentId] = existing?.status ?? 'PRESENT';
      nextNt[st.studentId] = existing?.note ?? '';
    }
    setDraftStatus(nextSt);
    setDraftNotes(nextNt);
  }, [classStudents, db.attendance, date, classCode]);

  const counts = useMemo(() => {
    const c = { PRESENT: 0, ABSENT: 0, EXCUSED: 0, LATE: 0 };
    for (const st of classStudents) {
      const v = draftStatus[st.studentId] ?? 'PRESENT';
      c[v]++;
    }
    return c;
  }, [classStudents, draftStatus]);

  const handleConfirmSave = async () => {
    setSaving(true);
    try {
      const keep = db.attendance.filter((a) => !(a.date === date && a.classCode === classCode));
      const newRows: AttendanceRecord[] = classStudents.map((st) => ({
        date,
        classCode,
        studentId: st.studentId,
        status: draftStatus[st.studentId] ?? 'PRESENT',
        note: draftNotes[st.studentId] ?? '',
        updatedBy: userEmail,
      }));
      await onSaveAttendance(
        [...keep, ...newRows],
        `Saved attendance for ${classCode} on ${date} (${newRows.length} students)`
      );
      setConfirmOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(`attendance-${classCode}-${date}.csv`, [
      ['Date', 'Class', 'Student ID', 'Khmer Name', 'Status', 'Note'],
      ...classStudents.map((st) => [
        date,
        classCode,
        st.studentId,
        st.khmerName,
        draftStatus[st.studentId] ?? 'PRESENT',
        draftNotes[st.studentId] ?? '',
      ]),
    ]);
  };

  const handleQrVerify = (e: React.FormEvent) => {
    e.preventDefault();
    setQrError(null);
    const parsed = parseStudentQrInput(qrInput);
    if (!parsed) {
      setScannedStudent(null);
      setQrError('Invalid QR link or Student ID. Scan an ID card QR or enter e.g. CTCTK0001.');
      return;
    }
    const found = db.students.find(
      (s) => s.studentId.toUpperCase() === parsed.studentId.toUpperCase()
    );
    if (!found) {
      setScannedStudent(null);
      setQrError(`Student ID "${parsed.studentId}" not found in Google Sheets Students tab.`);
      return;
    }
    setScannedStudent(found);
    setClassCode(found.classCode);
    setQrInput('');
  };

  const handleQuickMarkScanned = async (status: AttendanceStatus) => {
    if (!scannedStudent) return;
    setQrSaving(true);
    try {
      const keep = db.attendance.filter(
        (a) =>
          !(
            a.date === date &&
            a.studentId.toUpperCase() === scannedStudent.studentId.toUpperCase()
          )
      );
      const record: AttendanceRecord = {
        date,
        classCode: scannedStudent.classCode,
        studentId: scannedStudent.studentId,
        status,
        note: 'QR Verified',
        updatedBy: userEmail,
      };
      await onSaveAttendance(
        [...keep, record],
        `QR Verified ${scannedStudent.khmerName} (${scannedStudent.studentId}) as ${status} on ${date}`
      );
      setDraftStatus((prev) => ({ ...prev, [scannedStudent.studentId]: status }));
    } finally {
      setQrSaving(false);
    }
  };

  const scannedTodayRecord = scannedStudent
    ? db.attendance.find(
        (a) =>
          a.date === date &&
          a.studentId.toUpperCase() === scannedStudent.studentId.toUpperCase()
      )
    : undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">វត្តមានប្រចាំថ្ងៃ</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Daily Attendance
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Record daily student attendance directly into the Google Sheets <span className="font-mono text-xs">Attendance</span> tab.
          </p>
        </div>

        <div className="flex items-center gap-2">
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
            disabled={classStudents.length === 0}
            onClick={() => setConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            Save Attendance
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Date</span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Class</span>
          <select
            value={classCode}
            onChange={(e) => setClassCode(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
          >
            {db.classes.map((c) => (
              <option key={c.classCode} value={c.classCode}>
                {c.classCode}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end gap-2 text-xs font-mono tabular-nums text-slate-700 pb-2">
          <span className="text-emerald-700">P: {counts.PRESENT}</span>
          <span>·</span>
          <span className="text-rose-700">A: {counts.ABSENT}</span>
          <span>·</span>
          <span className="text-amber-700">E: {counts.EXCUSED}</span>
          <span>·</span>
          <span className="text-sky-700">L: {counts.LATE}</span>
        </div>
      </div>

      {/* QR Code / Student ID Attendance Verification Bar */}
      <div className="rounded-xl border border-[#E8DAC6] bg-[#FAF6F0] p-4 space-y-3">
        <form onSubmit={handleQrVerify} className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-[#59131A] shrink-0">
            <QrCode className="h-4 w-4 text-[#721821]" />
            <span>QR Verify / Quick Check-In</span>
          </div>
          <input
            type="text"
            value={qrInput}
            onChange={(e) => setQrInput(e.target.value)}
            placeholder="Scan ID card QR URL or type Student ID (e.g. CTCTK0001)..."
            className="flex-1 min-w-[220px] rounded-lg border border-[#E3D5C1] bg-white px-3 py-1.5 text-xs sm:text-sm font-mono focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
          />
          <button
            type="submit"
            className="rounded-lg bg-[#721821] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118]"
          >
            Verify ID
          </button>
        </form>

        {qrError && (
          <p className="text-xs font-medium text-rose-700">{qrError}</p>
        )}

        {scannedStudent && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#DFCEB8] bg-white px-4 py-3">
            <div className="flex items-center gap-3 min-w-0">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#2B1512] truncate">
                  {scannedStudent.khmerName}
                  {scannedStudent.englishName ? (
                    <span className="ml-1.5 text-xs font-normal text-[#7A6258]">
                      {scannedStudent.englishName}
                    </span>
                  ) : null}
                </p>
                <p className="text-xs text-[#6A5248] font-mono">
                  {scannedStudent.studentId} · Class {scannedStudent.classCode} · Status:{' '}
                  <span className="font-semibold text-emerald-700">{scannedStudent.status}</span> ·{' '}
                  Today ({date}):{' '}
                  <span className="font-semibold text-[#721821]">
                    {scannedTodayRecord?.status ?? 'NOT RECORDED'}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={qrSaving}
                  onClick={() => void handleQuickMarkScanned(opt.value)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${opt.color}`}
                >
                  Mark {opt.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setScannedStudent(null)}
                className="rounded-md p-1 text-[#7A6258] hover:text-[#2B1512]"
                aria-label="Close scanned student"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {classStudents.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            No active students in {classCode}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Student Name</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {classStudents.map((st) => {
                  const active = draftStatus[st.studentId] ?? 'PRESENT';
                  return (
                    <tr key={st.studentId} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{st.studentId}</td>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-slate-900">{st.khmerName}</p>
                        <p className="text-xs text-slate-400">{st.englishName}</p>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="inline-flex flex-wrap gap-1">
                          {STATUS_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() =>
                                setDraftStatus((prev) => ({ ...prev, [st.studentId]: opt.value }))
                              }
                              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                                active === opt.value
                                  ? opt.color
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          type="text"
                          value={draftNotes[st.studentId] ?? ''}
                          onChange={(e) =>
                            setDraftNotes((prev) => ({ ...prev, [st.studentId]: e.target.value }))
                          }
                          placeholder="Optional note..."
                          className="w-full min-w-[140px] rounded-md border border-slate-200 px-2.5 py-1 text-xs"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={confirmOpen}
        title="Save Daily Attendance to Google Sheets?"
        description={`Writes attendance status for ${classStudents.length} student(s) in ${classCode} on ${date} to the Attendance tab.`}
        details={[
          `Present: ${counts.PRESENT} · Absent: ${counts.ABSENT} · Excused: ${counts.EXCUSED} · Late: ${counts.LATE}`,
        ]}
        confirmLabel="Save Attendance"
        busy={saving}
        onConfirm={handleConfirmSave}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
