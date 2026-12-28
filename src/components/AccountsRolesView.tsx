import { useMemo, useState } from 'react';
import { KeyRound, Pencil, Plus, RefreshCw, X } from 'lucide-react';
import { ROLE_LABELS } from '../constants/moeys';
import { DEFAULT_TEACHER_PASSWORD_HASH } from '../utils/passwordHash';
import {
  applyAccountSaveWithSync,
  findLinkedTeacherForAccount,
} from '../utils/teacherSync';
import type {
  AccountSource,
  SchoolDatabase,
  TeacherAccountMismatch,
  TeacherProfile,
  UserAccountRecord,
  UserRole,
} from '../types/school';
import { ConfirmModal } from './ConfirmModal';

export function AccountsRolesView({
  db,
  actorRole,
  mismatches,
  onOpenReconcile,
  onSaveTeachersAndAccounts,
}: {
  db: SchoolDatabase;
  actorRole: UserRole;
  mismatches: TeacherAccountMismatch[];
  onOpenReconcile: () => void;
  onSaveTeachersAndAccounts: (
    nextTeachers: TeacherProfile[],
    nextAccounts: UserAccountRecord[],
    message: string
  ) => Promise<void>;
}) {
  const [editing, setEditing] = useState<UserAccountRecord | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [confirmSave, setConfirmSave] = useState<{
    title: string;
    description: string;
    details: string[];
    nextTeachers: TeacherProfile[];
    nextAccounts: UserAccountRecord[];
    toastMsg: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const validClasses = useMemo(
    () =>
      [...db.classes].sort((a, b) =>
        a.classCode.localeCompare(b.classCode, undefined, { numeric: true })
      ),
    [db.classes]
  );

  const openNew = () => {
    setIsNew(true);
    setEditing({
      uid: `u-${Date.now().toString(36)}`,
      email: '',
      displayName: '',
      role: 'TEACHER',
      teacherId: '',
      assignedClasses: [],
      assignedSubjects: [db.subjects[0]?.code ?? 'math'],
      assignedSubject: db.subjects[0]?.code ?? 'math',
      subjectClassMap: {},
      status: 'INVITED',
      source: 'PRE_AUTH',
    });
  };

  const linkedTeacher = editing ? findLinkedTeacherForAccount(editing, db.teachers) : null;

  const toggleClass = (code: string) => {
    if (!editing) return;
    const withoutAll = editing.assignedClasses.filter((c) => c !== 'ALL');
    const has = withoutAll.includes(code);
    const next = has ? withoutAll.filter((c) => c !== code) : [...withoutAll, code];
    setEditing({ ...editing, assignedClasses: next });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.email.trim()) return;
    const res = applyAccountSaveWithSync({
      updatedAccount: editing,
      teachers: db.teachers,
      accounts: db.accounts,
      subjects: db.subjects,
      validClasses: db.classes,
    });
    setConfirmSave({
      title: isNew ? 'Add Account Record?' : 'Save Account & Auto-Sync Profile?',
      description: `Updates ${editing.displayName || editing.email} (${ROLE_LABELS[editing.role].en}) in Google Sheets${
        res.syncedTeacher ? ' and automatically updates the linked Teacher Profile' : ''
      }.`,
      details: [
        `Source: ${editing.source === 'ACTIVE' ? 'Active User Account' : 'Pre-Authorized Invite'}`,
        `Assigned Classes: ${editing.assignedClasses.join(', ') || 'none'}`,
        `Assigned Subject(s): ${editing.assignedSubjects.join(', ') || 'none'}`,
        res.syncedTeacher ? 'Linked Teacher Profile will update automatically.' : 'No linked teacher profile updated.',
      ],
      nextTeachers: res.teachers,
      nextAccounts: res.accounts,
      toastMsg: res.syncedTeacher
        ? `Saved ${editing.email} & synced linked teacher profile`
        : `Saved account ${editing.email}`,
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">៧. គណនី និងតួនាទី</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Accounts &amp; Roles
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Active user accounts and pre-authorized staff invites stay aligned with the Teacher Directory automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mismatches.length > 0 && (
            <button
              type="button"
              onClick={onOpenReconcile}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync Teacher Accounts ({mismatches.length})
            </button>
          )}
          {actorRole === 'SUPER_ADMIN' && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Pre-Authorize Account
            </button>
          )}
        </div>
      </div>

      {/* Sync status banner */}
      {mismatches.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-amber-900">
          <div>
            <span className="font-semibold">
              {mismatches.length} teacher assignment mismatch(es) detected
            </span>{' '}
            between Teacher Profiles and User Accounts. Review diffs and reconcile in one click.
          </div>
          <button
            type="button"
            onClick={onOpenReconcile}
            className="rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap shrink-0"
          >
            Review &amp; Sync
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-5 py-3 text-sm text-emerald-900">
          All linked Teacher Profiles and User Accounts are strictly synchronized.
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">Username (Phone)</th>
                <th className="px-4 py-3">Password</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Teacher ID</th>
                <th className="px-4 py-3">Subject(s)</th>
                <th className="px-4 py-3">Assigned Classes</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {db.accounts.map((acc) => {
                const canEdit = actorRole === 'SUPER_ADMIN' || acc.source === 'ACTIVE';
                const isDefaultPwd = acc.passwordHash === DEFAULT_TEACHER_PASSWORD_HASH;
                return (
                  <tr key={acc.uid} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{acc.displayName || '—'}</p>
                      <p className="text-xs text-slate-500">{acc.email || (acc.source === 'PRE_AUTH' ? 'Pre-Auth' : 'Phone Login')}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#721821]">
                      {acc.username || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      {!acc.passwordHash ? (
                        <span className="text-slate-400">OAuth Only</span>
                      ) : isDefaultPwd ? (
                        <span className="font-medium text-amber-700">Default (123)</span>
                      ) : (
                        <span className="font-medium text-emerald-700">Custom</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700">
                      {ROLE_LABELS[acc.role].en}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {acc.teacherId || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {acc.assignedSubjects.length > 0 ? acc.assignedSubjects.join(', ') : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 max-w-xs">
                      {acc.assignedClasses.length > 0 ? acc.assignedClasses.join(', ') : '—'}
                    </td>
                    <td className={`px-4 py-3 text-xs font-medium ${acc.status === 'ACTIVE' ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {acc.status}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {canEdit && (
                        <div className="inline-flex items-center gap-1">
                          {acc.role === 'TEACHER' && (
                            <button
                              type="button"
                              title="Reset password to 123"
                              onClick={() => {
                                const nextAccs = db.accounts.map((x) =>
                                  x.uid === acc.uid
                                    ? {
                                        ...x,
                                        passwordHash: DEFAULT_TEACHER_PASSWORD_HASH,
                                        mustChangePassword: true,
                                      }
                                    : x
                                );
                                setConfirmSave({
                                  title: `Reset Password for ${acc.displayName}?`,
                                  description: `Resets login password for username "${acc.username || acc.teacherId}" back to default "123" (stored as SHA-256 hash).`,
                                  details: [`Teacher ID: ${acc.teacherId || '—'}`],
                                  nextTeachers: db.teachers,
                                  nextAccounts: nextAccs,
                                  toastMsg: `Reset password to 123 for ${acc.displayName}`,
                                });
                              }}
                              className="rounded p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-800"
                              aria-label="Reset password to 123"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setIsNew(false);
                              setEditing({
                                ...acc,
                                assignedClasses: [...acc.assignedClasses],
                                assignedSubjects: [...acc.assignedSubjects],
                              });
                            }}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            aria-label="Edit account"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Account Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {isNew ? 'Pre-Authorize Staff Account' : `Edit Account — ${editing.displayName || editing.email}`}
                </h2>
                {linkedTeacher && editing.role === 'TEACHER' && (
                  <p className="mt-0.5 text-xs text-emerald-700">
                    Linked teacher profile ({linkedTeacher.khmerName} · {linkedTeacher.teacherId}) will sync automatically.
                  </p>
                )}
              </div>
              <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Display Name</span>
                  <input
                    required
                    value={editing.displayName}
                    onChange={(e) => setEditing({ ...editing, displayName: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Email</span>
                  <input
                    required
                    type="email"
                    value={editing.email}
                    onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Role</span>
                  <select
                    value={editing.role}
                    onChange={(e) => setEditing({ ...editing, role: e.target.value as UserRole })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="SUPER_ADMIN">Super Admin</option>
                    <option value="CO_ADMIN">Co-Admin</option>
                    <option value="PRINCIPAL">Principal</option>
                    <option value="TEACHER">Teacher</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Linked Teacher ID</span>
                  <select
                    value={editing.teacherId}
                    onChange={(e) => setEditing({ ...editing, teacherId: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                  >
                    <option value="">None</option>
                    {db.teachers.map((t) => (
                      <option key={t.teacherId} value={t.teacherId}>
                        {t.teacherId} · {t.khmerName}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Account Source</span>
                  <select
                    value={editing.source}
                    disabled={!isNew}
                    onChange={(e) => setEditing({ ...editing, source: e.target.value as AccountSource })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50"
                  >
                    <option value="ACTIVE">Active User</option>
                    <option value="PRE_AUTH">Pre-Auth Invite</option>
                  </select>
                </label>
              </div>

              {editing.role === 'TEACHER' && (
                <>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-600">Primary Subject</span>
                    <select
                      value={editing.assignedSubject || editing.assignedSubjects[0] || ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          assignedSubject: e.target.value,
                          assignedSubjects: e.target.value ? [e.target.value] : [],
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    >
                      <option value="">Select subject...</option>
                      {db.subjects.map((s) => (
                        <option key={s.code} value={s.code}>
                          {s.khmerName} · {s.englishName}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-slate-600">
                      Assigned Classes ({editing.assignedClasses.filter((c) => c !== 'ALL').length} selected)
                    </span>
                    <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 max-h-40 overflow-y-auto">
                      {validClasses.map((c) => {
                        const active = editing.assignedClasses.includes(c.classCode);
                        return (
                          <button
                            key={c.classCode}
                            type="button"
                            onClick={() => toggleClass(c.classCode)}
                            className={`rounded-md border px-2.5 py-1 font-mono text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                            }`}
                          >
                            {c.classCode}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Save &amp; Sync
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmSave)}
        title={confirmSave?.title ?? ''}
        description={confirmSave?.description ?? ''}
        details={confirmSave?.details}
        confirmLabel="Save & Sync"
        busy={busy}
        onConfirm={async () => {
          if (!confirmSave) return;
          setBusy(true);
          try {
            await onSaveTeachersAndAccounts(
              confirmSave.nextTeachers,
              confirmSave.nextAccounts,
              confirmSave.toastMsg
            );
            setConfirmSave(null);
            setEditing(null);
          } finally {
            setBusy(false);
          }
        }}
        onCancel={() => setConfirmSave(null)}
      />
    </div>
  );
}
