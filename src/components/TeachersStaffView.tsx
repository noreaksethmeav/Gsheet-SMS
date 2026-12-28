import { useMemo, useRef, useState } from 'react';
import {
  Download,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { DAYS_OF_WEEK } from '../constants/moeys';
import { getOfficialTeachersRoster } from '../data/officialTeachers';
import {
  downloadTeachersCsv,
  formatTeacherGenderKm,
  formatTeacherStatusKm,
  parseTeachersCsv,
} from '../utils/teacherCsv';
import {
  DEFAULT_TEACHER_PASSWORD,
  DEFAULT_TEACHER_PASSWORD_HASH,
  hashPassword,
  normalizePhoneUsername,
} from '../utils/passwordHash';
import {
  applyTeacherSaveWithSync,
  ensureAllTeachersHaveLogins,
  findLinkedAccountsForTeacher,
  normalizeClassCode,
  normalizeSubjectClassMap,
  normalizeSubjectCode,
  unionClassesFromSubjectMap,
} from '../utils/teacherSync';
import type {
  DayOfWeek,
  GenderType,
  SchoolDatabase,
  ShiftType,
  SubjectDef,
  TeacherAccountMismatch,
  TeacherProfile,
  TeacherStatus,
  UserAccountRecord,
  UserRole,
} from '../types/school';
import { ConfirmModal } from './ConfirmModal';

interface SubjectAssignmentDraft {
  id: string;
  subject: string;
  classes: string[];
  customClass: string;
}

let draftSeq = 1;
const nextDraftId = () => `sa-${Date.now()}-${draftSeq++}`;

function getSubjectLabelKm(raw: string, subjects: SubjectDef[]): string {
  const code = normalizeSubjectCode(raw, subjects);
  const found = subjects.find((s) => s.code.toLowerCase() === code.toLowerCase());
  return found ? found.khmerName : raw.trim() || code;
}

function hydrateSubjectAssignments(
  teacher: TeacherProfile,
  linkedAccount: UserAccountRecord | null,
  subjects: SubjectDef[]
): SubjectAssignmentDraft[] {
  const tMap = normalizeSubjectClassMap(teacher.subjectClassMap, subjects);
  const aMap = normalizeSubjectClassMap(linkedAccount?.subjectClassMap, subjects);
  const effective = Object.keys(tMap).length > 0 ? tMap : aMap;
  const keys = Object.keys(effective);

  if (keys.length > 0) {
    return keys.map((code) => ({
      id: nextDraftId(),
      subject: code,
      classes: [...(effective[code] ?? [])],
      customClass: '',
    }));
  }

  const singleCode = normalizeSubjectCode(teacher.subject, subjects);
  return [
    {
      id: nextDraftId(),
      subject: singleCode || teacher.subject || '',
      classes: [...teacher.teachingClasses],
      customClass: '',
    },
  ];
}

export function TeachersStaffView({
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
  const [specFilter, setSpecFilter] = useState('');
  const [posFilter, setPosFilter] = useState('');
  const [idNameFilter, setIdNameFilter] = useState('');

  const [editing, setEditing] = useState<TeacherProfile | null>(null);
  const [subjectAssignments, setSubjectAssignments] = useState<SubjectAssignmentDraft[]>([]);
  const [isNew, setIsNew] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    details: string[];
    confirmLabel: string;
    tone?: 'emerald' | 'amber' | 'danger';
    nextTeachers: TeacherProfile[];
    nextAccounts: UserAccountRecord[];
    toastMsg: string;
  } | null>(null);

  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [selectedPwTeacherId, setSelectedPwTeacherId] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [pwNotice, setPwNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const validClasses = useMemo(
    () =>
      [...db.classes].sort((a, b) =>
        a.classCode.localeCompare(b.classCode, undefined, { numeric: true })
      ),
    [db.classes]
  );

  // Merge valid classes from db.classes + any room codes present in teacher records (e.g. 11F(CL2))
  const allSelectableClasses = useMemo(() => {
    const set = new Set<string>(validClasses.map((c) => c.classCode));
    db.teachers.forEach((t) => {
      t.teachingClasses.forEach((cc) => set.add(cc));
      if (t.subjectClassMap) {
        Object.values(t.subjectClassMap).forEach((list) => list.forEach((cc) => set.add(cc)));
      }
    });
    if (editing) editing.teachingClasses.forEach((cc) => set.add(cc));
    subjectAssignments.forEach((row) => row.classes.forEach((cc) => set.add(cc)));
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [validClasses, db.teachers, editing, subjectAssignments]);

  const activeSubjects = useMemo(
    () => db.subjects.filter((s) => s.isActive),
    [db.subjects]
  );

  const mismatchSet = useMemo(() => new Set(mismatches.map((m) => m.key)), [mismatches]);

  const getEffectiveSubjectMap = (t: TeacherProfile): Record<string, string[]> => {
    const tMap = normalizeSubjectClassMap(t.subjectClassMap, db.subjects);
    if (Object.keys(tMap).length > 0) return tMap;
    const linked = findLinkedAccountsForTeacher(t, db.accounts).activeAccount;
    return normalizeSubjectClassMap(linked?.subjectClassMap, db.subjects);
  };

  const filtered = useMemo(() => {
    const sQ = specFilter.trim().toLowerCase();
    const pQ = posFilter.trim().toLowerCase();
    const nQ = idNameFilter.trim().toLowerCase();
    return db.teachers.filter((t) => {
      if (sQ) {
        const effMap = getEffectiveSubjectMap(t);
        const mappedText = Object.keys(effMap)
          .map((code) => `${code} ${getSubjectLabelKm(code, db.subjects)}`)
          .join(' ');
        const hay = `${t.specialization} ${t.subject} ${mappedText}`.toLowerCase();
        if (!hay.includes(sQ)) return false;
      }
      if (pQ) {
        const hay = `${t.position} ${t.department}`.toLowerCase();
        if (!hay.includes(pQ)) return false;
      }
      if (nQ) {
        const hay = `${t.teacherId} ${t.fullName} ${t.familyName} ${t.givenName} ${t.khmerName} ${t.englishName} ${t.phone}`.toLowerCase();
        if (!hay.includes(nQ)) return false;
      }
      return true;
    });
  }, [db.teachers, db.accounts, db.subjects, specFilter, posFilter, idNameFilter]);

  const openNew = () => {
    setIsNew(true);
    setSubjectAssignments([{ id: nextDraftId(), subject: '', classes: [], customClass: '' }]);
    const maxNumeric = db.teachers.reduce((acc, t) => {
      const n = Number(t.teacherId);
      return Number.isFinite(n) && n > acc ? n : acc;
    }, 2400000);
    setEditing({
      teacherId: String(maxNumeric + 1),
      familyName: '',
      givenName: '',
      fullName: '',
      khmerName: '',
      englishName: '',
      gender: 'M',
      dob: '',
      phone: '',
      specialization: '',
      subject: '',
      position: 'បង្រៀន',
      department: 'បង្រៀន',
      academicYear: db.config.activeAcademicYear,
      teachingClasses: [],
      subjectClassMap: {},
      status: 'active',
      email: '',
      homeroomClass: '',
      grade: 10,
      workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      shift: 'BOTH',
      maxWeeklyHours: 18,
      manualLock: false,
      role: 'TEACHER',
    });
  };

  const openEdit = (t: TeacherProfile) => {
    setIsNew(false);
    const linked = findLinkedAccountsForTeacher(t, db.accounts).activeAccount;
    const hydrated = hydrateSubjectAssignments(t, linked, db.subjects);
    setSubjectAssignments(hydrated);
    setEditing({
      ...t,
      familyName: t.familyName || t.fullName.split(/\s+/)[0] || '',
      givenName: t.givenName || t.fullName.split(/\s+/).slice(1).join(' ') || '',
      fullName: t.fullName || t.khmerName,
      teachingClasses: [...t.teachingClasses],
      subjectClassMap: t.subjectClassMap ? { ...t.subjectClassMap } : undefined,
      workingDays: [...t.workingDays],
    });
  };

  const addSubjectRow = () => {
    setSubjectAssignments((prev) => [
      ...prev,
      { id: nextDraftId(), subject: '', classes: [], customClass: '' },
    ]);
  };

  const removeSubjectRow = (id: string) => {
    setSubjectAssignments((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const updateSubjectRow = (id: string, patch: Partial<SubjectAssignmentDraft>) => {
    setSubjectAssignments((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const toggleClassForSubject = (id: string, code: string) => {
    setSubjectAssignments((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const has = r.classes.includes(code);
        return {
          ...r,
          classes: has ? r.classes.filter((c) => c !== code) : [...r.classes, code],
        };
      })
    );
  };

  const addCustomClassForSubject = (id: string) => {
    setSubjectAssignments((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const code = normalizeClassCode(r.customClass);
        if (!code) return r;
        return {
          ...r,
          classes: r.classes.includes(code) ? r.classes : [...r.classes, code],
          customClass: '',
        };
      })
    );
  };

  const copyClassesFromPreviousSubject = (idx: number) => {
    if (idx <= 0) return;
    setSubjectAssignments((prev) => {
      const prevRow = prev[idx - 1];
      if (!prevRow) return prev;
      return prev.map((r, i) => (i === idx ? { ...r, classes: [...prevRow.classes] } : r));
    });
  };

  const toggleDay = (d: DayOfWeek) => {
    if (!editing) return;
    const has = editing.workingDays.includes(d);
    const next = has
      ? editing.workingDays.filter((x) => x !== d)
      : [...editing.workingDays, d];
    setEditing({ ...editing, workingDays: next });
  };

  const linkedForModal = editing ? findLinkedAccountsForTeacher(editing, db.accounts) : null;

  const modalUniqueClasses = useMemo(() => {
    const all = new Set<string>();
    subjectAssignments.forEach((r) => r.classes.forEach((c) => all.add(normalizeClassCode(c))));
    return Array.from(all).filter(Boolean);
  }, [subjectAssignments]);

  const modalSubjectCount = useMemo(
    () =>
      new Set(
        subjectAssignments
          .map((r) => normalizeSubjectCode(r.subject, db.subjects))
          .filter(Boolean)
      ).size,
    [subjectAssignments, db.subjects]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const composedName =
      editing.fullName.trim() || `${editing.familyName} ${editing.givenName}`.trim();
    if (!editing.teacherId.trim() || !composedName) return;

    // Build canonical per-subject -> classes map (merging duplicate subject picks cleanly)
    const rawMap: Record<string, string[]> = {};
    let orphanClasses: string[] = [];
    for (const row of subjectAssignments) {
      const code = normalizeSubjectCode(row.subject, db.subjects);
      const rowClasses = row.classes.map(normalizeClassCode).filter(Boolean);
      if (!code) {
        orphanClasses = [...orphanClasses, ...rowClasses];
        continue;
      }
      rawMap[code] = Array.from(new Set([...(rawMap[code] ?? []), ...rowClasses]));
    }

    // Fallback: if teacher entered classes without selecting a subject, attach to specialization if resolvable
    if (Object.keys(rawMap).length === 0 && editing.specialization.trim()) {
      const fallbackCode = normalizeSubjectCode(editing.specialization, db.subjects);
      if (fallbackCode) {
        rawMap[fallbackCode] = Array.from(new Set(orphanClasses));
      }
    }

    const builtSubjectMap = normalizeSubjectClassMap(rawMap, db.subjects);
    const mapKeys = Object.keys(builtSubjectMap);
    const unionClasses =
      mapKeys.length > 0
        ? unionClassesFromSubjectMap(builtSubjectMap)
        : Array.from(new Set(orphanClasses)).sort((a, b) =>
            a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
          );

    const joinedSubjectLabel =
      mapKeys.length > 0
        ? mapKeys.map((code) => getSubjectLabelKm(code, db.subjects)).join(', ')
        : editing.specialization.trim();

    const prepared: TeacherProfile = {
      ...editing,
      fullName: composedName,
      khmerName: composedName,
      subject: joinedSubjectLabel,
      specialization: editing.specialization.trim() || joinedSubjectLabel,
      position: editing.position.trim() || 'បង្រៀន',
      department: editing.department.trim() || 'បង្រៀន',
      academicYear: editing.academicYear.trim() || db.config.activeAcademicYear,
      teachingClasses: unionClasses,
      subjectClassMap: builtSubjectMap,
    };

    // Preserve exact class codes including any custom ones like 11F(CL2)
    const validWithCustom = [
      ...db.classes,
      ...prepared.teachingClasses
        .filter((cc) => !db.classes.some((c) => c.classCode === cc))
        .map((cc) => ({
          classCode: cc,
          grade: Number(cc.match(/^(\d+)/)?.[1]) || 10,
          section: cc.replace(/^\d+/, ''),
          track: 'general' as const,
          shift: 'BOTH' as const,
          status: 'ACTIVE' as const,
          homeroomTeacherId: '',
          maxStudents: 45,
          academicYear: db.config.activeAcademicYear,
          roomName: cc,
        })),
    ];

    const result = applyTeacherSaveWithSync({
      updatedTeacher: prepared,
      teachers: db.teachers,
      accounts: db.accounts,
      subjects: db.subjects,
      validClasses: validWithCustom,
      actorRole,
    });

    // Keep exact Khmer subject display text & full subjectClassMap on the Teacher profile
    const finalTeachers = result.teachers.map((t) =>
      t.teacherId === prepared.teacherId
        ? {
            ...t,
            subject: prepared.subject,
            specialization: prepared.specialization,
            subjectClassMap: prepared.subjectClassMap,
            fullName: prepared.fullName,
            khmerName: prepared.fullName,
            familyName: prepared.familyName,
            givenName: prepared.givenName,
          }
        : t
    );

    const syncedLabels: string[] = [];
    if (result.syncedActive) syncedLabels.push('Active User Account');
    if (result.syncedPreAuth) syncedLabels.push('Pre-Authorized Invite');

    const details: string[] = [];
    if (mapKeys.length > 0) {
      mapKeys.forEach((code) => {
        const cls = builtSubjectMap[code] ?? [];
        details.push(
          `${getSubjectLabelKm(code, db.subjects)} (${code}): ${cls.length > 0 ? cls.join(', ') : 'គ្មានថ្នាក់'}`
        );
      });
    } else {
      details.push(`ថ្នាក់បង្រៀន (${prepared.teachingClasses.length}): ${prepared.teachingClasses.join(', ') || 'គ្មាន'}`);
    }
    details.push(`សរុបថ្នាក់ប្លែកគ្នា: ${prepared.teachingClasses.length} ថ្នាក់`);
    details.push(
      syncedLabels.length > 0
        ? `សមកាលកម្មស្វ័យប្រវត្តិ: ${syncedLabels.join(' & ')}`
        : 'មិនទាន់ភ្ជាប់គណនី (រក្សាទុកក្នុងបញ្ជីគ្រូតែប៉ុណ្ណោះ)'
    );
    if (result.skippedPreAuthDueToRole) {
      details.push('កំណត់សម្គាល់: Pre-Auth Invite ត្រូវការសិទ្ធិ Super Admin ដើម្បីធ្វើបច្ចុប្បន្នភាព។');
    }

    setConfirmState({
      title: isNew ? 'បន្ថែមគ្រូបង្រៀនថ្មី?' : 'រក្សាទុក និងសមកាលកម្ម?',
      description: `ធ្វើបច្ចុប្បន្នភាព ${prepared.fullName} (${prepared.teacherId}) ទៅក្នុងផ្ទាំង Teachers នៃ Google Sheet${
        syncedLabels.length > 0 ? ' និងសមកាលកម្មទៅផ្ទាំង Accounts' : ''
      }។`,
      details,
      confirmLabel: 'រក្សាទុក & Sync',
      tone: 'emerald',
      nextTeachers: finalTeachers,
      nextAccounts: result.accounts,
      toastMsg:
        syncedLabels.length > 0
          ? `បានរក្សាទុក ${prepared.fullName} (${mapKeys.length} មុខវិជ្ជា) & Sync ${syncedLabels.join(' + ')}`
          : `បានរក្សាទុក ${prepared.fullName}`,
    });
  };

  const handleDelete = (t: TeacherProfile) => {
    setConfirmState({
      title: `លុបគ្រូបង្រៀន ${t.fullName}?`,
      description: `លុបអត្តលេខ ${t.teacherId} (${t.fullName}) ចេញពីផ្ទាំង Teachers នៃ Google Sheet។`,
      details: [
        `ឯកទេស: ${t.specialization || t.subject || '—'}`,
        `ថ្នាក់បង្រៀន: ${t.teachingClasses.join(', ') || '—'}`,
      ],
      confirmLabel: 'លុបចេញ',
      tone: 'danger',
      nextTeachers: db.teachers.filter((x) => x.teacherId !== t.teacherId),
      nextAccounts: db.accounts,
      toastMsg: `បានលុបគ្រូបង្រៀន ${t.fullName}`,
    });
  };

  const handleCsvFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseTeachersCsv(String(reader.result ?? ''), db.config.activeAcademicYear);
      if (parsed.length === 0) return;
      const mergedMap = new Map(db.teachers.map((t) => [t.teacherId, t]));
      parsed.forEach((t) => mergedMap.set(t.teacherId, t));
      const merged = Array.from(mergedMap.values());
      const loginSync = ensureAllTeachersHaveLogins(merged, db.accounts, db.subjects);
      setConfirmState({
        title: `នាំចូលគ្រូបង្រៀន ${parsed.length} នាក់ពី CSV?`,
        description: `បញ្ចូលទិន្នន័យគ្រូ ${parsed.length} នាក់ពី "${file.name}" និងបង្កើត/សមកាលកម្មគណនីចូលប្រើស្វ័យប្រវត្តិ (Username: លេខទូរស័ព្ទ, ពាក្យសម្ងាត់ដើម: ${DEFAULT_TEACHER_PASSWORD})។`,
        details: [
          `សរុបគ្រូក្រោយបញ្ចូល: ${merged.length} នាក់`,
          `គណនីថ្មីត្រូវបានបង្កើត: ${loginSync.createdCount} គណនី`,
          `គណនីត្រូវបានធ្វើបច្ចុប្បន្នភាព: ${loginSync.updatedCount} គណនី`,
        ],
        confirmLabel: 'នាំចូល & បង្កើតគណនី',
        tone: 'emerald',
        nextTeachers: merged,
        nextAccounts: loginSync.accounts,
        toastMsg: `បាននាំចូលគ្រូ ${parsed.length} នាក់ និងបង្កើតគណនី ${loginSync.createdCount} ថ្មី`,
      });
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleLoadOfficial54 = () => {
    const roster = getOfficialTeachersRoster();
    const mergedMap = new Map(db.teachers.map((t) => [t.teacherId, t]));
    roster.forEach((t) => mergedMap.set(t.teacherId, t));
    const merged = Array.from(mergedMap.values());
    const loginSync = ensureAllTeachersHaveLogins(merged, db.accounts, db.subjects);
    setConfirmState({
      title: 'ផ្ទុកបញ្ជីគ្រូផ្លូវការ 54 នាក់?',
      description: `បញ្ចូលទិន្នន័យគ្រូផ្លូវការ 54 នាក់ និងបង្កើតគណនីចូលប្រើស្វ័យប្រវត្តិ (Username: លេខទូរស័ព្ទ, Default Pwd: ${DEFAULT_TEACHER_PASSWORD})។`,
      details: [
        'បម្លែងថ្ងៃកំណើត Excel serial ជាទម្រង់ M/D/YYYY ស្វ័យប្រវត្តិ',
        `គណនីថ្មីត្រូវបានបង្កើត: ${loginSync.createdCount} គណនី`,
        'រក្សាទុកថ្នាក់បង្រៀនទាំងអស់ រួមទាំង 10G(CL1) និង 11F(CL2)',
      ],
      confirmLabel: 'ផ្ទុក 54 នាក់ & បង្កើតគណនី',
      tone: 'amber',
      nextTeachers: merged,
      nextAccounts: loginSync.accounts,
      toastMsg: `បានផ្ទុកគ្រូ 54 នាក់ & បង្កើតគណនី ${loginSync.createdCount} ថ្មី`,
    });
  };

  const syncBadgeCount = mismatches.length > 0 ? mismatches.length : db.teachers.length;

  return (
    <div className="space-y-4">
      {/* Top Action Header matching screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl sm:text-2xl font-bold tracking-tight text-[#2B1512]">
            <Users className="h-5 w-5 text-[#721821] shrink-0" />
            <span>បុគ្គលិក និងគ្រូបង្រៀន</span>
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-[#7A6258] tabular-nums">
            បង្ហាញ {filtered.length} / {db.teachers.length} នាក់ • ឆ្នាំសិក្សា {db.config.activeAcademicYear}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedPwTeacherId(db.teachers[0]?.teacherId ?? '');
              setTempPassword('');
              setPwNotice(null);
              setPasswordModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C9A875] bg-[#FDF9F2] px-3 py-2 text-xs font-semibold text-[#7A2029] hover:bg-[#F7EFE1] transition-colors whitespace-nowrap shrink-0"
          >
            <KeyRound className="h-3.5 w-3.5" />
            ប្តូរពាក្យសម្ងាត់គ្រូ
          </button>

          <button
            type="button"
            onClick={onOpenReconcile}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              mismatches.length > 0
                ? 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100'
                : 'border-[#C9A875] bg-[#FDF9F2] text-[#7A2029] hover:bg-[#F7EFE1]'
            }`}
            title={
              mismatches.length > 0
                ? `មានទិន្នន័យមិនទាន់ត្រូវគ្នា ${mismatches.length} ករណី`
                : 'គ្រូ និងគណនីត្រូវគ្នាទាំងអស់'
            }
          >
            <RefreshCw className="h-3.5 w-3.5" />
            សមកាលកម្មគ្រូ និងគណនី ({syncBadgeCount})
          </button>

          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={handleCsvFileChange}
          />
          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3 py-2 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            នាំចូល CSV
          </button>

          <button
            type="button"
            onClick={() => downloadTeachersCsv(filtered, `teachers_export_${db.config.activeAcademicYear}.csv`)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3 py-2 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            នាំចេញ CSV
          </button>

          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            បន្ថែមគ្រូបង្រៀន
          </button>
        </div>
      </div>

      {/* 3-Column Filter Card matching screenshot */}
      <div className="grid grid-cols-1 gap-3.5 rounded-xl border border-[#E8DAC6] bg-white p-4 md:grid-cols-3">
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-[#4A2520]">
            ឯកទេស (Specialization)
          </span>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#9A8276]" />
            <input
              type="text"
              value={specFilter}
              onChange={(e) => setSpecFilter(e.target.value)}
              placeholder="ឧ. គណិតវិទ្យា, ភាសាខ្មែរ..."
              className="w-full rounded-lg border border-[#E3D5C1] bg-white pl-9 pr-3 py-2 text-xs sm:text-sm text-[#2B1512] placeholder:text-[#A8968B] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
            />
          </div>
        </label>

        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-[#4A2520]">
            តួនាទី (Position)
          </span>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#9A8276]" />
            <input
              type="text"
              value={posFilter}
              onChange={(e) => setPosFilter(e.target.value)}
              placeholder="ឧ. គ្រូបង្រៀន, នាយករង..."
              className="w-full rounded-lg border border-[#E3D5C1] bg-white pl-9 pr-3 py-2 text-xs sm:text-sm text-[#2B1512] placeholder:text-[#A8968B] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
            />
          </div>
        </label>

        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-[#4A2520]">
            អត្តលេខគ្រូ ឬឈ្មោះ
          </span>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#9A8276]" />
            <input
              type="text"
              value={idNameFilter}
              onChange={(e) => setIdNameFilter(e.target.value)}
              placeholder="ឧ. 2400002 ឬ ឈ្មោះគ្រូ..."
              className="w-full rounded-lg border border-[#E3D5C1] bg-white pl-9 pr-3 py-2 text-xs sm:text-sm text-[#2B1512] placeholder:text-[#A8968B] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
            />
          </div>
        </label>
      </div>

      {/* Exact 10-Column Teachers Table matching screenshot */}
      <div className="rounded-xl border border-[#E8DAC6] bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-[13px]">
            <thead>
              <tr className="border-b border-[#E8DAC6] bg-[#FAF5EC] text-[#4A2520] font-semibold">
                <th className="px-4 py-3 whitespace-nowrap">អត្តលេខ</th>
                <th className="px-3 py-3 whitespace-nowrap">គោត្តនាម និងនាម</th>
                <th className="px-3 py-3 whitespace-nowrap">ថ្ងៃកំណើត</th>
                <th className="px-3 py-3 whitespace-nowrap">ភេទ</th>
                <th className="px-3 py-3 min-w-[180px]">ឯកទេស / មុខវិជ្ជា</th>
                <th className="px-3 py-3 whitespace-nowrap">តួនាទី / ផ្នែក</th>
                <th className="px-3 py-3 whitespace-nowrap">ទូរស័ព្ទ</th>
                <th className="px-3 py-3 min-w-[200px]">ថ្នាក់បង្រៀន</th>
                <th className="px-3 py-3 whitespace-nowrap">ស្ថានភាព</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">សកម្មភាព</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0E6D8]">
              {filtered.map((t) => {
                const displayName = t.fullName || t.khmerName || `${t.familyName} ${t.givenName}`.trim();
                const isMismatched = mismatchSet.has(t.teacherId);
                const visibleClasses = t.teachingClasses.slice(0, 6);
                const remainingCount = t.teachingClasses.length - visibleClasses.length;
                return (
                  <tr
                    key={t.teacherId}
                    className={`transition-colors hover:bg-[#FDF9F3] ${
                      isMismatched ? 'bg-amber-50/40' : 'bg-white'
                    }`}
                  >
                    <td className="px-4 py-3.5 font-mono text-xs font-bold text-[#721821] whitespace-nowrap">
                      {t.teacherId}
                    </td>

                    <td className="px-3 py-3.5 font-semibold text-[#2B1512] whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        {displayName}
                        {t.manualLock && (
                          <span title="Manual Lock (Timetable)">
                            <Lock className="h-3.5 w-3.5 text-amber-600" />
                          </span>
                        )}
                      </span>
                      {isMismatched && (
                        <span className="block text-[10px] font-medium text-amber-700">
                          មិនទាន់សមកាលកម្ម
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-3.5 text-[#5A423A] tabular-nums whitespace-nowrap">
                      {t.dob || ''}
                    </td>

                    <td className="px-3 py-3.5 text-[#4A322A] whitespace-nowrap">
                      {formatTeacherGenderKm(t.gender)}
                    </td>

                    <td className="px-3 py-3.5">
                      <p className="font-semibold text-[#2B1512] leading-snug">
                        {t.specialization || t.subject || '—'}
                      </p>
                      {t.subject && t.subject !== t.specialization && (
                        <p className="mt-0.5 text-[11px] text-[#8C7468] leading-snug">
                          {t.subject}
                        </p>
                      )}
                    </td>

                    <td className="px-3 py-3.5 whitespace-nowrap">
                      <p className="font-semibold text-[#2B1512] leading-snug">
                        {t.position || 'បង្រៀន'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#8C7468] leading-snug">
                        {t.department || 'បង្រៀន'}
                      </p>
                    </td>

                    <td className="px-3 py-3.5 font-mono text-xs text-[#4A322A] tabular-nums whitespace-nowrap">
                      {t.phone || '—'}
                    </td>

                    <td className="px-3 py-3.5">
                      {(() => {
                        const effMap = getEffectiveSubjectMap(t);
                        const effKeys = Object.keys(effMap);
                        const isMulti = effKeys.length > 1;
                        if (isMulti) {
                          return (
                            <div className="space-y-1.5 max-w-[260px]">
                              {effKeys.map((code) => {
                                const cls = effMap[code] ?? [];
                                const shown = cls.slice(0, 4);
                                const rest = cls.length - shown.length;
                                return (
                                  <div key={code} className="flex flex-wrap items-center gap-1">
                                    <span className="text-[11px] font-semibold text-[#721821] mr-0.5 whitespace-nowrap">
                                      {getSubjectLabelKm(code, db.subjects)}:
                                    </span>
                                    {shown.map((cc) => (
                                      <span
                                        key={`${code}-${cc}`}
                                        className="inline-flex items-center rounded border border-[#E5D7C3] bg-[#FAF6F0] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#5A3832]"
                                      >
                                        {cc}
                                      </span>
                                    ))}
                                    {rest > 0 && (
                                      <span
                                        title={cls.slice(4).join(', ')}
                                        className="inline-flex items-center rounded border border-[#DFCEB8] bg-[#F3EAD9] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#721821]"
                                      >
                                        +{rest}
                                      </span>
                                    )}
                                    {cls.length === 0 && (
                                      <span className="text-[10px] text-[#A8968B]">—</span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          );
                        }
                        return (
                          <div className="flex flex-wrap gap-1 max-w-[230px]">
                            {visibleClasses.map((cc) => (
                              <span
                                key={cc}
                                className="inline-flex items-center rounded border border-[#E5D7C3] bg-[#FAF6F0] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#5A3832]"
                              >
                                {cc}
                              </span>
                            ))}
                            {remainingCount > 0 && (
                              <span
                                title={t.teachingClasses.slice(6).join(', ')}
                                className="inline-flex items-center rounded border border-[#DFCEB8] bg-[#F3EAD9] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#721821]"
                              >
                                +{remainingCount}
                              </span>
                            )}
                            {t.teachingClasses.length === 0 && (
                              <span className="text-xs text-[#A8968B]">—</span>
                            )}
                          </div>
                        );
                      })()}
                    </td>

                    <td className="px-3 py-3.5 whitespace-nowrap">
                      <span
                        className={`text-xs font-bold leading-tight ${
                          t.status === 'inactive' ? 'text-slate-500' : 'text-[#721821]'
                        }`}
                      >
                        {formatTeacherStatusKm(t.status || 'active')}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(t)}
                          className="rounded-md p-1.5 text-[#7A6258] hover:bg-[#F5ECE0] hover:text-[#721821] transition-colors"
                          aria-label={`Edit ${displayName}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(t)}
                          className="rounded-md p-1.5 text-[#7A6258] hover:bg-rose-50 hover:text-rose-700 transition-colors"
                          aria-label={`Delete ${displayName}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filtered.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-sm text-[#7A6258]">
                    <p>រកមិនឃើញទិន្នន័យគ្រូបង្រៀនទេ។</p>
                    {db.teachers.length === 0 && (
                      <button
                        type="button"
                        onClick={handleLoadOfficial54}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118]"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        ផ្ទុកបញ្ជីគ្រូផ្លូវការ 54 នាក់
                      </button>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Teacher Modal with all 14 official CSV fields + Sync/Timetable fields */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#E8DAC6] bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[#E8DAC6] bg-[#FAF5EC] px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-[#2B1512]">
                  {isNew
                    ? 'បន្ថែមគ្រូបង្រៀនថ្មី'
                    : `កែប្រែព័ត៌មានគ្រូ — ${editing.fullName || editing.khmerName}`}
                </h2>
                {(linkedForModal?.activeAccount || linkedForModal?.preAuthAccount) && (
                  <p className="mt-0.5 text-xs text-emerald-700 font-medium">
                    គណនីដែលបានភ្ជាប់នឹងធ្វើសមកាលកម្មស្វ័យប្រវត្តិពេលរក្សាទុក។
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-md p-1 text-[#7A6258] hover:text-[#2B1512]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              {/* Row 1: ID, FamilyName, GivenName, FullName */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">អត្តលេខ (TeacherID)</span>
                  <input
                    required
                    disabled={!isNew}
                    value={editing.teacherId}
                    onChange={(e) => setEditing({ ...editing, teacherId: e.target.value.trim() })}
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm font-mono disabled:bg-[#FAF5EC]"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">គោត្តនាម (FamilyName)</span>
                  <input
                    value={editing.familyName}
                    onChange={(e) => {
                      const fam = e.target.value;
                      setEditing({
                        ...editing,
                        familyName: fam,
                        fullName: `${fam} ${editing.givenName}`.trim(),
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">នាម (GivenName)</span>
                  <input
                    value={editing.givenName}
                    onChange={(e) => {
                      const giv = e.target.value;
                      setEditing({
                        ...editing,
                        givenName: giv,
                        fullName: `${editing.familyName} ${giv}`.trim(),
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">គោត្តនាម និងនាម</span>
                  <input
                    required
                    value={editing.fullName}
                    onChange={(e) => setEditing({ ...editing, fullName: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                  />
                </label>
              </div>

              {/* Row 2: Gender, DOB, Phone, Status */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">ភេទ (Gender)</span>
                  <select
                    value={editing.gender}
                    onChange={(e) =>
                      setEditing({ ...editing, gender: e.target.value as GenderType | '' })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                  >
                    <option value="">— មិនបញ្ជាក់ —</option>
                    <option value="M">ប្រុស (Male)</option>
                    <option value="F">ស្រី (Female)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">ថ្ងៃកំណើត (DOB)</span>
                  <input
                    value={editing.dob}
                    onChange={(e) => setEditing({ ...editing, dob: e.target.value })}
                    placeholder="8/3/1988"
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">ទូរស័ព្ទ (Phone)</span>
                  <input
                    value={editing.phone}
                    onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                    placeholder="098394488"
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">ស្ថានភាព (Status)</span>
                  <select
                    value={editing.status}
                    onChange={(e) =>
                      setEditing({ ...editing, status: e.target.value as TeacherStatus })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                  >
                    <option value="active">កំពុងបង្រៀន (active)</option>
                    <option value="inactive">ផ្អាក/ឈប់ (inactive)</option>
                  </select>
                </label>
              </div>

              {/* Row 3: Specialization */}
              <label className="block">
                <span className="text-xs font-semibold text-[#4A2520]">ឯកទេស (Specialization)</span>
                <input
                  value={editing.specialization}
                  onChange={(e) => setEditing({ ...editing, specialization: e.target.value })}
                  placeholder="ឧ. អក្សរសាស្ត្រខ្មែរ(Khmer) ឬ គណិតវិទ្យា-រូបវិទ្យា"
                  className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">តួនាទី (Position)</span>
                  <input
                    value={editing.position}
                    onChange={(e) => setEditing({ ...editing, position: e.target.value })}
                    placeholder="បង្រៀន"
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">ផ្នែក (Department)</span>
                  <input
                    value={editing.department}
                    onChange={(e) => setEditing({ ...editing, department: e.target.value })}
                    placeholder="បង្រៀន"
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">ឆ្នាំសិក្សា (AcademicYear)</span>
                  <input
                    value={editing.academicYear}
                    onChange={(e) => setEditing({ ...editing, academicYear: e.target.value })}
                    placeholder="2026-2027"
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm font-mono"
                  />
                </label>
              </div>

              {/* Multi-Subject & Per-Subject Teaching Classes Editor */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-[#4A2520]">
                      មុខវិជ្ជា និងថ្នាក់បង្រៀនតាមមុខវិជ្ជានីមួយៗ
                    </h3>
                    <p className="text-[11px] text-[#7A6258] tabular-nums">
                      សរុប៖ {modalSubjectCount} មុខវិជ្ជា · {modalUniqueClasses.length} ថ្នាក់ប្លែកគ្នា
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addSubjectRow}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#721821] bg-[#FDF9F2] px-3 py-1.5 text-xs font-semibold text-[#721821] hover:bg-[#721821] hover:text-white transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    បន្ថែមមុខវិជ្ជា
                  </button>
                </div>

                <div className="space-y-3">
                  {subjectAssignments.map((row, idx) => {
                    const rowCode = normalizeSubjectCode(row.subject, db.subjects);
                    const hasMatchingOption = activeSubjects.some(
                      (s) => s.code.toLowerCase() === row.subject.toLowerCase()
                    );
                    return (
                      <div
                        key={row.id}
                        className="rounded-xl border border-[#E8DAC6] bg-[#FAF6F0] p-3.5 space-y-2.5"
                      >
                        {/* Subject selector row */}
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[#721821] text-[11px] font-bold text-white shrink-0">
                            {idx + 1}
                          </span>
                          <div className="flex-1 min-w-[200px]">
                            <select
                              value={row.subject}
                              onChange={(e) => updateSubjectRow(row.id, { subject: e.target.value })}
                              className="w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-1.5 text-sm font-medium text-[#2B1512] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
                            >
                              <option value="">— ជ្រើសរើសមុខវិជ្ជា (Select Subject) —</option>
                              {row.subject && !hasMatchingOption && (
                                <option value={row.subject}>
                                  {row.subject} ({rowCode || 'custom'})
                                </option>
                              )}
                              {activeSubjects.map((s) => (
                                <option key={s.code} value={s.code}>
                                  {s.khmerName} ({s.englishName})
                                </option>
                              ))}
                            </select>
                          </div>
                          <span className="rounded-md border border-[#DFCEB8] bg-white px-2 py-1 text-[11px] font-semibold text-[#721821] tabular-nums whitespace-nowrap">
                            {row.classes.length} ថ្នាក់
                          </span>
                          {subjectAssignments.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeSubjectRow(row.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 transition-colors"
                              aria-label="Remove subject"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              លុប
                            </button>
                          )}
                        </div>

                        {/* Custom class & quick tools for this subject */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              value={row.customClass}
                              onChange={(e) =>
                                updateSubjectRow(row.id, { customClass: e.target.value })
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  addCustomClassForSubject(row.id);
                                }
                              }}
                              placeholder="បន្ថែមថ្នាក់ ឧ. 11F(CL2)"
                              className="w-44 rounded-md border border-[#E3D5C1] bg-white px-2.5 py-1 text-xs font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => addCustomClassForSubject(row.id)}
                              className="rounded-md border border-[#C9A875] bg-white px-2.5 py-1 text-xs font-semibold text-[#721821] hover:bg-[#FDF9F2]"
                            >
                              + បន្ថែម
                            </button>
                          </div>
                          <div className="flex items-center gap-3">
                            {idx > 0 && (subjectAssignments[idx - 1]?.classes.length ?? 0) > 0 && (
                              <button
                                type="button"
                                onClick={() => copyClassesFromPreviousSubject(idx)}
                                className="text-[11px] font-semibold text-[#721821] hover:underline"
                              >
                                ចម្លងថ្នាក់ពី #{idx}
                              </button>
                            )}
                            {row.classes.length > 0 && (
                              <button
                                type="button"
                                onClick={() => updateSubjectRow(row.id, { classes: [] })}
                                className="text-[11px] text-[#7A6258] hover:text-rose-700"
                              >
                                លុបទាំងអស់
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Class chips grid for THIS subject */}
                        <div className="flex flex-wrap gap-1.5 rounded-lg border border-[#E8DAC6] bg-white p-2.5 max-h-36 overflow-y-auto">
                          {allSelectableClasses.map((cc) => {
                            const active = row.classes.includes(cc);
                            return (
                              <button
                                key={`${row.id}-${cc}`}
                                type="button"
                                onClick={() => toggleClassForSubject(row.id, cc)}
                                className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                                  active
                                    ? 'border-[#721821] bg-[#721821] text-white'
                                    : 'border-[#DFCEB8] bg-[#FAF6F0] text-[#4A322A] hover:border-[#C9A875]'
                                }`}
                              >
                                {cc}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Operational fields for Account Sync & Auto-Timetable */}
              <div className="rounded-lg border border-[#E8DAC6] bg-[#FDF9F3] p-4 space-y-3">
                <p className="text-xs font-bold text-[#4A2520]">
                  ការកំណត់បន្ថែមសម្រាប់កាលវិភាគ និងគណនី (Optional)
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <label className="block sm:col-span-2">
                    <span className="text-xs font-medium text-[#6A5248]">Email (សម្រាប់ភ្ជាប់គណនី)</span>
                    <input
                      type="email"
                      value={editing.email}
                      onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-1.5 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-[#6A5248]">វេន (Shift)</span>
                    <select
                      value={editing.shift}
                      onChange={(e) => setEditing({ ...editing, shift: e.target.value as ShiftType })}
                      className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-1.5 text-sm"
                    >
                      <option value="AM">ព្រឹក (AM)</option>
                      <option value="PM">រសៀល (PM)</option>
                      <option value="BOTH">ទាំងពីរ (BOTH)</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-[#6A5248]">ម៉ោង/សប្ដាហ៍</span>
                    <input
                      type="number"
                      min={1}
                      max={34}
                      value={editing.maxWeeklyHours}
                      onChange={(e) =>
                        setEditing({ ...editing, maxWeeklyHours: Number(e.target.value) || 18 })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-1.5 text-sm font-mono"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium text-[#6A5248] mr-1">ថ្ងៃធ្វើការ:</span>
                    {DAYS_OF_WEEK.map((d) => {
                      const active = editing.workingDays.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => toggleDay(d)}
                          className={`rounded border px-2.5 py-1 text-xs font-medium ${
                            active
                              ? 'border-[#59131A] bg-[#59131A] text-white'
                              : 'border-[#DFCEB8] bg-white text-[#6A5248]'
                          }`}
                        >
                          {d}
                        </button>
                      );
                    })}
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-[#4A2520]">
                    <input
                      type="checkbox"
                      checked={editing.manualLock}
                      onChange={(e) => setEditing({ ...editing, manualLock: e.target.checked })}
                      className="h-4 w-4 accent-[#721821]"
                    />
                    Manual Lock (Timetable)
                  </label>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E8DAC6] bg-[#FAF5EC] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-[#DFCEB8] bg-white px-4 py-2 text-xs font-semibold text-[#4A2520] hover:bg-slate-50"
              >
                បោះបង់
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118]"
              >
                រក្សាទុក &amp; Sync
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Password Reset Modal */}
      {passwordModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E8DAC6] bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E8DAC6] bg-[#FAF5EC] px-5 py-4">
              <h2 className="text-base font-bold text-[#2B1512]">ប្តូរពាក្យសម្ងាត់គ្រូ</h2>
              <button
                type="button"
                onClick={() => setPasswordModalOpen(false)}
                className="text-[#7A6258] hover:text-[#2B1512]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <label className="block">
                <span className="text-xs font-semibold text-[#4A2520]">ជ្រើសរើសគ្រូបង្រៀន</span>
                <select
                  value={selectedPwTeacherId}
                  onChange={(e) => setSelectedPwTeacherId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                >
                  {db.teachers.map((t) => (
                    <option key={t.teacherId} value={t.teacherId}>
                      {t.teacherId} · {t.fullName || t.khmerName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[#4A2520]">ពាក្យសម្ងាត់ថ្មី (ទុកទទេ ឬចុច Reset ទៅ 123)</span>
                <input
                  type="password"
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  placeholder="យ៉ាងតិច 3 តួអក្សរ (លំនាំដើម: 123)"
                  className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                />
              </label>
              <p className="text-xs text-[#7A6258]">
                Username ចូលប្រើគឺជា <strong>លេខទូរស័ព្ទគ្រូ</strong>។ ពាក្យសម្ងាត់ត្រូវបានអ៊ិនគ្រីប (SHA-256 hash) មុនរក្សាទុកក្នុងផ្ទាំង Accounts នៃ Google Sheet។
              </p>
              {pwNotice && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  {pwNotice}
                </div>
              )}
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-[#E8DAC6] bg-[#FAF5EC] px-5 py-3">
              <button
                type="button"
                onClick={() => setPasswordModalOpen(false)}
                className="rounded-lg border border-[#DFCEB8] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#4A2520]"
              >
                បិទ
              </button>
              <button
                type="button"
                disabled={busy || !selectedPwTeacherId}
                onClick={async () => {
                  const teacher = db.teachers.find((t) => t.teacherId === selectedPwTeacherId);
                  if (!teacher) return;
                  const newPw = tempPassword.trim() || DEFAULT_TEACHER_PASSWORD;
                  const isDefault = newPw === DEFAULT_TEACHER_PASSWORD;
                  const hashVal = isDefault ? DEFAULT_TEACHER_PASSWORD_HASH : hashPassword(newPw);
                  const ensured = ensureAllTeachersHaveLogins(db.teachers, db.accounts, db.subjects).accounts;
                  const username = normalizePhoneUsername(teacher.phone, teacher.teacherId);
                  const nextAccounts = ensured.map((acc) =>
                    acc.teacherId === teacher.teacherId
                      ? {
                          ...acc,
                          username,
                          passwordHash: hashVal,
                          mustChangePassword: isDefault,
                        }
                      : acc
                  );
                  setBusy(true);
                  try {
                    await onSaveTeachersAndAccounts(
                      db.teachers,
                      nextAccounts,
                      `បានប្តូរពាក្យសម្ងាត់សម្រាប់ ${teacher.fullName || teacher.khmerName} (Username: ${username})`
                    );
                    setPwNotice(
                      `បានរក្សាទុកពាក្យសម្ងាត់ថ្មី (SHA-256) សម្រាប់ Username: ${username}${isDefault ? ' (Default: 123)' : ''}។`
                    );
                    setTempPassword('');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="rounded-lg bg-[#721821] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118] disabled:opacity-50"
              >
                {tempPassword.trim() ? 'រក្សាទុកពាក្យសម្ងាត់ថ្មី' : 'Reset ទៅ 123'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        details={confirmState?.details}
        confirmLabel={confirmState?.confirmLabel ?? 'បញ្ជាក់'}
        tone={confirmState?.tone ?? 'emerald'}
        busy={busy}
        onConfirm={async () => {
          if (!confirmState) return;
          setBusy(true);
          try {
            await onSaveTeachersAndAccounts(
              confirmState.nextTeachers,
              confirmState.nextAccounts,
              confirmState.toastMsg
            );
            setConfirmState(null);
            setEditing(null);
          } finally {
            setBusy(false);
          }
        }}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
