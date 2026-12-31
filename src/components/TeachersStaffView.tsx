import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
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
import { downloadSlpEdtechCsv } from '../utils/slpEdtechExport';
import {
  SLP_SPECIALTIES_1,
  SLP_STAFF_FRAMEWORKS,
  SLP_TEACHER_ROLES,
  buildSlpEdtechTeacherExport,
  normalizePhoneForSlp,
  resolveSlpRole,
  resolveSlpSpecialty1,
  resolveSlpTeacherId,
} from '../utils/slpEdtechTeacherExport';
import {
  getOfficialHrStaffRecords,
  isHrStaffCsv,
  mapHrRoleToSlpRole,
  mergeHrStaffIntoTeachers,
  parseHrStaffCsv,
} from '../utils/hrStaffSync';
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
import {
  HOMEROOM_CONFLICT_NOTES,
  OFFICIAL_HOMEROOM_ASSIGNMENTS,
  applyOfficialHomeroomSync,
  enforceOneToOneHomeroom,
  normalizeSingleHomeroomClass,
  syncClassesHomeroomFromTeachers,
} from '../utils/homeroomAssignments';
import type {
  DayOfWeek,
  GenderType,
  SchoolClass,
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

/** Convert stored M/D/YYYY (or ISO / D/M/YYYY / Excel serial) into YYYY-MM-DD for native date pickers. */
function toDateInputValue(raw: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (/^\d{4,6}$/.test(trimmed)) {
    const serial = Number(trimmed);
    if (serial > 15000 && serial < 60000) {
      const d = new Date(Math.round((serial - 25569) * 86400 * 1000));
      if (!Number.isNaN(d.getTime())) {
        return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
          d.getUTCDate()
        ).padStart(2, '0')}`;
      }
    }
  }
  const ymd = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (ymd) {
    const y = Number(ymd[1]);
    const m = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && day >= 1 && day <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  const mdy = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (mdy) {
    let month = Number(mdy[1]);
    let day = Number(mdy[2]);
    const year = Number(mdy[3]);
    if (month > 12 && day <= 12) {
      const tmp = month;
      month = day;
      day = tmp;
    }
    if (year >= 1900 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return '';
}

/** Convert YYYY-MM-DD from native date pickers back to stored M/D/YYYY format. */
function fromDateInputValue(iso: string): string {
  const m = (iso ?? '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return '';
  return `${Number(m[2])}/${Number(m[3])}/${Number(m[1])}`;
}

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
  onSaveHomeroomSync,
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
  onSaveHomeroomSync?: (
    nextTeachers: TeacherProfile[],
    nextClasses: SchoolClass[],
    message: string
  ) => Promise<void>;
}) {
  const [specFilter, setSpecFilter] = useState('');
  const [posFilter, setPosFilter] = useState('');
  const [idNameFilter, setIdNameFilter] = useState('');
  const [frameworkFilter, setFrameworkFilter] = useState('');
  const [rankFilter, setRankFilter] = useState('');
  const [degreeFilter, setDegreeFilter] = useState('');
  const [genderFilter, setGenderFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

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
    nextClasses?: SchoolClass[];
    toastMsg: string;
    clearSelection?: boolean;
  } | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [bulkDraft, setBulkDraft] = useState<{
    slpRole: string;
    staffFramework: string;
    specialty1: string;
    position: string;
    department: string;
    shift: string;
    status: string;
  }>({
    slpRole: '',
    staffFramework: '',
    specialty1: '',
    position: '',
    department: '',
    shift: '',
    status: '',
  });
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [selectedPwTeacherId, setSelectedPwTeacherId] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [pwNotice, setPwNotice] = useState<string | null>(null);
  const [slpNotice, setSlpNotice] = useState<string | null>(null);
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

  const specializationOptions = useMemo(() => {
    const existingSet = new Set<string>();
    db.teachers.forEach((t) => {
      const sp = (t.specialization ?? '').trim();
      if (sp) existingSet.add(sp);
    });
    const schoolList = Array.from(existingSet).sort((a, b) => a.localeCompare(b, 'km'));
    const officialList = SLP_SPECIALTIES_1.filter((s) => !existingSet.has(s));
    return { schoolList, officialList, allSet: new Set([...schoolList, ...officialList]) };
  }, [db.teachers]);

  const positionOptions = useMemo(() => {
    const base = [
      'បង្រៀន',
      'នាយក',
      'នាយករង',
      'លេខាធិការ',
      'គណនេយ្យ',
      'បន្ទប់ពិសោធន៍',
      'បណ្ណារក្ស',
      'ទទួលបន្ទុកយុវជន',
      'បេឡា',
      'បរិវច្ឆការី',
      'ឆ្មាំ',
      'គ្រូទទួលបន្ទុក បន្ទប់កុំព្យូទ័រ',
    ];
    const set = new Set<string>(base);
    db.teachers.forEach((t) => {
      const p = (t.position ?? '').trim();
      if (p) set.add(p);
    });
    return Array.from(set);
  }, [db.teachers]);

  const departmentOptions = useMemo(() => {
    const base = [
      'បង្រៀន',
      'រដ្ឋបាល',
      'សិក្សាធិការ',
      'បច្ចេកទេស',
      'ហិរញ្ញវត្ថុ',
      'បណ្ណាល័យ',
      'បន្ទប់ពិសោធន៍',
      'ព័ត៌មានវិទ្យា',
      'យុវជន',
      'ថែទាំ និងសន្តិសុខ',
    ];
    const set = new Set<string>(base);
    db.teachers.forEach((t) => {
      const d = (t.department ?? '').trim();
      if (d) set.add(d);
    });
    return Array.from(set);
  }, [db.teachers]);

  const mismatchSet = useMemo(() => new Set(mismatches.map((m) => m.key)), [mismatches]);

  const getEffectiveSubjectMap = (t: TeacherProfile): Record<string, string[]> => {
    const tMap = normalizeSubjectClassMap(t.subjectClassMap, db.subjects);
    if (Object.keys(tMap).length > 0) return tMap;
    const linked = findLinkedAccountsForTeacher(t, db.accounts).activeAccount;
    return normalizeSubjectClassMap(linked?.subjectClassMap, db.subjects);
  };

  const filterOptions = useMemo(() => {
    const specs = new Set<string>();
    const positions = new Set<string>();
    const ranks = new Set<string>();
    const degrees = new Set<string>();
    db.teachers.forEach((t) => {
      if (t.specialization?.trim()) specs.add(t.specialization.trim());
      if (t.position?.trim()) positions.add(t.position.trim());
      if (t.salaryRank?.trim()) ranks.add(t.salaryRank.trim());
      if (t.degree?.trim()) degrees.add(t.degree.trim());
    });
    return {
      specs: Array.from(specs).sort((a, b) => a.localeCompare(b, 'km')),
      positions: Array.from(positions).sort((a, b) => a.localeCompare(b, 'km')),
      ranks: Array.from(ranks).sort((a, b) => a.localeCompare(b, 'km')),
      degrees: Array.from(degrees).sort((a, b) => a.localeCompare(b, 'km')),
    };
  }, [db.teachers]);

  const hasActiveFilters = Boolean(
    specFilter ||
      posFilter ||
      idNameFilter ||
      frameworkFilter ||
      rankFilter ||
      degreeFilter ||
      genderFilter ||
      statusFilter
  );

  const clearAllFilters = () => {
    setSpecFilter('');
    setPosFilter('');
    setIdNameFilter('');
    setFrameworkFilter('');
    setRankFilter('');
    setDegreeFilter('');
    setGenderFilter('');
    setStatusFilter('');
  };

  const filtered = useMemo(() => {
    const nQ = idNameFilter.trim().toLowerCase();
    return db.teachers.filter((t) => {
      if (specFilter) {
        if (specFilter === '__MISSING__') {
          if (t.specialization?.trim() || t.subject?.trim()) return false;
        } else {
          const sQ = specFilter.toLowerCase();
          const effMap = getEffectiveSubjectMap(t);
          const mappedText = Object.keys(effMap)
            .map((code) => `${code} ${getSubjectLabelKm(code, db.subjects)}`)
            .join(' ');
          const hay = `${t.specialization} ${t.subject} ${t.specialty1 ?? ''} ${mappedText}`.toLowerCase();
          if (t.specialization !== specFilter && !hay.includes(sQ)) return false;
        }
      }
      if (posFilter && (t.position || 'បង្រៀន') !== posFilter) return false;
      if (frameworkFilter) {
        if (frameworkFilter === '__MISSING__') {
          if (t.staffFramework?.trim()) return false;
        } else if ((t.staffFramework ?? '').trim() !== frameworkFilter) {
          return false;
        }
      }
      if (rankFilter) {
        const r = (t.salaryRank ?? '').trim();
        if (rankFilter === '__MISSING__') {
          if (r) return false;
        } else if (rankFilter === '__GROUP_K__') {
          if (!r.startsWith('ក')) return false;
        } else if (rankFilter === '__GROUP_KH__') {
          if (!r.startsWith('ខ')) return false;
        } else if (r !== rankFilter) {
          return false;
        }
      }
      if (degreeFilter) {
        if (degreeFilter === '__MISSING__') {
          if (t.degree?.trim()) return false;
        } else if ((t.degree ?? '').trim() !== degreeFilter) {
          return false;
        }
      }
      if (genderFilter) {
        if (genderFilter === '__MISSING__') {
          if (t.gender) return false;
        } else if (t.gender !== genderFilter) {
          return false;
        }
      }
      if (statusFilter && (t.status || 'active') !== statusFilter) return false;
      if (nQ) {
        const hay = `${t.teacherId} ${t.civilServantId ?? ''} ${t.fullName} ${t.familyName} ${t.givenName} ${t.khmerName} ${t.englishName} ${t.phone} ${normalizePhoneForSlp(t.phone)} ${t.notes ?? ''}`.toLowerCase();
        if (!hay.includes(nQ)) return false;
      }
      return true;
    });
  }, [
    db.teachers,
    db.accounts,
    db.subjects,
    specFilter,
    posFilter,
    idNameFilter,
    frameworkFilter,
    rankFilter,
    degreeFilter,
    genderFilter,
    statusFilter,
  ]);

  const selectedTeachers = useMemo(
    () => db.teachers.filter((t) => selectedIds.has(t.teacherId)),
    [db.teachers, selectedIds]
  );

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((t) => selectedIds.has(t.teacherId));
  const someFilteredSelected =
    filtered.some((t) => selectedIds.has(t.teacherId)) && !allFilteredSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someFilteredSelected;
    }
  }, [someFilteredSelected]);

  const toggleSelectRow = (teacherId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(teacherId)) next.delete(teacherId);
      else next.add(teacherId);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filtered.forEach((t) => next.delete(t.teacherId));
      } else {
        filtered.forEach((t) => next.add(t.teacherId));
      }
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filtered.forEach((t) => next.add(t.teacherId));
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  const openBulkEdit = () => {
    setBulkDraft({
      slpRole: '',
      staffFramework: '',
      specialty1: '',
      position: '',
      department: '',
      shift: '',
      status: '',
    });
    setBulkEditOpen(true);
  };

  const handleBulkEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedTeachers.length === 0) return;

    const changedLabels: string[] = [];
    if (bulkDraft.slpRole) changedLabels.push(`មុខតំណែង SLP: ${bulkDraft.slpRole}`);
    if (bulkDraft.staffFramework) changedLabels.push(`ក្របខ័ណ្ឌ: ${bulkDraft.staffFramework}`);
    if (bulkDraft.specialty1) changedLabels.push(`ឯកទេសទី១: ${bulkDraft.specialty1}`);
    if (bulkDraft.position) changedLabels.push(`តួនាទី: ${bulkDraft.position}`);
    if (bulkDraft.department) changedLabels.push(`ផ្នែក: ${bulkDraft.department}`);
    if (bulkDraft.shift) changedLabels.push(`វេន: ${bulkDraft.shift}`);
    if (bulkDraft.status) {
      changedLabels.push(`ស្ថានភាព: ${formatTeacherStatusKm(bulkDraft.status as TeacherStatus)}`);
    }

    if (changedLabels.length === 0) {
      setBulkEditOpen(false);
      return;
    }

    const targetIds = new Set(selectedTeachers.map((t) => t.teacherId));
    const nextTeachers = db.teachers.map((t) => {
      if (!targetIds.has(t.teacherId)) return t;
      return {
        ...t,
        ...(bulkDraft.slpRole ? { slpRole: bulkDraft.slpRole } : {}),
        ...(bulkDraft.staffFramework ? { staffFramework: bulkDraft.staffFramework } : {}),
        ...(bulkDraft.specialty1 ? { specialty1: bulkDraft.specialty1 } : {}),
        ...(bulkDraft.position ? { position: bulkDraft.position } : {}),
        ...(bulkDraft.department ? { department: bulkDraft.department } : {}),
        ...(bulkDraft.shift ? { shift: bulkDraft.shift as ShiftType } : {}),
        ...(bulkDraft.status ? { status: bulkDraft.status as TeacherStatus } : {}),
      };
    });

    const nextAccounts = bulkDraft.status
      ? db.accounts.map((acc) => {
          if (!acc.teacherId || !targetIds.has(acc.teacherId)) return acc;
          return {
            ...acc,
            status:
              bulkDraft.status === 'inactive'
                ? ('DISABLED' as const)
                : acc.status === 'DISABLED'
                  ? ('ACTIVE' as const)
                  : acc.status,
          };
        })
      : db.accounts;

    setBulkEditOpen(false);
    setConfirmState({
      title: `កែប្រែគ្រូបង្រៀន ${selectedTeachers.length} នាក់?`,
      description: `អនុវត្តការផ្លាស់ប្តូរខាងក្រោមទៅលើគ្រូដែលបានជ្រើសរើស (${selectedTeachers.length} នាក់)។ ជួរឈរដែលទុកថា "មិនផ្លាស់ប្តូរ" នឹងរក្សាទិន្នន័យដើម។`,
      details: changedLabels,
      confirmLabel: 'រក្សាទុកការកែប្រែរួម',
      tone: 'emerald',
      nextTeachers,
      nextAccounts,
      toastMsg: `បានកែប្រែគ្រូបង្រៀនចំនួន ${selectedTeachers.length} នាក់`,
      clearSelection: true,
    });
  };

  const handleBulkDelete = () => {
    if (selectedTeachers.length === 0) return;
    const targetIds = new Set(selectedTeachers.map((t) => t.teacherId));
    const sampleNames = selectedTeachers
      .slice(0, 8)
      .map((t) => `${t.teacherId} · ${t.fullName || t.khmerName}`);
    if (selectedTeachers.length > 8) {
      sampleNames.push(`... និង ${selectedTeachers.length - 8} នាក់ទៀត`);
    }
    setConfirmState({
      title: `លុបគ្រូបង្រៀន ${selectedTeachers.length} នាក់?`,
      description: `លុបគ្រូដែលបានជ្រើសរើសចំនួន ${selectedTeachers.length} នាក់ ចេញពីផ្ទាំង Teachers នៃ Google Sheet។`,
      details: sampleNames,
      confirmLabel: `លុប (${selectedTeachers.length} នាក់)`,
      tone: 'danger',
      nextTeachers: db.teachers.filter((t) => !targetIds.has(t.teacherId)),
      nextAccounts: db.accounts,
      toastMsg: `បានលុបគ្រូបង្រៀនចំនួន ${selectedTeachers.length} នាក់`,
      clearSelection: true,
    });
  };

  const openNew = () => {
    setIsNew(true);
    setSubjectAssignments([{ id: nextDraftId(), subject: '', classes: [], customClass: '' }]);
    const maxNumeric = db.teachers.reduce((acc, t) => {
      const n = Number(t.teacherId);
      return Number.isFinite(n) && n >= 2400000 && n < 10000000 && n > acc ? n : acc;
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
      civilServantId: '',
      slpRole: 'បង្រៀនសុទ្ធសាធ',
      staffFramework: '',
      specialty1: '',
      joinDate: '',
      salaryRank: '',
      degree: '',
      notes: '',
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
      englishName: t.englishName ?? '',
      civilServantId: t.civilServantId ?? resolveSlpTeacherId(t),
      slpRole: t.slpRole || resolveSlpRole(t),
      staffFramework: t.staffFramework ?? '',
      specialty1: t.specialty1 || resolveSlpSpecialty1(t),
      joinDate: t.joinDate ?? '',
      salaryRank: t.salaryRank ?? '',
      degree: t.degree ?? '',
      notes: t.notes ?? '',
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
      `${editing.familyName.trim()} ${editing.givenName.trim()}`.trim() || editing.fullName.trim();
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
      civilServantId: (editing.civilServantId ?? '').replace(/\s+/g, '').trim(),
      slpRole: (editing.slpRole ?? '').trim(),
      staffFramework: (editing.staffFramework ?? '').trim(),
      specialty1: (editing.specialty1 ?? '').trim(),
      englishName: (editing.englishName ?? '').trim(),
      joinDate: (editing.joinDate ?? '').trim(),
      salaryRank: (editing.salaryRank ?? '').trim(),
      degree: (editing.degree ?? '').trim(),
      notes: (editing.notes ?? '').trim(),
      academicYear: editing.academicYear.trim() || db.config.activeAcademicYear,
      homeroomClass: normalizeSingleHomeroomClass(editing.homeroomClass),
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
    const rawFinalTeachers = result.teachers.map((t) =>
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

    // Enforce strict 1-to-1 homeroom assignment (auto-clear previous owner if reassigned)
    const { nextTeachers: finalTeachers, clearedTeachers } = enforceOneToOneHomeroom(
      rawFinalTeachers,
      prepared.teacherId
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
    const autoLoginUsername = normalizePhoneUsername(prepared.phone, prepared.teacherId);
    details.push(`សរុបថ្នាក់ប្លែកគ្នា: ${prepared.teachingClasses.length} ថ្នាក់`);
    details.push(
      `Username ចូលប្រើ (ស្វ័យប្រវត្តិ): ${autoLoginUsername || prepared.teacherId}${
        isNew ? ` · ពាក្យសម្ងាត់ដំបូង: ${DEFAULT_TEACHER_PASSWORD}` : ''
      }`
    );
    details.push(
      syncedLabels.length > 0
        ? `សមកាលកម្មស្វ័យប្រវត្តិ: ${syncedLabels.join(' & ')}`
        : 'មិនទាន់ភ្ជាប់គណនី (រក្សាទុកក្នុងបញ្ជីគ្រូតែប៉ុណ្ណោះ)'
    );
    details.push(
      `បន្ទុកថ្នាក់ (1-to-1): ${prepared.homeroomClass || 'គ្មាន'}`
    );
    if (clearedTeachers.length > 0) {
      details.push(
        `ដកបន្ទុកថ្នាក់ស្វ័យប្រវត្តិ (ដើម្បីរក្សា 1-to-1): ${clearedTeachers
          .map((c) => `${c.teacherName} (${c.classCode})`)
          .join(', ')}`
      );
    }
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

  const openHrMergeConfirm = (hrRecords: ReturnType<typeof parseHrStaffCsv>, sourceLabel: string) => {
    const merge = mergeHrStaffIntoTeachers(db.teachers, hrRecords, db.config.activeAcademicYear);
    const loginSync = ensureAllTeachersHaveLogins(merge.mergedTeachers, db.accounts, db.subjects);
    setConfirmState({
      title: `ធ្វើបច្ចុប្បន្នភាព និងបន្ថែមបុគ្គលិកពី HR (${hrRecords.length} នាក់)?`,
      description: `រក្សាទុកទិន្នន័យចាស់ទាំងអស់របស់គ្រូដែលមានស្រាប់ (${db.teachers.length} នាក់) ហើយបំពេញតែជួរឈរ HR/SLP ដែលខ្វះ និងបន្ថែមបុគ្គលិកថ្មីពី "${sourceLabel}"។`,
      details: [
        `ធ្វើបច្ចុប្បន្នភាពគ្រូដែលមានស្រាប់: ${merge.updatedCount} នាក់ (មិនផ្លាស់ប្តូរទិន្នន័យចាស់)`,
        `ជួសជុល/បំពេញថ្ងៃកំណើត: ${merge.fixedDobCount} នាក់`,
        `បន្ថែមគ្រូ/បុគ្គលិកថ្មី: ${merge.addedCount} នាក់`,
        `រក្សាទុកគ្រូដែលគ្មានក្នុង HR: ${merge.preservedOnlyInAppCount} នាក់`,
        `សរុបបុគ្គលិកក្រោយសមកាលកម្ម: ${merge.mergedTeachers.length} នាក់`,
      ],
      confirmLabel: 'ធ្វើបច្ចុប្បន្នភាព & រក្សាទុក',
      tone: 'emerald',
      nextTeachers: merge.mergedTeachers,
      nextAccounts: loginSync.accounts,
      toastMsg: `បានសមកាលកម្ម HR: កែប្រែ ${merge.updatedCount} នាក់, បន្ថែមថ្មី ${merge.addedCount} នាក់`,
    });
  };

  const handleCsvFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      if (isHrStaffCsv(text)) {
        const hrRecords = parseHrStaffCsv(text);
        if (hrRecords.length > 0) {
          openHrMergeConfirm(hrRecords, file.name);
          return;
        }
      }
      const parsed = parseTeachersCsv(text, db.config.activeAcademicYear);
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
      title: 'ផ្ទុកបញ្ជីគ្រូផ្លូវការ?',
      description: `បញ្ចូលទិន្នន័យគ្រូផ្លូវការ ${roster.length} នាក់ (រួមទាំងបុគ្គលិក HR) និងបង្កើតគណនីចូលប្រើស្វ័យប្រវត្តិ (Username: លេខទូរស័ព្ទ, Default Pwd: ${DEFAULT_TEACHER_PASSWORD})។`,
      details: [
        'បម្លែងថ្ងៃកំណើត Excel serial ជាទម្រង់ M/D/YYYY ស្វ័យប្រវត្តិ',
        `គណនីថ្មីត្រូវបានបង្កើត: ${loginSync.createdCount} គណនី`,
        'រក្សាទុកថ្នាក់បង្រៀនទាំងអស់ រួមទាំង 10G(CL1) និង 11F(CL2)',
      ],
      confirmLabel: 'ផ្ទុក & បង្កើតគណនី',
      tone: 'amber',
      nextTeachers: merged,
      nextAccounts: loginSync.accounts,
      toastMsg: `បានផ្ទុកគ្រូ ${roster.length} នាក់ & បង្កើតគណនី ${loginSync.createdCount} ថ្មី`,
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
            onClick={() => openHrMergeConfirm(getOfficialHrStaffRecords(), 'HR Staff List (2024–2025)')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/40 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
            title="រក្សាទុកទិន្នន័យចាស់ ហើយធ្វើបច្ចុប្បន្នភាព និងបន្ថែមបុគ្គលិកពីបញ្ជី HR (72 នាក់)"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync HR (72)
          </button>

          <button
            type="button"
            onClick={() => {
              const res = applyOfficialHomeroomSync(db.teachers, db.classes);
              const details: string[] = [
                `ផ្គូផ្គង 1-to-1 បានជោគជ័យ: ${res.matchedCount}/${OFFICIAL_HOMEROOM_ASSIGNMENTS.length} ថ្នាក់ (គ្រូ 1 នាក់ ↔ ថ្នាក់ 1)`,
                `គ្រូដែលនឹងត្រូវធ្វើបច្ចុប្បន្នភាព: ${res.updatedTeacherCount} នាក់`,
                `ថ្នាក់ដែលនឹងត្រូវធ្វើបច្ចុប្បន្នភាព: ${res.updatedClassCount} ថ្នាក់`,
              ];
              for (const conflict of HOMEROOM_CONFLICT_NOTES) {
                details.push(
                  `ចំណាំ 1-to-1: ថ្នាក់ ${conflict.classCode} ទុកទំនេរ (${conflict.teacherNameKm} រក្សាទុកលើ ${conflict.keptClassCode})`
                );
              }
              if (res.unmatchedTeachers.length > 0) {
                details.push(
                  `រកមិនឃើញឈ្មោះគ្រូ (${res.unmatchedTeachers.length}): ${res.unmatchedTeachers
                    .map((u) => `${u.teacherNameKm} (${u.classCode})`)
                    .join(', ')}`
                );
              }
              if (res.unmatchedClasses.length > 0) {
                details.push(
                  `ថ្នាក់មិនទាន់មានក្នុង DB (${res.unmatchedClasses.length}): ${res.unmatchedClasses
                    .map((u) => u.classCode)
                    .join(', ')}`
                );
              }
              setConfirmState({
                title: 'ធ្វើសមកាលកម្ម បន្ទុកថ្នាក់ (1-to-1)',
                description:
                  'ប្រព័ន្ធនឹងធ្វើបច្ចុប្បន្នភាព បន្ទុកថ្នាក់ ដោយធានាគោលការណ៍ ១ទល់នឹង១ (គ្រូ ១ នាក់ ទទួលបន្ទុកថ្នាក់បានតែ ១ ថ្នាក់ និងថ្នាក់ ១ មានគ្រូបន្ទុកតែ ១ នាក់) លើតារាង Teachers និង Classes ព្រមទាំងធ្វើសមកាលកម្មគ្រប់ផ្ទាំងទាំងអស់។',
                details,
                confirmLabel: 'រក្សាទុក និងធ្វើសមកាលកម្ម',
                tone: res.unmatchedTeachers.length > 0 ? 'amber' : 'emerald',
                nextTeachers: res.nextTeachers,
                nextAccounts: db.accounts,
                nextClasses: res.nextClasses,
                toastMsg: `បានធ្វើសមកាលកម្ម បន្ទុកថ្នាក់ 1-to-1 ចំនួន ${res.matchedCount} ថ្នាក់ (ថ្នាក់ 9D ទុកទំនេរ)`,
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-600/40 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0"
            title="ធ្វើសមកាលកម្មបន្ទុកថ្នាក់ 1-to-1 ចំនួន 32 ថ្នាក់ (9D ទុកទំនេរ)"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync បន្ទុកថ្នាក់ ({OFFICIAL_HOMEROOM_ASSIGNMENTS.length})
          </button>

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
            disabled={filtered.length === 0}
            onClick={() => {
              const res = buildSlpEdtechTeacherExport(filtered, { statusFilter: 'ALL' });
              if (res.dataRows.length === 0) {
                setSlpNotice('គ្មានទិន្នន័យគ្រូសម្រាប់នាំចេញ SLP CSV ទេ');
                return;
              }
              downloadSlpEdtechCsv(
                `SATKHS_SLP_EdTech_Teachers_${db.config.activeAcademicYear}.csv`,
                res.rows
              );
              setSlpNotice(
                `បាននាំចេញគ្រូ ${res.dataRows.length} នាក់ តាមទម្រង់ SLP EdTech CSV${
                  res.missingFrameworkCount > 0
                    ? ` — ខ្វះក្របខ័ណ្ឌ * ចំនួន ${res.missingFrameworkCount} នាក់`
                    : ''
                }`
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#721821]/40 bg-[#FAF1F2] px-3 py-2 text-xs font-semibold text-[#721821] hover:bg-[#F3E2E4] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            title="នាំចេញគ្រូតាមទម្រង់គំរូ MoEYS SLP EdTech CSV"
          >
            <Download className="h-3.5 w-3.5" />
            SLP CSV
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

      {slpNotice && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-[#721821]/20 bg-[#FAF1F2] px-3.5 py-2 text-xs font-medium text-[#59131A]">
          <span>{slpNotice}</span>
          <button
            type="button"
            onClick={() => setSlpNotice(null)}
            className="rounded p-0.5 text-[#721821] hover:bg-[#F3E2E4]"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Expanded Filter Card with Dropdown Criteria for Teaching, HR & SLP */}
      <div className="rounded-xl border border-[#E8DAC6] bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#4A2520]">
              អត្តលេខ / ឈ្មោះ / ទូរស័ព្ទ
            </span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#9A8276]" />
              <input
                type="text"
                value={idNameFilter}
                onChange={(e) => setIdNameFilter(e.target.value)}
                placeholder="ឧ. 2400002, 1882100251, ឈ្មោះ..."
                className="w-full rounded-lg border border-[#E3D5C1] bg-white pl-9 pr-3 py-2 text-xs sm:text-sm text-[#2B1512] placeholder:text-[#A8968B] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
              />
            </div>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#4A2520]">
              ឯកទេស (Specialization)
            </span>
            <select
              value={specFilter}
              onChange={(e) => setSpecFilter(e.target.value)}
              className="w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-xs sm:text-sm text-[#2B1512] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
            >
              <option value="">ទាំងអស់ (All)</option>
              <option value="__MISSING__">មិនទាន់មានឯកទេស</option>
              {filterOptions.specs.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#4A2520]">
              តួនាទី (Position)
            </span>
            <select
              value={posFilter}
              onChange={(e) => setPosFilter(e.target.value)}
              className="w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-xs sm:text-sm text-[#2B1512] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
            >
              <option value="">ទាំងអស់ (All)</option>
              {filterOptions.positions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#4A2520]">
              ក្របខ័ណ្ឌ (Staff framework)
            </span>
            <select
              value={frameworkFilter}
              onChange={(e) => setFrameworkFilter(e.target.value)}
              className="w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-xs sm:text-sm text-[#2B1512] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
            >
              <option value="">ទាំងអស់ (All)</option>
              <option value="__MISSING__">ខ្វះក្របខ័ណ្ឌ * (Missing)</option>
              {SLP_STAFF_FRAMEWORKS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 items-end">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#4A2520]">
              កាំប្រាក់ (Salary rank)
            </span>
            <select
              value={rankFilter}
              onChange={(e) => setRankFilter(e.target.value)}
              className="w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-xs sm:text-sm text-[#2B1512] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
            >
              <option value="">ទាំងអស់ (All)</option>
              <option value="__GROUP_K__">ក.* (ទាំងអស់)</option>
              <option value="__GROUP_KH__">ខ.* (ទាំងអស់)</option>
              <option value="__MISSING__">មិនទាន់មានកាំប្រាក់</option>
              {filterOptions.ranks.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#4A2520]">
              សញ្ញាប័ត្រ (Degree)
            </span>
            <select
              value={degreeFilter}
              onChange={(e) => setDegreeFilter(e.target.value)}
              className="w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-xs sm:text-sm text-[#2B1512] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
            >
              <option value="">ទាំងអស់ (All)</option>
              <option value="__MISSING__">មិនទាន់មានសញ្ញាប័ត្រ</option>
              {filterOptions.degrees.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#4A2520]">
              ភេទ (Gender)
            </span>
            <select
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value)}
              className="w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-xs sm:text-sm text-[#2B1512] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
            >
              <option value="">ទាំងអស់ (All)</option>
              <option value="M">ប្រុស</option>
              <option value="F">ស្រី</option>
              <option value="__MISSING__">មិនបញ្ជាក់</option>
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#4A2520]">
              ស្ថានភាព (Status)
            </span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-xs sm:text-sm text-[#2B1512] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
            >
              <option value="">ទាំងអស់ (All)</option>
              <option value="active">កំពុងបង្រៀន</option>
              <option value="inactive">ផ្អាក/ឈប់</option>
            </select>
          </label>

          <button
            type="button"
            disabled={!hasActiveFilters}
            onClick={clearAllFilters}
            className="inline-flex h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-[#FAF5EC] px-3 text-xs font-semibold text-[#4A2520] hover:bg-[#F2E9DA] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <X className="h-3.5 w-3.5" />
            សម្អាតតម្រង
          </button>
        </div>
      </div>

      {/* Multi-Select Bulk Action Toolbar */}
      {selectedTeachers.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#721821]/25 bg-[#FAF1E4] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#4A2520]">
            <span className="inline-flex items-center rounded-md bg-[#721821] px-2.5 py-1 text-white">
              បានជ្រើសរើស {selectedTeachers.length} នាក់
            </span>
            {!allFilteredSelected && filtered.length > 0 && (
              <button
                type="button"
                onClick={selectAllFiltered}
                className="text-xs font-semibold text-[#721821] underline-offset-2 hover:underline"
              >
                ជ្រើសរើសទាំងអស់ ({filtered.length})
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selectedTeachers.length === 1 && (
              <button
                type="button"
                onClick={() => openEdit(selectedTeachers[0])}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#721821] bg-white px-3 py-1.5 text-xs font-semibold text-[#721821] hover:bg-[#FDF5F5] transition-colors"
              >
                <Pencil className="h-3.5 w-3.5" />
                កែប្រែ
              </button>
            )}
            <button
              type="button"
              onClick={openBulkEdit}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118] transition-colors"
            >
              <Pencil className="h-3.5 w-3.5" />
              កែប្រែរួម ({selectedTeachers.length})
            </button>
            <button
              type="button"
              onClick={handleBulkDelete}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
              លុប ({selectedTeachers.length})
            </button>
            <button
              type="button"
              onClick={clearSelection}
              className="inline-flex items-center gap-1 rounded-lg border border-[#DFCEB8] bg-white px-3 py-1.5 text-xs font-semibold text-[#6A5248] hover:bg-[#F5ECE0] transition-colors"
            >
              <X className="h-3.5 w-3.5" />
              បោះបង់
            </button>
          </div>
        </div>
      )}

      {/* Updated Teachers & Staff Table with Full HR & SLP EdTech Columns */}
      <div className="rounded-xl border border-[#E8DAC6] bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E8DAC6] bg-[#FAF5EC] text-[#4A2520] font-semibold">
                <th className="sticky left-0 z-20 w-10 bg-[#FAF5EC] px-3 py-3 text-center border-r border-[#EFE4D4]">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={toggleSelectAllFiltered}
                    aria-label="Select all visible teachers"
                    className="h-4 w-4 rounded border-[#DFCEB8] accent-[#721821] cursor-pointer align-middle"
                  />
                </th>
                <th className="px-3.5 py-3 whitespace-nowrap">អត្តលេខ</th>
                <th className="px-3 py-3 whitespace-nowrap">អត្តលេខមន្ត្រី</th>
                <th className="px-3 py-3 whitespace-nowrap">គោត្តនាម / ឡាតាំង</th>
                <th className="px-2.5 py-3 whitespace-nowrap">ភេទ</th>
                <th className="px-3 py-3 whitespace-nowrap">ថ្ងៃកំណើត</th>
                <th className="px-3 py-3 whitespace-nowrap">ថ្ងៃចូលបម្រើ</th>
                <th className="px-3 py-3 min-w-[165px]">ឯកទេស / មុខវិជ្ជា</th>
                <th className="px-3 py-3 whitespace-nowrap">តួនាទី</th>
                <th className="px-3 py-3 whitespace-nowrap">ក្របខ័ណ្ឌ / កាំប្រាក់</th>
                <th className="px-3 py-3 whitespace-nowrap">សញ្ញាប័ត្រ</th>
                <th className="px-3 py-3 whitespace-nowrap">ទូរស័ព្ទ</th>
                <th className="px-3 py-3 whitespace-nowrap">បន្ទុកថ្នាក់</th>
                <th className="px-3 py-3 min-w-[185px]">ថ្នាក់បង្រៀន</th>
                <th className="px-3 py-3 whitespace-nowrap">ស្ថានភាព</th>
                <th className="sticky right-0 z-20 bg-[#FAF5EC] px-3 py-3 text-right whitespace-nowrap border-l border-[#E8DAC6] shadow-[-6px_0_10px_-6px_rgba(43,21,18,0.12)]">
                  សកម្មភាព
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0E6D8]">
              {filtered.map((t) => {
                const displayName = t.fullName || t.khmerName || `${t.familyName} ${t.givenName}`.trim();
                const isMismatched = mismatchSet.has(t.teacherId);
                const isSelected = selectedIds.has(t.teacherId);
                const visibleClasses = t.teachingClasses.slice(0, 6);
                const remainingCount = t.teachingClasses.length - visibleClasses.length;
                const formattedPhone = normalizePhoneForSlp(t.phone);
                const resolvedRole = t.slpRole || resolveSlpRole(t);
                const resolvedSpecialty = t.specialty1 || resolveSlpSpecialty1(t);
                const stickyCellBg = isSelected
                  ? 'bg-[#FAF1E4] group-hover:bg-[#F5E8D5]'
                  : isMismatched
                    ? 'bg-[#FFFBF0] group-hover:bg-[#FDF6E3]'
                    : 'bg-white group-hover:bg-[#FDF9F3]';
                return (
                  <tr
                    key={t.teacherId}
                    className={`group transition-colors ${
                      isSelected
                        ? 'bg-[#FAF1E4] hover:bg-[#F5E8D5]'
                        : isMismatched
                          ? 'bg-[#FFFBF0] hover:bg-[#FDF6E3]'
                          : 'bg-white hover:bg-[#FDF9F3]'
                    }`}
                  >
                    <td
                      className={`sticky left-0 z-10 w-10 px-3 py-3 text-center border-r border-[#F0E6D8] transition-colors ${stickyCellBg}`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectRow(t.teacherId)}
                        aria-label={`Select ${displayName}`}
                        className="h-4 w-4 rounded border-[#DFCEB8] accent-[#721821] cursor-pointer align-middle"
                      />
                    </td>

                    <td className="px-3.5 py-3 font-mono font-bold text-[#721821] whitespace-nowrap">
                      {t.teacherId}
                    </td>

                    <td className="px-3 py-3 font-mono text-[11px] text-[#4A322A] tabular-nums whitespace-nowrap">
                      {t.civilServantId || <span className="text-[#B8A89C]">—</span>}
                    </td>

                    <td className="px-3 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#2B1512]">
                        {displayName}
                        {t.manualLock && (
                          <span title="Manual Lock (Timetable)">
                            <Lock className="h-3.5 w-3.5 text-amber-600" />
                          </span>
                        )}
                      </span>
                      {t.englishName && (
                        <span className="block text-[10px] font-medium uppercase tracking-wide text-[#8C7468]">
                          {t.englishName}
                        </span>
                      )}
                      {isMismatched && (
                        <span className="block text-[10px] font-medium text-amber-700">
                          មិនទាន់សមកាលកម្ម
                        </span>
                      )}
                    </td>

                    <td className="px-2.5 py-3 text-[#4A322A] whitespace-nowrap">
                      {formatTeacherGenderKm(t.gender) || <span className="text-[#B8A89C]">—</span>}
                    </td>

                    <td className="px-3 py-3 text-[#5A423A] tabular-nums whitespace-nowrap">
                      {t.dob || <span className="text-[#B8A89C]">—</span>}
                    </td>

                    <td className="px-3 py-3 text-[#5A423A] tabular-nums whitespace-nowrap">
                      {t.joinDate || <span className="text-[#B8A89C]">—</span>}
                    </td>

                    <td className="px-3 py-3">
                      <p className="font-semibold text-[#2B1512] leading-snug">
                        {t.specialization || t.subject || resolvedSpecialty || '—'}
                      </p>
                      {(t.subject && t.subject !== t.specialization) ||
                      (resolvedSpecialty && resolvedSpecialty !== t.specialization && resolvedSpecialty !== t.subject) ? (
                        <p className="mt-0.5 text-[11px] text-[#8C7468] leading-snug">
                          {t.subject && t.subject !== t.specialization ? t.subject : resolvedSpecialty}
                        </p>
                      ) : null}
                    </td>

                    <td className="px-3 py-3 whitespace-nowrap">
                      <p className="font-semibold text-[#2B1512] leading-snug">
                        {t.position || 'បង្រៀន'}
                      </p>
                      <p className="mt-0.5 text-[10px] text-[#8C7468] leading-snug">
                        {resolvedRole ? resolvedRole : t.position === 'បន្ទប់ពិសោធន៍' ? (
                          <span className="text-amber-700">ខ្វះមុខតំណែង SLP</span>
                        ) : (
                          t.department || 'បង្រៀន'
                        )}
                      </p>
                    </td>

                    <td className="px-3 py-3 whitespace-nowrap">
                      {t.staffFramework ? (
                        <p className="font-medium text-[#2B1512] leading-snug">
                          {t.staffFramework}
                        </p>
                      ) : t.status !== 'inactive' ? (
                        <p className="text-[11px] font-medium text-amber-700 leading-snug">
                          ខ្វះក្របខ័ណ្ឌ *
                        </p>
                      ) : (
                        <p className="text-[#B8A89C]">—</p>
                      )}
                      {t.salaryRank && (
                        <p className="mt-0.5 text-[11px] font-semibold text-[#721821] leading-snug">
                          {t.salaryRank}
                        </p>
                      )}
                    </td>

                    <td className="px-3 py-3 whitespace-nowrap">
                      <p className="text-[#4A322A] leading-snug">
                        {t.degree || <span className="text-[#B8A89C]">—</span>}
                      </p>
                      {t.notes && (
                        <p className="mt-0.5 text-[10px] font-medium text-[#7A6258] leading-snug">
                          {t.notes}
                        </p>
                      )}
                    </td>

                    <td className="px-3 py-3 font-mono text-[11px] text-[#4A322A] tabular-nums whitespace-nowrap">
                      {formattedPhone || <span className="text-[#B8A89C]">—</span>}
                    </td>

                    <td className="px-3 py-3 whitespace-nowrap">
                      {(() => {
                        const hr = normalizeSingleHomeroomClass(t.homeroomClass);
                        if (!hr) {
                          return <span className="text-[#B8A89C]">—</span>;
                        }
                        return (
                          <span className="inline-flex items-center rounded-md border border-sky-300 bg-sky-50 px-2 py-0.5 font-mono text-[11px] font-bold text-sky-900">
                            {hr}
                          </span>
                        );
                      })()}
                    </td>

                    <td className="px-3 py-3">
                      {(() => {
                        const effMap = getEffectiveSubjectMap(t);
                        const effKeys = Object.keys(effMap);
                        const isMulti = effKeys.length > 1;
                        if (isMulti) {
                          return (
                            <div className="space-y-1.5 max-w-[240px]">
                              {effKeys.map((code) => {
                                const cls = effMap[code] ?? [];
                                const shown = cls.slice(0, 4);
                                const rest = cls.length - shown.length;
                                return (
                                  <div key={code} className="flex flex-wrap items-center gap-1">
                                    <span className="text-[10px] font-semibold text-[#721821] mr-0.5 whitespace-nowrap">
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
                          <div className="flex flex-wrap gap-1 max-w-[210px]">
                            {visibleClasses.map((cc) => (
                              <span
                                key={cc}
                                className="inline-flex items-center rounded border border-[#E5D7C3] bg-[#FAF6F0] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#5A3832]"
                              >
                                {cc}
                              </span>
                            ))}
                            {remainingCount > 0 && (
                              <span
                                title={t.teachingClasses.slice(6).join(', ')}
                                className="inline-flex items-center rounded border border-[#DFCEB8] bg-[#F3EAD9] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#721821]"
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

                    <td className="px-3 py-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-bold leading-tight ${
                          t.status === 'inactive' ? 'text-slate-500' : 'text-[#721821]'
                        }`}
                      >
                        {formatTeacherStatusKm(t.status || 'active')}
                      </span>
                    </td>

                    <td
                      className={`sticky right-0 z-10 px-3 py-3 text-right whitespace-nowrap border-l border-[#E8DAC6] shadow-[-6px_0_10px_-6px_rgba(43,21,18,0.12)] transition-colors ${stickyCellBg}`}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(t)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#DFCEB8] bg-white px-2 py-1 text-[11px] font-semibold text-[#721821] hover:border-[#721821]/40 hover:bg-[#FAF1E4] transition-colors"
                          aria-label={`Edit ${displayName}`}
                        >
                          <Pencil className="h-3 w-3" />
                          <span>កែប្រែ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(t)}
                          className="rounded-md p-1.5 text-[#7A6258] hover:bg-rose-50 hover:text-rose-700 transition-colors"
                          aria-label={`Delete ${displayName}`}
                          title="លុប"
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
                  <td colSpan={16} className="px-4 py-12 text-center text-sm text-[#7A6258]">
                    <p>រកមិនឃើញទិន្នន័យគ្រូបង្រៀនទេ។</p>
                    {db.teachers.length === 0 && (
                      <button
                        type="button"
                        onClick={handleLoadOfficial54}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118]"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        ផ្ទុកបញ្ជីគ្រូផ្លូវការ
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
              {/* Row 1: Auto ID, FamilyName, GivenName (FullName auto-merged on save) */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">
                    អត្តលេខ (TeacherID{isNew ? ' · ស្វ័យប្រវត្តិ' : ''})
                  </span>
                  <input
                    required
                    disabled
                    readOnly
                    value={editing.teacherId}
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-[#FAF5EC] px-3 py-2 text-sm font-mono font-semibold text-[#721821]"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">
                    គោត្តនាម (FamilyName) <span className="text-[#721821]">*</span>
                  </span>
                  <input
                    required
                    value={editing.familyName}
                    onChange={(e) => {
                      const fam = e.target.value;
                      const merged = `${fam.trim()} ${editing.givenName.trim()}`.trim();
                      setEditing({
                        ...editing,
                        familyName: fam,
                        fullName: merged,
                        khmerName: merged,
                      });
                    }}
                    placeholder="ឧ. សុខ"
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">
                    នាម (GivenName) <span className="text-[#721821]">*</span>
                  </span>
                  <input
                    required
                    value={editing.givenName}
                    onChange={(e) => {
                      const giv = e.target.value;
                      const merged = `${editing.familyName.trim()} ${giv.trim()}`.trim();
                      setEditing({
                        ...editing,
                        givenName: giv,
                        fullName: merged,
                        khmerName: merged,
                      });
                    }}
                    placeholder="ឧ. វណ្ណា"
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
                  <div className="mt-1 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={editing.dob}
                      onChange={(e) => setEditing({ ...editing, dob: e.target.value })}
                      placeholder="8/3/1988"
                      className="w-full min-w-0 rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm font-mono"
                    />
                    <div className="relative shrink-0">
                      <input
                        type="date"
                        value={toDateInputValue(editing.dob)}
                        onChange={(e) => {
                          const formatted = fromDateInputValue(e.target.value);
                          if (formatted) setEditing({ ...editing, dob: formatted });
                        }}
                        aria-label="Pick date of birth"
                        title="ជ្រើសរើសថ្ងៃខែឆ្នាំកំណើត"
                        className="h-[40px] w-[40px] cursor-pointer rounded-lg border border-[#E3D5C1] bg-[#FAF5EC] text-transparent hover:border-[#721821]/40 focus:border-[#721821] focus:outline-none [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0"
                      />
                      <Calendar className="pointer-events-none absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 text-[#721821]" />
                    </div>
                  </div>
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
                <select
                  value={editing.specialization}
                  onChange={(e) => {
                    const nextSpec = e.target.value;
                    const mappedSlp = resolveSlpSpecialty1({
                      ...editing,
                      specialization: nextSpec,
                      specialty1: '',
                    });
                    setEditing({
                      ...editing,
                      specialization: nextSpec,
                      specialty1: editing.specialty1?.trim() ? editing.specialty1 : mappedSlp,
                    });
                  }}
                  className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm text-[#2B1512]"
                >
                  <option value="">— ជ្រើសរើសឯកទេស —</option>
                  {editing.specialization &&
                    !specializationOptions.allSet.has(editing.specialization) && (
                      <option value={editing.specialization}>{editing.specialization}</option>
                    )}
                  {specializationOptions.schoolList.length > 0 && (
                    <optgroup label="ឯកទេសប្រើក្នុងសាលា">
                      {specializationOptions.schoolList.map((opt) => (
                        <option key={`sch-${opt}`} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="បញ្ជីជម្រើសផ្លូវការ MoEYS SLP">
                    {specializationOptions.officialList.map((opt) => (
                      <option key={`slp-${opt}`} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">តួនាទី (Position)</span>
                  <select
                    value={editing.position}
                    onChange={(e) => {
                      const nextPos = e.target.value;
                      const prevAutoSlp = mapHrRoleToSlpRole(editing.position);
                      const nextAutoSlp = mapHrRoleToSlpRole(nextPos);
                      const shouldSyncSlp =
                        !editing.slpRole?.trim() || editing.slpRole === prevAutoSlp;
                      setEditing({
                        ...editing,
                        position: nextPos,
                        slpRole: shouldSyncSlp ? nextAutoSlp : editing.slpRole,
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm text-[#2B1512]"
                  >
                    <option value="">— ជ្រើសរើសតួនាទី —</option>
                    {editing.position && !positionOptions.includes(editing.position) && (
                      <option value={editing.position}>{editing.position}</option>
                    )}
                    {positionOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">ផ្នែក (Department)</span>
                  <select
                    value={editing.department}
                    onChange={(e) => setEditing({ ...editing, department: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm text-[#2B1512]"
                  >
                    <option value="">— ជ្រើសរើសផ្នែក —</option>
                    {editing.department && !departmentOptions.includes(editing.department) && (
                      <option value={editing.department}>{editing.department}</option>
                    )}
                    {departmentOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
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

              {/* MoEYS SLP EdTech Official Teacher Fields */}
              <div className="rounded-xl border border-[#721821]/20 bg-[#FDF9F3] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-[#59131A]">
                    ព័ត៌មាន MoEYS SLP EdTech (បញ្ជីជម្រើសផ្លូវការ)
                  </h3>
                  <span className="text-[11px] text-[#7A6258]">
                    * ចាំបាច់សម្រាប់នាំចេញ SLP
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-xs font-semibold text-[#4A2520]">
                      អត្តលេខមន្ត្រីរាជការ (Teacher ID · 10 ខ្ទង់)
                    </span>
                    <input
                      value={editing.civilServantId ?? ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          civilServantId: e.target.value.replace(/[^\d]/g, '').slice(0, 10),
                        })
                      }
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="ឧ. 1680800609 (ទុកទទេបាន)"
                      className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[#4A2520]">
                      មុខតំណែង (Role)
                    </span>
                    <select
                      value={editing.slpRole ?? ''}
                      onChange={(e) => setEditing({ ...editing, slpRole: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm text-[#2B1512]"
                    >
                      <option value="">— ជ្រើសរើស —</option>
                      {editing.slpRole && !SLP_TEACHER_ROLES.includes(editing.slpRole) && (
                        <option value={editing.slpRole}>{editing.slpRole}</option>
                      )}
                      {SLP_TEACHER_ROLES.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[#4A2520]">
                      ក្របខ័ណ្ឌ (Staff framework) <span className="text-[#721821]">*</span>
                    </span>
                    <select
                      value={editing.staffFramework ?? ''}
                      onChange={(e) => setEditing({ ...editing, staffFramework: e.target.value })}
                      className={`mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-[#2B1512] ${
                        !editing.staffFramework ? 'border-amber-400' : 'border-[#E3D5C1]'
                      }`}
                    >
                      <option value="">— ជ្រើសរើសក្របខ័ណ្ឌ —</option>
                      {editing.staffFramework &&
                        !SLP_STAFF_FRAMEWORKS.includes(editing.staffFramework) && (
                          <option value={editing.staffFramework}>{editing.staffFramework}</option>
                        )}
                      {SLP_STAFF_FRAMEWORKS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[#4A2520]">
                      ឯកទេសទី១ (Specialty 1)
                    </span>
                    <select
                      value={editing.specialty1 ?? ''}
                      onChange={(e) => setEditing({ ...editing, specialty1: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm text-[#2B1512]"
                    >
                      <option value="">— ជ្រើសរើសឯកទេស —</option>
                      {editing.specialty1 && !SLP_SPECIALTIES_1.includes(editing.specialty1) && (
                        <option value={editing.specialty1}>{editing.specialty1}</option>
                      )}
                      {SLP_SPECIALTIES_1.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* HR Civil Servant Personnel Columns */}
                <div className="grid grid-cols-1 gap-3 border-t border-[#E8DAC6] pt-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="block">
                    <span className="text-xs font-semibold text-[#4A2520]">
                      ឈ្មោះអក្សរឡាតាំង (EnglishName)
                    </span>
                    <input
                      value={editing.englishName ?? ''}
                      onChange={(e) => setEditing({ ...editing, englishName: e.target.value })}
                      placeholder="ឧ. SOK VANNA"
                      className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[#4A2520]">
                      ថ្ងៃចូលបម្រើការងារ (JoinDate)
                    </span>
                    <div className="mt-1 flex items-center gap-1.5">
                      <input
                        type="text"
                        value={editing.joinDate ?? ''}
                        onChange={(e) => setEditing({ ...editing, joinDate: e.target.value })}
                        placeholder="ឧ. 10/1/2006"
                        className="w-full min-w-0 rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm font-mono"
                      />
                      <div className="relative shrink-0">
                        <input
                          type="date"
                          value={toDateInputValue(editing.joinDate ?? '')}
                          onChange={(e) => {
                            const formatted = fromDateInputValue(e.target.value);
                            if (formatted) setEditing({ ...editing, joinDate: formatted });
                          }}
                          aria-label="Pick join date"
                          title="ជ្រើសរើសថ្ងៃចូលបម្រើការងារ"
                          className="h-[40px] w-[40px] cursor-pointer rounded-lg border border-[#E3D5C1] bg-[#FAF5EC] text-transparent hover:border-[#721821]/40 focus:border-[#721821] focus:outline-none [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0"
                        />
                        <Calendar className="pointer-events-none absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 text-[#721821]" />
                      </div>
                    </div>
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[#4A2520]">
                      កាំប្រាក់ (SalaryRank)
                    </span>
                    <input
                      value={editing.salaryRank ?? ''}
                      onChange={(e) => setEditing({ ...editing, salaryRank: e.target.value })}
                      placeholder="ឧ. ក.៣.១ ឬ ខ.២.២"
                      className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block sm:col-span-2 lg:col-span-2">
                    <span className="text-xs font-semibold text-[#4A2520]">
                      សញ្ញាប័ត្រ (Degree)
                    </span>
                    <input
                      value={editing.degree ?? ''}
                      onChange={(e) => setEditing({ ...editing, degree: e.target.value })}
                      placeholder="ឧ. បរិញ្ញាបត្រជាន់ខ្ពស់, បរិញ្ញាបត្រ, មធ្យម ទុតិយភូមិ"
                      className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[#4A2520]">
                      ផ្សេងៗ (Notes)
                    </span>
                    <input
                      value={editing.notes ?? ''}
                      onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                      placeholder="ឧ. រៀនបន្តរ"
                      className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                    />
                  </label>
                </div>

                {/* Homeroom Class (បន្ទុកថ្នាក់) — strict 1-to-1 single select */}
                <label className="block rounded-lg border border-sky-200 bg-sky-50/60 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-sky-950">
                      បន្ទុកថ្នាក់ (Homeroom Class · 1-to-1)
                    </span>
                    <span className="text-[11px] font-medium text-sky-800">
                      គ្រូ ១ នាក់ ↔ ថ្នាក់ ១
                    </span>
                  </div>
                  <select
                    value={normalizeSingleHomeroomClass(editing.homeroomClass)}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        homeroomClass: normalizeSingleHomeroomClass(e.target.value),
                      })
                    }
                    className="mt-2 w-full rounded-lg border border-sky-200 bg-white px-3 py-2 text-sm text-[#2B1512] focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/15"
                  >
                    <option value="">— គ្មាន —</option>
                    {allSelectableClasses.map((cc) => {
                      const upper = cc.toUpperCase();
                      const base = upper.replace(/\(CL\d+\)$/i, '');
                      const owner = db.teachers.find((t) => {
                        if (t.teacherId === editing.teacherId) return false;
                        const hr = normalizeSingleHomeroomClass(t.homeroomClass);
                        return hr === upper || hr.replace(/\(CL\d+\)$/i, '') === base;
                      });
                      return (
                        <option key={`hr-${cc}`} value={upper}>
                          {cc}
                          {owner ? ` (បច្ចុប្បន្ន៖ ${owner.fullName || owner.khmerName})` : ''}
                        </option>
                      );
                    })}
                  </select>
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
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="block sm:col-span-2">
                    <span className="text-xs font-medium text-[#6A5248]">
                      Username ចូលប្រើ (ស្វ័យប្រវត្តិពីលេខទូរស័ព្ទ)
                    </span>
                    <input
                      type="text"
                      readOnly
                      value={normalizePhoneUsername(editing.phone, editing.teacherId)}
                      placeholder="បញ្ចូលលេខទូរស័ព្ទខាងលើ"
                      className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-[#F6EFE4] px-3 py-1.5 text-sm font-mono text-[#4A2520] cursor-not-allowed"
                    />
                    <span className="mt-1 block text-[11px] text-[#7A6258]">
                      {editing.phone.replace(/\D+/g, '').length >= 6
                        ? 'ទាញយកស្វ័យប្រវត្តិពីប្រអប់ទូរស័ព្ទខាងលើ'
                        : 'គ្មានលេខទូរស័ព្ទ — ប្រើអត្តលេខ (TeacherID) ជាបណ្តោះអាសន្ន'}
                    </span>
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

      {/* Bulk Edit Modal */}
      {bulkEditOpen && selectedTeachers.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleBulkEditSubmit}
            className="w-full max-w-xl rounded-xl border border-[#E8DAC6] bg-white shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-[#E8DAC6] bg-[#FAF5EC] px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-[#2B1512]">
                  កែប្រែគ្រូបង្រៀនរួម ({selectedTeachers.length} នាក់)
                </h2>
                <p className="mt-0.5 text-xs text-[#7A6258]">
                  ជ្រើសរើសតែជួរឈរដែលចង់កែប្រែ — ទុក «មិនផ្លាស់ប្តូរ» ដើម្បីរក្សាទិន្នន័យដើម
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkEditOpen(false)}
                className="text-[#7A6258] hover:text-[#2B1512]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3.5 p-5 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs font-semibold text-[#4A2520]">មុខតំណែង SLP (Role)</span>
                <select
                  value={bulkDraft.slpRole}
                  onChange={(e) => setBulkDraft({ ...bulkDraft, slpRole: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                >
                  <option value="">— មិនផ្លាស់ប្តូរ —</option>
                  {SLP_TEACHER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-[#4A2520]">ក្របខ័ណ្ឌ (Staff framework)</span>
                <select
                  value={bulkDraft.staffFramework}
                  onChange={(e) => setBulkDraft({ ...bulkDraft, staffFramework: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                >
                  <option value="">— មិនផ្លាស់ប្តូរ —</option>
                  {SLP_STAFF_FRAMEWORKS.map((fw) => (
                    <option key={fw} value={fw}>
                      {fw}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block sm:col-span-2">
                <span className="text-xs font-semibold text-[#4A2520]">ឯកទេសទី១ (Specialty 1)</span>
                <select
                  value={bulkDraft.specialty1}
                  onChange={(e) => setBulkDraft({ ...bulkDraft, specialty1: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                >
                  <option value="">— មិនផ្លាស់ប្តូរ —</option>
                  {SLP_SPECIALTIES_1.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-[#4A2520]">តួនាទី (Position)</span>
                <select
                  value={bulkDraft.position}
                  onChange={(e) => setBulkDraft({ ...bulkDraft, position: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                >
                  <option value="">— មិនផ្លាស់ប្តូរ —</option>
                  {positionOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-[#4A2520]">ផ្នែក (Department)</span>
                <select
                  value={bulkDraft.department}
                  onChange={(e) => setBulkDraft({ ...bulkDraft, department: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                >
                  <option value="">— មិនផ្លាស់ប្តូរ —</option>
                  {departmentOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-[#4A2520]">វេន (Shift)</span>
                <select
                  value={bulkDraft.shift}
                  onChange={(e) => setBulkDraft({ ...bulkDraft, shift: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                >
                  <option value="">— មិនផ្លាស់ប្តូរ —</option>
                  <option value="AM">ព្រឹក (AM)</option>
                  <option value="PM">រសៀល (PM)</option>
                  <option value="BOTH">ទាំងពីរ (BOTH)</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-[#4A2520]">ស្ថានភាព (Status)</span>
                <select
                  value={bulkDraft.status}
                  onChange={(e) => setBulkDraft({ ...bulkDraft, status: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                >
                  <option value="">— មិនផ្លាស់ប្តូរ —</option>
                  <option value="active">កំពុងបង្រៀន (active)</option>
                  <option value="inactive">ផ្អាក/ឈប់ (inactive)</option>
                </select>
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E8DAC6] bg-[#FAF5EC] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setBulkEditOpen(false)}
                className="rounded-lg border border-[#DFCEB8] bg-white px-4 py-2 text-xs font-semibold text-[#4A2520] hover:bg-slate-50"
              >
                បោះបង់
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118]"
              >
                អនុវត្តលើ {selectedTeachers.length} នាក់
              </button>
            </div>
          </form>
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
          const shouldClear = Boolean(confirmState.clearSelection);
          setBusy(true);
          try {
            if (confirmState.nextClasses && onSaveHomeroomSync) {
              await onSaveHomeroomSync(
                confirmState.nextTeachers,
                confirmState.nextClasses,
                confirmState.toastMsg
              );
            } else {
              await onSaveTeachersAndAccounts(
                confirmState.nextTeachers,
                confirmState.nextAccounts,
                confirmState.toastMsg
              );
              // Keep Classes.homeroomTeacherId synchronized whenever a teacher's homeroomClass changes
              if (onSaveHomeroomSync && !confirmState.nextClasses) {
                const { nextClasses, changedCount } = syncClassesHomeroomFromTeachers(
                  confirmState.nextTeachers,
                  db.classes
                );
                if (changedCount > 0) {
                  await onSaveHomeroomSync(
                    confirmState.nextTeachers,
                    nextClasses,
                    `${confirmState.toastMsg} (+${changedCount} ថ្នាក់)`
                  );
                }
              }
            }
            setConfirmState(null);
            setEditing(null);
            if (shouldClear) {
              setSelectedIds(new Set());
            }
          } finally {
            setBusy(false);
          }
        }}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
