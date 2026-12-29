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
  getLocalizedSubjectName,
  getMentionLabel,
  getSchoolName,
  getTermLabel,
  getTrackLabel,
} from '../constants/moeys';
import { LanguageSwitcher, useLanguage } from '../i18n/LanguageContext';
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
  const { lang, t, pick } = useLanguage();
  const schoolName = getSchoolName(lang);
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
              alt={schoolName}
              className="h-11 w-11 shrink-0 rounded-full bg-white p-0.5 object-contain ring-1 ring-[#E0B073]"
            />
            <div className="min-w-0">
              <p className="truncate text-sm sm:text-base font-bold leading-snug">{schoolName}</p>
              <p className="truncate text-xs text-[#F4D4A4]">
                {pick('Student Portal', 'ទំព័រសិស្ស', '学生门户')} ({displayName})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher variant="dark" />
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.actions.signOut}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6 py-6 space-y-5">
        {!db || db.students.length === 0 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
            <p className="font-semibold">
              {pick(
                'No student and score data has been synced on this device yet.',
                'មិនទាន់មានទិន្នន័យសិស្ស និងពិន្ទុដែលបាន Sync នៅលើកម្មវិធីនេះទេ។',
                '此设备尚未同步学生和成绩数据。'
              )}
            </p>
            <p className="mt-1 text-xs text-amber-800">
              {pick(
                'Please ask the school admin to sign in with Google once to sync Google Sheets data.',
                'សូមឱ្យអ្នកគ្រប់គ្រងសាលាចូលដោយគណនី Google ម្តងដើម្បីទាញយកទិន្នន័យ Google Sheets ដាក់ក្នុងប្រព័ន្ធ។',
                '请让学校管理员使用 Google 登录一次以同步 Google Sheets 数据。'
              )}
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
                {pick('ID:', 'អត្តលេខ៖', '学号：')} {session.studentId} · {pick('Class:', 'ថ្នាក់៖', '班级：')} {classCode}
                {studentClass ? ` (${getTrackLabel(studentClass.track, lang)})` : ''}
                {db ? ` · ${pick('Year:', 'ឆ្នាំ៖', '学年：')} ${db.config.activeAcademicYear}` : ''}
              </p>
              {homeroomTeacher && (
                <p className="mt-0.5 text-xs text-slate-500">
                  {pick('Homeroom:', 'គ្រូបន្ទុកថ្នាក់៖', '班主任：')} {homeroomTeacher.khmerName} ({homeroomTeacher.phone || homeroomTeacher.teacherId})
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
            {pick('Print Report', 'បោះពុម្ពរបាយការណ៍', '打印报告')}
          </button>
        </section>

        {/* First-login default password change prompt */}
        {session.mustChangePassword && !dismissPwdBanner && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex items-start gap-2.5 min-w-0">
              <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm text-amber-950">
                <p className="font-bold">
                  {pick(
                    'Please change your default password (123) to protect your account.',
                    'សូមផ្លាស់ប្តូរពាក្យសម្ងាត់ដើម (123) ដើម្បីសុវត្ថិភាពគណនីរបស់អ្នក',
                    '为了账号安全，请修改您的默认密码 (123)。'
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setDismissPwdBanner(true)}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                {pick('Later', 'ពេលក្រោយ', '稍后')}
              </button>
              <button
                type="button"
                onClick={() => setTab('profile')}
                className="rounded-lg bg-[#721821] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118]"
              >
                {t.actions.changePassword}
              </button>
            </div>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 no-print">
          {[
            { id: 'scores' as const, label: pick('Scores', 'ពិន្ទុ និងរបាយការណ៍', '成绩报告'), icon: Award },
            { id: 'idcard' as const, label: pick('ID Card & QR', 'បណ្ណសម្គាល់ខ្លួន', '学生证与二维码'), icon: IdCard },
            { id: 'attendance' as const, label: pick('Attendance', 'វត្តមាន', '考勤记录'), icon: ClipboardCheck },
            { id: 'profile' as const, label: pick('Timetable & Profile', 'កាលវិភាគ & ប្រវត្តិរូប', '课表与资料'), icon: User },
          ].map((tabItem) => {
            const Icon = tabItem.icon;
            return (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => setTab(tabItem.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                  tab === tabItem.id
                    ? 'bg-[#721821] text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tabItem.label}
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
                  {pick('Digital Student ID Card', 'បណ្ណសម្គាល់ខ្លួនសិស្សឌីជីថល', '电子学生证')}
                </h2>
                <p className="text-xs text-[#7A6258] mt-0.5">
                  {pick(
                    'Show this QR code to teachers for attendance verification or scan it to open your portal login.',
                    'បង្ហាញកូដ QR នេះទៅគ្រូដើម្បីផ្ទៀងផ្ទាត់វត្តមាន ឬស្កេនដើម្បីបើកទំព័រចូលប្រព័ន្ធ។',
                    '向教师出示此二维码以核验考勤，或扫码快速打开登录页。'
                  )}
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
                      {pick('Copied', 'បានចម្លង', '已复制')}
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      {pick('Copy Link', 'ចម្លងតំណ', '复制链接')}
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
                  {pick('Save QR PNG', 'ទាញយក QR PNG', '保存二维码图片')}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  {pick('Print ID Card', 'បោះពុម្ពកាតសិស្ស', '打印学生证')}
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
                {pick('Student Portal Login ID:', 'អត្តលេខចូលប្រព័ន្ធ៖', '学生登录学号：')}{' '}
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
                  {pick('Report Card', 'ព្រឹត្តិបត្រពិន្ទុ', '成绩单')} ({getTermLabel(currentTerm, lang) || effectiveTermId})
                </h2>
                <p className="text-xs text-slate-500">
                  {pick(
                    'Subject scores and totals show whole integers; averages keep 2 decimals.',
                    'ពិន្ទុមុខវិជ្ជា និងសរុបបង្ហាញជាចំនួនគត់ ចំណែកមធ្យមភាគរក្សា ២ ខ្ទង់ក្រោយក្បៀស។',
                    '单科成绩与总分为整数，平均分保留两位小数。'
                  )}
                </p>
              </div>
              <select
                value={effectiveTermId}
                onChange={(e) => setTermId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 no-print"
              >
                {availableTerms.map((termItem) => (
                  <option key={termItem.id} value={termItem.id}>
                    {getTermLabel(termItem, lang)}
                  </option>
                ))}
              </select>
            </div>

            {!evaluatedRow ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500">
                {pick(
                  `No scores recorded yet for ${classCode} in ${getTermLabel(currentTerm, lang) || effectiveTermId}.`,
                  `មិនទាន់មានពិន្ទុសម្រាប់ថ្នាក់ ${classCode} ក្នុង${getTermLabel(currentTerm, lang) || effectiveTermId}ទេ។`,
                  `${classCode} 班在${getTermLabel(currentTerm, lang) || effectiveTermId}暂无成绩记录。`
                )}
              </div>
            ) : (
              <div className="p-5 space-y-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-lg border border-slate-200 p-3.5">
                    <p className="text-xs text-slate-500">{pick('Total', 'ពិន្ទុសរុប', '总分')}</p>
                    <p className="mt-1 font-mono text-xl font-bold text-slate-900">
                      {evaluatedRow.total !== null ? Math.round(evaluatedRow.total) : '—'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3.5">
                    <p className="text-xs text-slate-500">{pick('Average', 'មធ្យមភាគ', '平均分')}</p>
                    <p className="mt-1 font-mono text-xl font-bold text-[#721821]">
                      {evaluatedRow.average !== null ? evaluatedRow.average.toFixed(2) : '—'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3.5">
                    <p className="text-xs text-slate-500">{pick('Rank', 'ចំណាត់ថ្នាក់', '排名')}</p>
                    <p className="mt-1 font-mono text-xl font-bold text-slate-900">
                      {evaluatedRow.overallRank !== null ? `#${evaluatedRow.overallRank}` : '—'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3.5">
                    <p className="text-xs text-slate-500">{pick('Mention', 'និទ្ទេស', '等级')}</p>
                    <p
                      className={`mt-1 text-xl font-bold ${
                        evaluatedRow.mention ? MENTION_META[evaluatedRow.mention].textClass : 'text-slate-400'
                      }`}
                    >
                      {evaluatedRow.mention
                        ? `${evaluatedRow.mention} · ${getMentionLabel(evaluatedRow.mention, lang)}`
                        : '—'}
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm border border-slate-200">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="px-4 py-2.5 text-left">{pick('Subject', 'មុខវិជ្ជា', '科目')}</th>
                        <th className="px-4 py-2.5 text-right">{pick('Score', 'ពិន្ទុ', '成绩')}</th>
                        <th className="px-4 py-2.5 text-right">{pick('Max', 'អតិបរមា', '满分')}</th>
                        <th className="px-4 py-2.5 text-left">{pick('Mention', 'និទ្ទេស', '等级')}</th>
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
                              {sub ? getLocalizedSubjectName(sub, lang) : code}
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
                              {mn ? `${mn} · ${getMentionLabel(mn, lang)}` : '—'}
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
                <p className="text-xs text-slate-500">{t.status.present}</p>
                <p className="mt-1 font-mono text-2xl font-bold text-emerald-700">{attendanceCounts.PRESENT}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">{t.status.absent}</p>
                <p className="mt-1 font-mono text-2xl font-bold text-rose-700">{attendanceCounts.ABSENT}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">{t.status.excused}</p>
                <p className="mt-1 font-mono text-2xl font-bold text-amber-700">{attendanceCounts.EXCUSED}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">{t.status.late}</p>
                <p className="mt-1 font-mono text-2xl font-bold text-slate-700">{attendanceCounts.LATE}</p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              {myAttendance.length === 0 ? (
                <div className="px-6 py-10 text-center text-sm text-slate-500">
                  {pick('No attendance records found yet.', 'មិនទាន់មានកំណត់ត្រាវត្តមានទេ។', '暂无考勤记录。')}
                </div>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="px-4 py-2.5">{pick('Date', 'កាលបរិច្ឆេទ', '日期')}</th>
                      <th className="px-4 py-2.5">{pick('Status', 'ស្ថានភាព', '状态')}</th>
                      <th className="px-4 py-2.5">{pick('Note', 'កំណត់សម្គាល់', '备注')}</th>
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
              <h2 className="text-sm font-semibold text-slate-900">
                {pick('Student Profile', 'ប្រវត្តិរូបសិស្ស', '学生档案')}
              </h2>
              <dl className="grid grid-cols-2 gap-3 text-xs sm:text-sm">
                <div>
                  <dt className="text-xs text-slate-500">{pick('Student ID', 'អត្តលេខសិស្ស', '学号')}</dt>
                  <dd className="font-mono font-semibold text-slate-900">{session.studentId}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">{pick('Class', 'ថ្នាក់', '班级')}</dt>
                  <dd className="font-mono font-semibold text-slate-900">{classCode}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">{pick('Gender', 'ភេទ', '性别')}</dt>
                  <dd className="text-slate-900">
                    {student?.gender === 'F' ? t.status.female : student?.gender === 'M' ? t.status.male : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">{pick('DOB', 'ថ្ងៃកំណើត', '出生日期')}</dt>
                  <dd className="font-mono text-slate-900">{student?.dob || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">{pick('Grade', 'កម្រិតថ្នាក់', '年级')}</dt>
                  <dd className="font-mono text-slate-900">{student?.grade || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">{pick('Guardian Name', 'ឈ្មោះអាណាព្យាបាល', '监护人姓名')}</dt>
                  <dd className="text-slate-900">{student?.guardianName || '—'}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-slate-500">{pick('Guardian Phone', 'លេខអាណាព្យាបាល', '监护人电话')}</dt>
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
                {t.actions.changePassword}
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
                placeholder={pick('New password (at least 4 chars)', 'ពាក្យសម្ងាត់ថ្មី (យ៉ាងតិច ៤ តួ)', '新密码（至少4位）')}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
              <input
                type="password"
                required
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                placeholder={pick('Confirm new password', 'បញ្ជាក់ពាក្យសម្ងាត់ថ្មី', '确认新密码')}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={savingPwd}
                className="rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] disabled:opacity-60"
              >
                {savingPwd
                  ? pick('Saving...', 'កំពុងរក្សាទុក...', '保存中...')
                  : pick('Update Password', 'ធ្វើបច្ចុប្បន្នភាពពាក្យសម្ងាត់', '更新密码')}
              </button>
            </form>

            {/* Class Timetable */}
            <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 flex items-center gap-2">
                <Calendar className="h-4 w-4 text-slate-500" />
                <h2 className="text-sm font-semibold text-slate-900">
                  {pick(`Class Timetable — ${classCode}`, `កាលវិភាគថ្នាក់ ${classCode}`, `${classCode} 班课程表`)}
                </h2>
              </div>
              {myTimetable.length === 0 ? (
                <div className="px-6 py-8 text-center text-sm text-slate-500">
                  {pick(
                    `No timetable published for class ${classCode} yet.`,
                    `មិនទាន់មានកាលវិភាគសម្រាប់ថ្នាក់ ${classCode} ទេ។`,
                    `${classCode} 班尚未发布课程表。`
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        <th className="px-3 py-2 text-left">{pick('Period', 'ម៉ោងសិក្សា', '节次')}</th>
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
                                {slot ? (sub ? getLocalizedSubjectName(sub, lang) : slot.subjectCode) : '—'}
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
