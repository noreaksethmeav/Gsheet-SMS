import { useMemo, useState } from 'react';
import { ArrowUpCircle, Calendar, KeyRound, Lock, Plus, ShieldCheck, Unlock } from 'lucide-react';
import { EXAM_TERMS } from '../constants/moeys';
import { computeCohortAnalytics, DEFAULT_EXAM_FILTERS } from '../utils/analytics';
import type { SchoolConfig, SchoolDatabase, Student } from '../types/school';
import { ConfirmModal } from './ConfirmModal';

/** Settings 1: Lock / Unlock Months & Semesters (ចាក់សោ / បើកខែ និងឆមាស) */
export function LockTermsView({
  db,
  onSaveConfig,
}: {
  db: SchoolDatabase;
  onSaveConfig: (next: SchoolConfig, msg: string) => Promise<void>;
}) {
  const [locked, setLocked] = useState<string[]>(db.config.lockedTerms ?? []);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const toggle = (id: string) => {
    setLocked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const dirty =
    JSON.stringify([...locked].sort()) !== JSON.stringify([...(db.config.lockedTerms ?? [])].sort());

  const nonAgg = EXAM_TERMS.filter((t) => !t.isAggregate);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">ការកំណត់ · Settings</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            ចាក់សោ / បើកខែ និងឆមាស · Lock / Unlock Terms
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Locked exam periods become read-only in Menu 1 (Score Input) to prevent accidental edits after grading closes.
          </p>
        </div>

        <button
          type="button"
          disabled={!dirty}
          onClick={() => setConfirmOpen(true)}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          Save Locks to Sheets
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {[1, 2].map((sem) => {
          const semKey = `SEM_${sem}`;
          const semLocked = locked.includes(semKey);
          const semTerms = nonAgg.filter((t) => t.semester === sem);
          return (
            <section key={sem} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  Semester {sem} (ឆមាសទី {sem === 1 ? '១' : '២'})
                </h2>
                <button
                  type="button"
                  onClick={() => toggle(semKey)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    semLocked
                      ? 'border-rose-300 bg-rose-50 text-rose-800'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  }`}
                >
                  {semLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                  {semLocked ? 'Semester Locked' : 'Semester Open'}
                </button>
              </div>
              <ul className="divide-y divide-slate-200">
                {semTerms.map((t) => {
                  const isL = semLocked || locked.includes(t.id);
                  return (
                    <li key={t.id} className="flex items-center justify-between px-5 py-3">
                      <div>
                        <p className="text-sm font-medium text-slate-900">{t.labelEn}</p>
                        <p className="text-xs text-slate-500">{t.labelKm}</p>
                      </div>
                      <button
                        type="button"
                        disabled={semLocked}
                        onClick={() => toggle(t.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium disabled:opacity-60 ${
                          isL
                            ? 'border-rose-200 bg-rose-50 text-rose-700'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {isL ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                        {isL ? 'Locked' : 'Open'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <ConfirmModal
        open={confirmOpen}
        title="Update Term Locks in Google Sheets?"
        description="Persists locked exam periods to the Config tab. Teachers and admins cannot edit locked scores until unlocked."
        details={[`Locked keys: ${locked.join(', ') || 'None (all open)'}`]}
        confirmLabel="Save Locks"
        busy={saving}
        onConfirm={async () => {
          setSaving(true);
          try {
            await onSaveConfig({ ...db.config, lockedTerms: locked }, 'Updated locked months & semesters in Google Sheets');
            setConfirmOpen(false);
          } finally {
            setSaving(false);
          }
        }}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}

/** Settings 2: Manage Academic Years (គ្រប់គ្រងឆ្នាំសិក្សា) */
export function AcademicYearsView({
  db,
  onSaveConfig,
}: {
  db: SchoolDatabase;
  onSaveConfig: (next: SchoolConfig, msg: string) => Promise<void>;
}) {
  const [newYear, setNewYear] = useState('');
  const [pending, setPending] = useState<{ nextCfg: SchoolConfig; title: string; desc: string; msg: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const years = db.config.academicYears ?? [db.config.activeAcademicYear];

  const handleAddYear = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newYear.trim();
    if (!clean || years.includes(clean)) return;
    setPending({
      nextCfg: { ...db.config, academicYears: [...years, clean].sort() },
      title: `Add Academic Year ${clean}?`,
      desc: `Adds ${clean} to the academicYears list in your Google Sheets Config tab.`,
      msg: `Added academic year ${clean}`,
    });
    setNewYear('');
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-medium text-emerald-700">ការកំណត់ · Settings</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          គ្រប់គ្រងឆ្នាំសិក្សា · Manage Academic Years
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Active year: <span className="font-mono font-semibold text-slate-900">{db.config.activeAcademicYear}</span> · Active semester: {db.config.activeSemester}
        </p>
      </div>

      <form onSubmit={handleAddYear} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <input
          type="text"
          value={newYear}
          onChange={(e) => setNewYear(e.target.value)}
          placeholder="e.g. 2027-2028"
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono w-48"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Academic Year
        </button>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-200">
        {years.map((y) => {
          const active = y === db.config.activeAcademicYear;
          return (
            <div key={y} className="flex items-center justify-between px-5 py-3.5">
              <div className="flex items-center gap-3">
                <Calendar className={`h-4 w-4 ${active ? 'text-emerald-600' : 'text-slate-400'}`} />
                <span className="font-mono text-sm font-semibold text-slate-900">{y}</span>
                {active && <span className="text-xs font-medium text-emerald-700">Active</span>}
              </div>
              {!active && (
                <button
                  type="button"
                  onClick={() =>
                    setPending({
                      nextCfg: { ...db.config, activeAcademicYear: y },
                      title: `Switch Active Year to ${y}?`,
                      desc: `Updates activeAcademicYear in Google Sheets Config tab. Exam scores and reports will filter to ${y}.`,
                      msg: `Switched active academic year to ${y}`,
                    })
                  }
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Set Active
                </button>
              )}
            </div>
          );
        })}
      </div>

      <ConfirmModal
        open={Boolean(pending)}
        title={pending?.title ?? ''}
        description={pending?.desc ?? ''}
        confirmLabel="Confirm"
        busy={saving}
        onConfirm={async () => {
          if (!pending) return;
          setSaving(true);
          try {
            await onSaveConfig(pending.nextCfg, pending.msg);
            setPending(null);
          } finally {
            setSaving(false);
          }
        }}
        onCancel={() => setPending(null)}
      />
    </div>
  );
}

/** Settings 3: Annual Promotion (ឡើងថ្នាក់ប្រចាំឆ្នាំ) */
export function AnnualPromotionView({
  db,
  onSaveStudents,
}: {
  db: SchoolDatabase;
  onSaveStudents: (next: Student[], msg: string) => Promise<void>;
}) {
  const [sourceClass, setSourceClass] = useState(
    db.classes.find((c) => db.students.some((s) => s.classCode === c.classCode && s.status === 'ACTIVE'))
      ?.classCode ??
      db.classes[0]?.classCode ??
      ''
  );
  const srcObj = db.classes.find((c) => c.classCode === sourceClass) ?? null;
  const nextGrade = srcObj ? srcObj.grade + 1 : 13;
  const targetOptions = db.classes.filter((c) => c.grade === nextGrade);
  const [targetClass, setTargetClass] = useState(targetOptions[0]?.classCode ?? 'GRADUATED');
  const [onlyPassing, setOnlyPassing] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const annualAnalytics = useMemo(
    () =>
      computeCohortAnalytics({
        authorizedClasses: db.classes,
        students: db.students,
        subjects: db.subjects,
        curriculum: db.curriculum,
        scores: db.scores,
        academicYear: db.config.activeAcademicYear,
        filters: {
          ...DEFAULT_EXAM_FILTERS,
          classSelection: sourceClass,
          termId: 'annual',
        },
      }),
    [db, sourceClass]
  );

  const eligibleRows = annualAnalytics.filteredRows.filter((r) =>
    onlyPassing ? r.status === 'pass' : true
  );

  const effectiveTarget = nextGrade > 12 ? 'GRADUATED' : targetClass;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">ការកំណត់ · Settings</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            ឡើងថ្នាក់ប្រចាំឆ្នាំ · Annual Promotion
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Promote students to the next grade level (or graduate Grade 12) based on Annual Result (≥25/50).
          </p>
        </div>

        <button
          type="button"
          disabled={eligibleRows.length === 0}
          onClick={() => setConfirmOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          <ArrowUpCircle className="h-4 w-4" />
          Promote {eligibleRows.length} Student(s)
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">From Class</span>
          <select
            value={sourceClass}
            onChange={(e) => {
              const code = e.target.value;
              setSourceClass(code);
              const cls = db.classes.find((c) => c.classCode === code);
              const opts = cls ? db.classes.filter((c) => c.grade === cls.grade + 1) : [];
              setTargetClass(opts[0]?.classCode ?? 'GRADUATED');
            }}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
          >
            {db.classes.map((c) => (
              <option key={c.classCode} value={c.classCode}>
                {c.classCode} (Grade {c.grade})
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Target Class</span>
          {nextGrade > 12 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700">
              Graduate (Set INACTIVE)
            </div>
          ) : (
            <select
              value={targetClass}
              onChange={(e) => setTargetClass(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
            >
              {targetOptions.map((c) => (
                <option key={c.classCode} value={c.classCode}>
                  {c.classCode} (Grade {c.grade})
                </option>
              ))}
            </select>
          )}
        </label>

        <label className="flex items-center gap-2 pt-5 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={onlyPassing}
            onChange={(e) => setOnlyPassing(e.target.checked)}
            className="h-4 w-4 accent-emerald-600"
          />
          Only promote Passed (Annual Avg ≥25)
        </label>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <table className="w-full border-collapse text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="px-4 py-3">Student ID</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3 text-right">Annual Avg (/50)</th>
              <th className="px-4 py-3">Result</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {annualAnalytics.filteredRows.map((r) => {
              const willPromote = onlyPassing ? r.status === 'pass' : true;
              return (
                <tr key={r.student.studentId} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{r.student.studentId}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{r.student.khmerName}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {r.average !== null ? r.average.toFixed(2) : '—'}
                  </td>
                  <td className={`px-4 py-2.5 text-xs font-medium ${r.status === 'pass' ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {r.status === 'pass' ? 'Passed' : r.status === 'fail' ? 'Failed' : 'No Score'}
                  </td>
                  <td className="px-4 py-2.5 text-xs font-medium text-slate-700">
                    {willPromote
                      ? effectiveTarget === 'GRADUATED'
                        ? 'Graduate'
                        : `Promote → ${effectiveTarget}`
                      : 'Retain in ' + sourceClass}
                  </td>
                </tr>
              );
            })}
            {annualAnalytics.filteredRows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                  No active students in {sourceClass}.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <ConfirmModal
        open={confirmOpen}
        tone="amber"
        title={`Promote ${eligibleRows.length} Student(s) from ${sourceClass}?`}
        description={
          effectiveTarget === 'GRADUATED'
            ? `Marks ${eligibleRows.length} Grade 12 student(s) as graduated (INACTIVE) in the Google Sheets Students tab.`
            : `Moves ${eligibleRows.length} student(s) from ${sourceClass} to ${effectiveTarget} in the Google Sheets Students tab.`
        }
        confirmLabel="Execute Promotion"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            const ids = new Set(eligibleRows.map((r) => r.student.studentId));
            const nextStudents = db.students.map((st) => {
              if (!ids.has(st.studentId)) return st;
              if (effectiveTarget === 'GRADUATED') {
                return { ...st, status: 'INACTIVE' as const };
              }
              return { ...st, classCode: effectiveTarget };
            });
            await onSaveStudents(
              nextStudents,
              effectiveTarget === 'GRADUATED'
                ? `Graduated ${eligibleRows.length} students from ${sourceClass}`
                : `Promoted ${eligibleRows.length} students from ${sourceClass} → ${effectiveTarget}`
            );
            setConfirmOpen(false);
          } finally {
            setBusy(false);
          }
        }}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}

/** Change Password / Account Security (ផ្លាស់ប្តូរពាក្យសម្ងាត់) */
export function SecurityPasswordView({
  userEmail,
  teacherUsername,
  teacherName,
  mustChangePassword,
  isGoogleSession,
  onChangeTeacherPassword,
  onSignOut,
}: {
  userEmail: string;
  teacherUsername?: string;
  teacherName?: string;
  mustChangePassword?: boolean;
  isGoogleSession: boolean;
  onChangeTeacherPassword?: (newPassword: string) => Promise<void>;
  onSignOut: () => void;
}) {
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const handleSubmitPwd = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setOkMsg(null);
    if (!onChangeTeacherPassword) return;
    if (newPwd.length < 4) {
      setErrMsg('ពាក្យសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៤ តួអក្សរ។ · Password must be at least 4 characters.');
      return;
    }
    if (newPwd !== confirmPwd) {
      setErrMsg('ពាក្យសម្ងាត់ទាំងពីរមិនដូចគ្នាទេ។ · Passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      await onChangeTeacherPassword(newPwd);
      setNewPwd('');
      setConfirmPwd('');
      setOkMsg('បានផ្លាស់ប្តូរពាក្យសម្ងាត់ដោយជោគជ័យ។ · Password updated successfully.');
    } catch (err: unknown) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <p className="text-xs font-medium text-emerald-700">ផ្លាស់ប្តូរពាក្យសម្ងាត់ · Security</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Account Security &amp; Password
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {isGoogleSession
            ? 'Manage your connected Google session and teacher login credentials.'
            : 'Update your teacher phone login password. Passwords are stored securely as salted SHA-256 hashes.'}
        </p>
      </div>

      {onChangeTeacherPassword && teacherUsername && (
        <form
          onSubmit={handleSubmitPwd}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Change Teacher Login Password
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {teacherName ? `${teacherName} · ` : ''}Username:{' '}
                <span className="font-mono font-semibold text-slate-700">{teacherUsername}</span>
              </p>
            </div>
            {mustChangePassword && (
              <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-medium text-amber-800 whitespace-nowrap">
                Using Default (123)
              </span>
            )}
          </div>

          {errMsg && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {errMsg}
            </div>
          )}
          {okMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {okMsg}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-700">
                New Password (ពាក្យសម្ងាត់ថ្មី)
              </span>
              <input
                type="password"
                required
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="At least 4 characters"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-700">
                Confirm Password (បញ្ជាក់ពាក្យសម្ងាត់)
              </span>
              <input
                type="password"
                required
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] disabled:opacity-60"
          >
            <KeyRound className="h-3.5 w-3.5" />
            {saving ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      )}

      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-200">
        {isGoogleSession && (
          <>
            <div className="p-5 flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 text-emerald-600 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-slate-900">Signed-in Google Account</p>
                <p className="text-sm text-slate-600 font-mono mt-0.5">{userEmail}</p>
                <p className="text-xs text-slate-500 mt-1">
                  Your access token is held in memory only and cleared automatically when you sign out.
                </p>
              </div>
            </div>
            <div className="p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <KeyRound className="h-5 w-5 text-slate-500 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">Change Google Password</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Passwords and 2-step verification are managed in your Google Account security settings.
                  </p>
                </div>
              </div>
              <a
                href="https://myaccount.google.com/security"
                target="_blank"
                rel="noreferrer"
                className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
              >
                Open Google Security
              </a>
            </div>
          </>
        )}
        <div className="p-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">End Current Session</p>
            <p className="text-xs text-slate-500">Sign out and clear active session state.</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}

