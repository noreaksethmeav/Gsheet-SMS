import { useMemo, useState } from 'react';
import {
  Award,
  Calendar,
  Check,
  ClipboardCheck,
  Copy,
  Download,
  IdCard,
  KeyRound,
  LogOut,
  Printer,
  ShieldAlert,
  User,
} from 'lucide-react';
import {
  DAYS_OF_WEEK,
  EXAM_TERMS,
  MENTION_META,
  PERIOD_META,
  SCHOOL_LOGO_URL,
  SCHOOL_NAME_EN,
  SCHOOL_NAME_KM,
  TRACK_LABELS,
} from '../constants/moeys';
import { DEFAULT_EXAM_FILTERS, computeCohortAnalytics } from '../utils/analytics';
import { hashPassword } from '../utils/passwordHash';
import { buildStudentQrUrl, downloadStudentQrPng } from '../utils/qrPortal';
import { updateCachedStudentPassword, type StudentLocalSession } from '../utils/teacherAuth';
import type { SchoolDatabase, Student } from '../types/school';
import { StudentIdCard } from './StudentIdCard';

export function StudentPortalView({
  session,
  db,
  onPasswordChanged,
  onChangeStudentPassword,
  onSignOut,
}: {
  session: StudentLocalSession;
  db: SchoolDatabase | null;
  onPasswordChanged: () => void;
  onChangeStudentPassword?: (newPassword: string) => Promise<void>;
  onSignOut: () => void;
}) {
  const [tab, setTab] = useState<'scores' | 'idcard' | 'attendance' | 'profile'>('scores');
  const [termId, setTermId] = useState<string>('nov');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [dismissPwdBanner, setDismissPwdBanner] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const student = useMemo(() => {
    if (!db) return null;
    return (
      db.students.find((s) => s.studentId.toUpperCase() === session.studentId.toUpperCase()) ??
      null
    );
  }, [db, session.studentId]);

  const studentClass = useMemo(() => {
    if (!db) return null;
    const cc = student?.classCode || session.classCode;
    return db.classes.find((c) => c.classCode === cc) ?? null;
  }, [db, student, session.classCode]);

  const homeroomTeacher = useMemo(() => {
    if (!db || !studentClass) return null;
    return (
      db.teachers.find(
        (t) =>
          (studentClass.homeroomTeacherId && t.teacherId === studentClass.homeroomTeacherId) ||
          t.homeroomClass === studentClass.classCode
      ) ?? null
    );
  }, [db, studentClass]);

  // Terms that actually have scores (plus default nov/dec/s1_exam)
  const availableTerms = useMemo(() => {
    if (!db) return EXAM_TERMS.slice(0, 6);
    const studentUpper = session.studentId.toUpperCase();
    const myTerms = new Set(
      db.scores
        .filter((s) => s.studentId.toUpperCase() === studentUpper)
        .map((s) => s.termId)
    );
    const activeSet = myTerms.size > 0 ? myTerms : new Set(db.scores.map((s) => s.termId));
    return EXAM_TERMS.filter((t) => activeSet.has(t.id) || t.isAggregate);
  }, [db, session.studentId]);

  const effectiveTermId = useMemo(() => {
    if (!db) return termId;
    const studentUpper = session.studentId.toUpperCase();
    const hasCurrent = db.scores.some(
      (s) => s.studentId.toUpperCase() === studentUpper && s.termId === termId
    );
    if (hasCurrent) return termId;
    const firstNonAgg = availableTerms.find((t) => !t.isAggregate);
    return firstNonAgg?.id ?? termId;
  }, [db, session.studentId, termId, availableTerms]);

  const evaluatedRow = useMemo(() => {
    if (!db || !studentClass || !student) return null;
    const cohort = computeCohortAnalytics({
      authorizedClasses: [studentClass],
      students: db.students,
      subjects: db.subjects,
      curriculum: db.curriculum,
      scores: db.scores,
      academicYear: db.config.activeAcademicYear,
      filters: {
        ...DEFAULT_EXAM_FILTERS,
        classSelection: studentClass.classCode,
        termId: effectiveTermId,
      },
    });
    return (
      cohort.filteredRows.find(
        (r) => r.student.studentId.toUpperCase() === student.studentId.toUpperCase()
      ) ?? null
    );
  }, [db, studentClass, student, effectiveTermId]);

  const myAttendance = useMemo(() => {
    if (!db || !student) return [];
    return db.attendance
      .filter((a) => a.studentId.toUpperCase() === student.studentId.toUpperCase())
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [db, student]);

  const attendanceCounts = useMemo(() => {
    const counts = { PRESENT: 0, ABSENT: 0, EXCUSED: 0, LATE: 0 };
    for (const a of myAttendance) {
      counts[a.status] = (counts[a.status] ?? 0) + 1;
    }
    return counts;
  }, [myAttendance]);

  const myTimetable = useMemo(() => {
    if (!db || !studentClass) return [];
    return db.timetable.filter((sl) => sl.classCode === studentClass.classCode);
  }, [db, studentClass]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    if (newPwd.length < 4) {
      setPwdMsg({ tone: 'err', text: 'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៤ តួអក្សរ។' });
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdMsg({ tone: 'err', text: 'ពាក្យសម្ងាត់ទាំងពីរមិនដូចគ្នាទេ។' });
      return;
    }
    setSavingPwd(true);
    try {
      if (onChangeStudentPassword) {
        await onChangeStudentPassword(newPwd);
      } else {
        updateCachedStudentPassword(session.studentId, hashPassword(newPwd));
      }
      setNewPwd('');
      setConfirmPwd('');
      setPwdMsg({ tone: 'ok', text: 'បានផ្លាស់ប្តូរពាក្យសម្ងាត់ និងរក្សាទុកក្នុង Google Sheet រួចរាល់។' });
      onPasswordChanged();
    } catch (err: unknown) {
      setPwdMsg({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to save password to Google Sheet.',
      });
    } finally {
      setSavingPwd(false);
    }
  };

  const displayName = student?.khmerName || session.khmerName || session.studentId;
  const displayEn = student?.englishName || session.englishName || '';
  const classCode = student?.classCode || session.classCode || '—';
  const currentTerm = EXAM_TERMS.find((t) => t.id === effectiveTermId);
  const qrUrl = buildStudentQrUrl(session.studentId);

  const cardStudent: Student = student ?? {
    studentId: session.studentId,
    khmerName: session.khmerName || session.studentId,
    englishName: session.englishName || '',
    gender: 'M',
    dob: '',
    grade: Number(classCode.match(/^(\d+)/)?.[1]) || 0,
    classCode,
    guardianName: '',
    guardianPhone: session.phone || '',
    status: 'ACTIVE',
    phone: session.phone || '',
  };

  const handleCopyPortalLink = async () => {
    try {
      await navigator.clipboard.writeText(qrUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF8F3] text-slate-900">
      {/* Maroon-and-Gold Student Header */}
      <header className="bg-[#59131A] text-white border-b-2 border-[#D4A56A] no-print">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 sm:px-6 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={SCHOOL_LOGO_URL}
              alt={SCHOOL_NAME_EN}
              className="h-11 w-11 shrink-0 rounded-full bg-white p-0.5 object-contain ring-1 ring-[#E0B073]"
            />
            <div className="min-w-0">
              <p className="truncate text-sm sm:text-base font-bold leading-snug">{SCHOOL_NAME_KM}</p>
              <p className="truncate text-xs text-[#F4D4A4]">
                ទំព័រសិស្ស · Student Portal ({displayName})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6 py-6 space-y-5">
        {!db || db.students.length === 0 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
            <p className="font-semibold">
              មិនទាន់មានទិន្នន័យសិស្ស និងពិន្ទុដែលបាន Sync នៅលើកម្មវិធីនេះទេ។
            </p>
            <p className="mt-1 text-xs text-amber-800">
              សូមឱ្យអ្នកគ្រប់គ្រងសាលាចូលដោយគណនី Google ម្តងដើម្បីទាញយកទិន្នន័យ Google Sheets ដាក់ក្នុងប្រព័ន្ធ។
            </p>
          </div>
        ) : null}

        {/* Student Summary Card */}
        <section className="rounded-xl border border-[#E7DAC6] bg-white p-5 flex flex-wrap items-center justify-between gap-4 print-sheet">
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#FAF3E8] border border-[#D4A56A] text-lg font-bold text-[#59131A]">
              {displayName.slice(0, 2)}
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">
                {displayName}
                {displayEn ? <span className="ml-2 text-sm font-normal text-slate-500">{displayEn}</span> : null}
              </h1>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-600 font-mono">
                ID: {session.studentId} · Class: {classCode}
                {studentClass ? ` (${TRACK_LABELS[studentClass.track].en})` : ''}
                {db ? ` · Year: ${db.config.activeAcademicYear}` : ''}
              </p>
              {homeroomTeacher && (
                <p className="mt-0.5 text-xs text-slate-500">
                  គ្រូបន្ទុកថ្នាក់ · Homeroom: {homeroomTeacher.khmerName} ({homeroomTeacher.phone || homeroomTeacher.teacherId})
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 no-print"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Report
          </button>
        </section>

        {/* First-login default password change prompt */}
        {session.mustChangePassword && !dismissPwdBanner && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex items-start gap-2.5 min-w-0">
              <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm text-amber-950">
                <p className="font-bold">
                  សូមផ្លាស់ប្តូរពាក្យសម្ងាត់ដើម (123) ដើម្បីសុវត្ថិភាពគណនីរបស់អ្នក
                </p>
                <p className="mt-0.5 text-xs text-amber-800">
                  You are signed in with the default password <span className="font-mono font-bold">123</span>. Change it now so only you can access your records.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setDismissPwdBanner(true)}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                Later
              </button>
              <button
                type="button"
                onClick={() => setTab('profile')}
                className="rounded-lg bg-[#721821] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118]"
              >
                Change Password
              </button>
            </div>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 no-print">
          {[
            { id: 'scores' as const, label: 'ពិន្ទុ និងរបាយការណ៍ · Scores', icon: Award },
            { id: 'idcard' as const, label: 'បណ្ណសម្គាល់ខ្លួន · ID Card & QR', icon: IdCard },
            { id: 'attendance' as const, label: 'វត្តមាន · Attendance', icon: ClipboardCheck },
            { id: 'profile' as const, label: 'កាលវិភាគ & ប្រវត្តិរូប · Profile', icon: User },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                  tab === t.id
                    ? 'bg-[#721821] text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Digital ID Card & QR Tab */}
        {tab === 'idcard' && (
          <section className="rounded-xl border border-[#E7DAC6] bg-white p-5 sm:p-6 space-y-5 print-sheet">
            <div className="flex flex-wrap items-center justify-between gap-3 no-print">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[#2B1512]">
                  បណ្ណសម្គាល់ខ្លួនសិស្សឌីជីថល · Digital Student ID Card
                </h2>
                <p className="text-xs text-[#7A6258] mt-0.5">
                  Show this QR code to teachers for attendance verification or scan it to open your portal login.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyPortalLink()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3 py-1.5 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF6F0]"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void downloadStudentQrPng(
                      cardStudent.studentId,
                      cardStudent.khmerName || cardStudent.englishName,
                      qrUrl
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-[#FAF6F0] px-3 py-1.5 text-xs font-semibold text-[#721821] hover:bg-[#F3EAD9]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Save QR PNG
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print ID Card
                </button>
              </div>
            </div>

            <div className="max-w-lg mx-auto">
              <StudentIdCard
                student={cardStudent}
                schoolClass={studentClass}
                academicYear={db?.config.activeAcademicYear ?? '2026-2027'}
                qrSize={92}
              />
            </div>

            <div className="rounded-lg border border-[#E8DAC6] bg-[#FAF6F0] px-4 py-3 text-xs text-[#5A423A] flex flex-wrap items-center justify-between gap-2 no-print">
              <span>
                Student Portal Login ID:{' '}
                <strong className="font-mono text-[#721821]">{session.studentId}</strong>
              </span>
              <span className="font-mono text-[11px] text-[#7A6258] break-all">{qrUrl}</span>
            </div>
          </section>
        )}

        {/* Scores Tab */}
        {tab === 'scores' && (
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden print-sheet">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  ព្រឹត្តិបត្រពិន្ទុ · Report Card ({currentTerm?.labelKm ?? effectiveTermId})
                </h2>
                <p className="text-xs text-slate-500">
                  Subject scores and totals show whole integers; averages keep 2 decimals.
                </p>
              </div>
              <select
                value={effectiveTermId}
                onChange={(e) => setTermId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 no-print"
              >
                {availableTerms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.labelKm} · {t.labelEn}
                  </option>
                ))}
              </select>
            </div>

            {!evaluatedRow ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500">
                No scores recorded yet for {classCode} in {currentTerm?.labelEn ?? effectiveTermId}.
              </div>
            ) : (
              <div className="p-5 space-y-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-lg border border-slate-200 p-3.5">
                    <p className="text-xs text-slate-500">ពិន្ទុសរុប · Total</p>
                    <p className="mt-1 font-mono text-xl font-bold text-slate-900">
                      {evaluatedRow.total !== null ? Math.round(evaluatedRow.total) : '—'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3.5">
                    <p className="text-xs text-slate-500">មធ្យមភាគ · Average</p>
                    <p className="mt-1 font-mono text-xl font-bold text-[#721821]">
                      {evaluatedRow.average !== null ? evaluatedRow.average.toFixed(2) : '—'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3.5">
                    <p className="text-xs text-slate-500">ចំណាត់ថ្នាក់ · Rank</p>
                    <p className="mt-1 font-mono text-xl font-bold text-slate-900">
                      {evaluatedRow.overallRank !== null ? `#${evaluatedRow.overallRank}` : '—'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3.5">
                    <p className="text-xs text-slate-500">និទ្ទេស · Mention</p>
                    <p
                      className={`mt-1 text-xl font-bold ${
                        evaluatedRow.mention ? MENTION_META[evaluatedRow.mention].textClass : 'text-slate-400'
                      }`}
                    >
                      {evaluatedRow.mention
                        ? `${evaluatedRow.mention} · ${MENTION_META[evaluatedRow.mention].labelEn}`
                        : '—'}
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm border border-slate-200">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="px-4 py-2.5 text-left">មុខវិជ្ជា · Subject</th>
                        <th className="px-4 py-2.5 text-right">ពិន្ទុ · Score</th>
                        <th className="px-4 py-2.5 text-right">អតិបរមា · Max</th>
                        <th className="px-4 py-2.5 text-left">និទ្ទេស · Mention</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {evaluatedRow.enabledSubjects.map((code) => {
                        const sub = db?.subjects.find((s) => s.code === code);
                        const sc = evaluatedRow.subjectScores[code];
                        const mx = evaluatedRow.subjectMaxes[code];
                        const mn = evaluatedRow.subjectMentions[code];
                        return (
                          <tr key={code}>
                            <td className="px-4 py-2.5 text-slate-900">
                              {sub ? `${sub.khmerName} · ${sub.englishName}` : code}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                              {sc !== null && sc !== undefined ? Math.round(sc) : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                              {mx}
                            </td>
                            <td
                              className={`px-4 py-2.5 text-xs font-medium ${
                                mn ? MENTION_META[mn].textClass : 'text-slate-400'
                              }`}
                            >
                              {mn ? `${mn} · ${MENTION_META[mn].labelEn}` : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Attendance Tab */}
        {tab === 'attendance' && (
          <section className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Present (មក)</p>
                <p className="mt-1 font-mono text-2xl font-bold text-emerald-700">{attendanceCounts.PRESENT}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Absent (អវត្តមាន)</p>
                <p className="mt-1 font-mono text-2xl font-bold text-rose-700">{attendanceCounts.ABSENT}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Excused (ច្បាប់)</p>
                <p className="mt-1 font-mono text-2xl font-bold text-amber-700">{attendanceCounts.EXCUSED}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Late (យឺត)</p>
                <p className="mt-1 font-mono text-2xl font-bold text-slate-700">{attendanceCounts.LATE}</p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              {myAttendance.length === 0 ? (
                <div className="px-6 py-10 text-center text-sm text-slate-500">
                  No attendance records found yet.
                </div>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {myAttendance.map((a, idx) => (
                      <tr key={`${a.date}-${idx}`}>
                        <td className="px-4 py-2.5 font-mono text-xs">{a.date}</td>
                        <td className="px-4 py-2.5 text-xs font-semibold">{a.status}</td>
                        <td className="px-4 py-2.5 text-xs text-slate-500">{a.note || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        )}

        {/* Profile / Timetable / Password Tab */}
        {tab === 'profile' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Student Details */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">ប្រវត្តិរូបសិស្ស · Student Profile</h2>
              <dl className="grid grid-cols-2 gap-3 text-xs sm:text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Student ID</dt>
                  <dd className="font-mono font-semibold text-slate-900">{session.studentId}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Class</dt>
                  <dd className="font-mono font-semibold text-slate-900">{classCode}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Gender</dt>
                  <dd className="text-slate-900">
                    {student?.gender === 'F' ? 'Female (ស្រី)' : student?.gender === 'M' ? 'Male (ប្រុស)' : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">DOB</dt>
                  <dd className="font-mono text-slate-900">{student?.dob || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Grade</dt>
                  <dd className="font-mono text-slate-900">{student?.grade || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Guardian Name</dt>
                  <dd className="text-slate-900">{student?.guardianName || '—'}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-slate-500">Guardian Phone</dt>
                  <dd className="font-mono text-slate-900">
                    {student?.guardianPhone || student?.phone || session.phone || '—'}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Change Password */}
            <form onSubmit={handlePasswordSubmit} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#721821]" />
                ផ្លាស់ប្តូរពាក្យសម្ងាត់ · Change Password
              </h2>
              {pwdMsg && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    pwdMsg.tone === 'ok'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  {pwdMsg.text}
                </div>
              )}
              <input
                type="password"
                required
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="New password (at least 4 chars)"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
              <input
                type="password"
                required
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                placeholder="Confirm new password"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={savingPwd}
                className="rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] disabled:opacity-60"
              >
                {savingPwd ? 'Saving...' : 'Update Password'}
              </button>
            </form>

            {/* Class Timetable */}
            <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 flex items-center gap-2">
                <Calendar className="h-4 w-4 text-slate-500" />
                <h2 className="text-sm font-semibold text-slate-900">
                  កាលវិភាគថ្នាក់ {classCode} · Class Timetable
                </h2>
              </div>
              {myTimetable.length === 0 ? (
                <div className="px-6 py-8 text-center text-sm text-slate-500">
                  No timetable published for class {classCode} yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        <th className="px-3 py-2 text-left">Period</th>
                        {DAYS_OF_WEEK.map((d) => (
                          <th key={d} className="px-3 py-2 text-left">{d}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {(Object.keys(PERIOD_META) as Array<keyof typeof PERIOD_META>).map((p) => (
                        <tr key={p}>
                          <td className="px-3 py-2 font-mono font-semibold text-slate-700 whitespace-nowrap">
                            {p} <span className="font-normal text-slate-400">{PERIOD_META[p].time}</span>
                          </td>
                          {DAYS_OF_WEEK.map((d) => {
                            const slot = myTimetable.find((sl) => sl.day === d && sl.period === p);
                            const sub = slot ? db?.subjects.find((s) => s.code === slot.subjectCode) : null;
                            return (
                              <td key={d} className="px-3 py-2 text-slate-700">
                                {slot ? sub?.khmerName || slot.subjectCode : '—'}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
