import { useState } from 'react';
import { BookOpen, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { TRACK_LABELS } from '../constants/moeys';
import type {
  CurriculumProfile,
  SchoolClass,
  SchoolDatabase,
  Student,
  TeacherAccountMismatch,
  TeacherProfile,
  UserAccountRecord,
  UserRole,
} from '../types/school';
import { AccountsRolesView } from './AccountsRolesView';
import { ConfirmModal } from './ConfirmModal';
import { StudentsClassesView } from './StudentsClassesView';

export function ClassesCurriculumAccountsView({
  db,
  actorRole,
  mismatches,
  onOpenReconcile,
  onSaveStudents,
  onSaveClasses,
  onSaveTeachersAndAccounts,
  onSaveCurriculum,
}: {
  db: SchoolDatabase;
  actorRole: UserRole;
  mismatches: TeacherAccountMismatch[];
  onOpenReconcile: () => void;
  onSaveStudents: (next: Student[], msg: string) => Promise<void>;
  onSaveClasses: (next: SchoolClass[], msg: string) => Promise<void>;
  onSaveTeachersAndAccounts: (
    nextTeachers: TeacherProfile[],
    nextAccounts: UserAccountRecord[],
    message: string
  ) => Promise<void>;
  onSaveCurriculum: (next: CurriculumProfile[], msg: string) => Promise<void>;
}) {
  const [subTab, setSubTab] = useState<'classes' | 'curriculum' | 'accounts'>('accounts');
  const [draftCurriculum, setDraftCurriculum] = useState<CurriculumProfile[]>(db.curriculum);
  const [confirmSaveCurr, setConfirmSaveCurr] = useState(false);
  const [saving, setSaving] = useState(false);

  const dirtyCurr = JSON.stringify(draftCurriculum) !== JSON.stringify(db.curriculum);

  const profileKeys = [
    { grade: 7, track: 'general' as const, label: 'G7 Gen' },
    { grade: 8, track: 'general' as const, label: 'G8 Gen' },
    { grade: 9, track: 'general' as const, label: 'G9 Gen' },
    { grade: 10, track: 'general' as const, label: 'G10 Gen' },
    { grade: 11, track: 'science' as const, label: 'G11 Sci' },
    { grade: 11, track: 'social' as const, label: 'G11 Soc' },
    { grade: 12, track: 'science' as const, label: 'G12 Sci' },
    { grade: 12, track: 'social' as const, label: 'G12 Soc' },
  ];

  const updateHours = (grade: number, track: CurriculumProfile['track'], subjectCode: string, h: number) => {
    const clean = Math.max(0, Math.min(10, h));
    setDraftCurriculum((prev) => {
      const idx = prev.findIndex(
        (p) => p.grade === grade && p.track === track && p.subjectCode === subjectCode
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], weeklyHours: clean, isEnabled: clean > 0 };
        return copy;
      }
      const sub = db.subjects.find((s) => s.code === subjectCode);
      return [
        ...prev,
        {
          grade,
          track,
          subjectCode,
          weeklyHours: clean,
          maxScore: sub?.maxScore ?? 50,
          isEnabled: clean > 0,
        },
      ];
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">ថ្នាក់ កម្មវិធីសិក្សា និងគណនី</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Classes, Curriculum &amp; Accounts
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mismatches.length > 0 && (
            <button
              type="button"
              onClick={onOpenReconcile}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync ({mismatches.length})
            </button>
          )}
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setSubTab('classes')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                subTab === 'classes' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Classes ({db.classes.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('curriculum')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                subTab === 'curriculum' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Curriculum (G7–12)
            </button>
            <button
              type="button"
              onClick={() => setSubTab('accounts')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                subTab === 'accounts' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Accounts ({db.accounts.length})
            </button>
          </div>
        </div>
      </div>

      {subTab === 'classes' && (
        <StudentsClassesView
          db={db}
          onSaveStudents={onSaveStudents}
          onSaveClasses={onSaveClasses}
        />
      )}

      {subTab === 'curriculum' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Grade &amp; Stream Curriculum Profiles ({Object.values(TRACK_LABELS).map((t) => t.en).join(' / ')})
              </h2>
              <p className="text-xs text-slate-500">
                Weekly teaching hours per subject across Grades 7–12 stored in the CurriculumProfiles tab.
              </p>
            </div>
            {dirtyCurr && (
              <button
                type="button"
                onClick={() => setConfirmSaveCurr(true)}
                className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Save to Sheets
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="px-4 py-3">Subject</th>
                  {profileKeys.map((pk) => (
                    <th key={pk.label} className="px-2 py-3 text-center whitespace-nowrap">
                      {pk.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {db.subjects.map((sub) => (
                  <tr key={sub.code} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-medium text-slate-900 whitespace-nowrap">
                      {sub.khmerName} <span className="text-slate-400 font-normal">{sub.englishName}</span>
                    </td>
                    {profileKeys.map((pk) => {
                      const entry = draftCurriculum.find(
                        (p) => p.grade === pk.grade && p.track === pk.track && p.subjectCode === sub.code
                      );
                      return (
                        <td key={pk.label} className="px-1.5 py-1.5 text-center">
                          <input
                            type="number"
                            min={0}
                            max={10}
                            value={entry?.weeklyHours ?? 0}
                            onChange={(e) =>
                              updateHours(pk.grade, pk.track, sub.code, Number(e.target.value) || 0)
                            }
                            className="w-12 rounded border border-slate-200 px-1.5 py-1 text-center font-mono tabular-nums text-xs"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'accounts' && (
        <AccountsRolesView
          db={db}
          actorRole={actorRole}
          mismatches={mismatches}
          onOpenReconcile={onOpenReconcile}
          onSaveTeachersAndAccounts={onSaveTeachersAndAccounts}
        />
      )}

      <ConfirmModal
        open={confirmSaveCurr}
        title="Save Curriculum Profiles to Google Sheets?"
        description="Updates the CurriculumProfiles tab with your revised weekly subject hours."
        confirmLabel="Save Profiles"
        busy={saving}
        onConfirm={async () => {
          setSaving(true);
          try {
            await onSaveCurriculum(draftCurriculum, 'Saved Curriculum Profiles to Google Sheets');
            setConfirmSaveCurr(false);
          } finally {
            setSaving(false);
          }
        }}
        onCancel={() => setConfirmSaveCurr(false)}
      />
    </div>
  );
}
