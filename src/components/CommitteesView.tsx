import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  List,
  Loader2,
  Network,
  Pencil,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  Upload,
  User,
  UserPlus,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { SCHOOL_LOGO_URL, SCHOOL_NAME_KM } from '../constants/moeys';
import type {
  CmcMember,
  CmcMemberCategory,
  CmcRole,
  CmcSubViceOption,
  CommitteeMeeting,
  CommitteesStore,
  SmcMember,
  SmcMemberCategory,
  SmcRole,
} from '../types/committees';
import type { SchoolClass, SchoolDatabase } from '../types/school';
import {
  CMC_CATEGORY_LABELS_KM,
  CMC_OFFICIAL_CATEGORIES,
  CMC_OFFICIAL_ROLES,
  CMC_ROLE_LABELS_KM,
  CMC_SUB_VICE_OPTIONS,
  CMC_TEMPLATE_HEADERS,
  OFFICIAL_SMC_MEMBERS,
  SMC_CATEGORY_LABELS_KM,
  SMC_ROLE_LABELS_KM,
  SMC_TEMPLATE_HEADERS,
  buildCmcDataRows,
  buildCmcWorkbookSheets,
  buildSmcDataRows,
  buildSmcWorkbookSheets,
  exportSmcCsv,
  loadCommitteesStore,
  parseCmcCsv,
  parseSmcCsv,
  saveCommitteesStore,
  sortCmcMembers,
  sortSmcMembers,
  toKhmerDigits,
} from '../utils/committeesStorage';
import {
  buildCmcAutoGeneratePlan,
  type CmcAutoGeneratePlan,
} from '../utils/cmcAutoGenerator';
import { downloadWorkbook } from '../utils/exports';
import { findHomeroomTeacherForClass } from '../utils/homeroomAssignments';
import { exportSheetsToA4PortraitPdf } from '../utils/pdfExport';

type MainTab = 'smc' | 'cmc' | 'docs';
type SmcViewMode = 'org' | 'list';
type CmcViewMode = 'org' | 'table';
type SmcStep = 1 | 2 | 3 | 4;
type CmcStep = 1 | 2 | 3 | 4;

interface CommitteesViewProps {
  db: SchoolDatabase;
  onExportGoogleSheet?: (
    title: string,
    sheets: Array<{ name: string; rows: (string | number)[][] }>
  ) => Promise<void>;
}

const TARGET_SMC_MEETINGS = 7;
const CMC_TARGET_SLOTS = 8; // 1 Chair + 1 Honorary Chair + 2 Vice Chairs + 4 Members
const PDF_ROWS_PER_PAGE = 26;

function toDateInputValue(raw: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  const ymd = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (ymd) {
    return `${ymd[1]}-${String(Number(ymd[2])).padStart(2, '0')}-${String(Number(ymd[3])).padStart(2, '0')}`;
  }
  const mdy = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (mdy) {
    let m = Number(mdy[1]);
    let d = Number(mdy[2]);
    if (m > 12 && d <= 12) {
      const tmp = m;
      m = d;
      d = tmp;
    }
    return `${mdy[3]}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  return '';
}

function fromDateInputValue(iso: string): string {
  const m = (iso ?? '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return '';
  return `${Number(m[2])}/${Number(m[3])}/${Number(m[1])}`;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  if (items.length === 0) return [[]];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export function CommitteesView({ db, onExportGoogleSheet }: CommitteesViewProps) {
  const academicYear = db.config.activeAcademicYear || '2026-2027';
  const [store, setStore] = useState<CommitteesStore>(() =>
    loadCommitteesStore(db.spreadsheetId, academicYear)
  );

  useEffect(() => {
    setStore(loadCommitteesStore(db.spreadsheetId, academicYear));
  }, [db.spreadsheetId, academicYear]);

  const updateStore = (updater: (prev: CommitteesStore) => CommitteesStore) => {
    setStore((prev) => {
      const next = updater(prev);
      saveCommitteesStore(db.spreadsheetId, next);
      return next;
    });
  };

  const [mainTab, setMainTab] = useState<MainTab>('cmc');
  const [smcViewMode, setSmcViewMode] = useState<SmcViewMode>('org');
  const [smcStep, setSmcStep] = useState<SmcStep>(1);
  const [cmcViewMode, setCmcViewMode] = useState<CmcViewMode>('org');
  const [cmcStep, setCmcStep] = useState<CmcStep>(1);
  const [gradeFilter, setGradeFilter] = useState<'ALL' | number>('ALL');
  const [guideOpen, setGuideOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState<'sheet' | 'pdf' | null>(null);
  const [autoPlan, setAutoPlan] = useState<{
    title: string;
    plan: CmcAutoGeneratePlan;
  } | null>(null);

  // Offscreen PDF render payload
  const [pdfPayload, setPdfPayload] = useState<{
    title: string;
    subtitle: string;
    members: CmcMember[];
  } | null>(null);
  const pdfContainerRef = useRef<HTMLDivElement | null>(null);

  // SMC Member modal state
  const [smcModalOpen, setSmcModalOpen] = useState(false);
  const [editingSmcId, setEditingSmcId] = useState<string | null>(null);
  const [smcDraft, setSmcDraft] = useState<{
    role: SmcRole;
    fullName: string;
    gender: 'M' | 'F';
    category: SmcMemberCategory;
    positionTitle: string;
    phone: string;
    duties: string;
    linkedTeacherId: string;
    notes: string;
  }>({
    role: 'MEMBER',
    fullName: '',
    gender: 'M',
    category: 'PARENT',
    positionTitle: '',
    phone: '',
    duties: '',
    linkedTeacherId: '',
    notes: '',
  });

  // Meeting modal state (shared for SMC & CMC)
  const [meetingModal, setMeetingModal] = useState<{
    scope: 'SMC' | 'CMC';
    classCode?: string;
    editingId: string | null;
  } | null>(null);
  const [meetingDraft, setMeetingDraft] = useState<{
    meetingNumber: number;
    title: string;
    date: string;
    attendeesCount: string;
    femaleAttendeesCount: string;
    agenda: string;
    decisions: string;
  }>({
    meetingNumber: 1,
    title: '',
    date: '',
    attendeesCount: '',
    femaleAttendeesCount: '',
    agenda: '',
    decisions: '',
  });

  // Active class CMC modal state
  const [activeClassCode, setActiveClassCode] = useState<string | null>(null);
  const [cmcFormOpen, setCmcFormOpen] = useState(false);
  const [editingCmcId, setEditingCmcId] = useState<string | null>(null);
  const [cmcDraft, setCmcDraft] = useState<{
    role: CmcRole;
    fullName: string;
    gender: 'M' | 'F';
    category: CmcMemberCategory;
    subViceChair: CmcSubViceOption;
    phone: string;
    duties: string;
    slotOrder?: number;
    linkedTeacherId: string;
    linkedStudentId: string;
  }>({
    role: 'CHAIR',
    fullName: '',
    gender: 'M',
    category: 'TEACHER',
    subViceChair: '',
    phone: '',
    duties: '',
    linkedTeacherId: '',
    linkedStudentId: '',
  });

  const smcImportRef = useRef<HTMLInputElement | null>(null);
  const cmcImportRef = useRef<HTMLInputElement | null>(null);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 5000);
  };

  // Trigger PDF capture once offscreen DOM renders
  useEffect(() => {
    if (!pdfPayload || !pdfContainerRef.current) return;
    let cancelled = false;
    const run = async () => {
      try {
        const pageEls = Array.from(
          pdfContainerRef.current?.querySelectorAll<HTMLElement>('[data-cmc-pdf-page="true"]') ?? []
        );
        if (pageEls.length > 0 && !cancelled) {
          const safeName = pdfPayload.title.replace(/[^\p{L}\p{N}_-]+/gu, '_');
          await exportSheetsToA4PortraitPdf(pageEls, `${safeName}.pdf`);
          if (!cancelled) {
            showNotice(`បានទាញយកឯកសារ PDF (${pageEls.length} ទំព័រ)`);
          }
        }
      } catch (err) {
        if (!cancelled) {
          showNotice(err instanceof Error ? err.message : 'មិនអាចបង្កើត PDF បានទេ');
        }
      } finally {
        if (!cancelled) {
          setPdfPayload(null);
          setExportBusy(null);
        }
      }
    };
    const timer = window.setTimeout(run, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pdfPayload]);

  // Sorted classes & live maps
  const sortedClasses = useMemo(
    () =>
      [...db.classes].sort((a, b) =>
        a.classCode.localeCompare(b.classCode, undefined, { numeric: true })
      ),
    [db.classes]
  );

  const studentCountByClass = useMemo(() => {
    const map = new Map<string, number>();
    db.students.forEach((s) => {
      const code = s.classCode.trim().toUpperCase();
      map.set(code, (map.get(code) ?? 0) + 1);
    });
    return map;
  }, [db.students]);

  const teacherById = useMemo(() => new Map(db.teachers.map((t) => [t.teacherId, t])), [db.teachers]);

  const cmcMembersByClass = useMemo(() => {
    const map = new Map<string, CmcMember[]>();
    store.cmcMembers.forEach((m) => {
      const key = m.classCode.trim().toUpperCase();
      const list = map.get(key) ?? [];
      list.push(m);
      map.set(key, list);
    });
    return map;
  }, [store.cmcMembers]);

  const cmcMeetingsByClass = useMemo(() => {
    const map = new Map<string, CommitteeMeeting[]>();
    store.cmcMeetings.forEach((mt) => {
      const key = (mt.classCode ?? '').trim().toUpperCase();
      if (!key) return;
      const list = map.get(key) ?? [];
      list.push(mt);
      map.set(key, list);
    });
    return map;
  }, [store.cmcMeetings]);

  const gradeCounts = useMemo(() => {
    const counts = new Map<number, number>();
    sortedClasses.forEach((c) => {
      counts.set(c.grade, (counts.get(c.grade) ?? 0) + 1);
    });
    return Array.from(counts.entries()).sort((a, b) => a[0] - b[0]);
  }, [sortedClasses]);

  const filteredClasses = useMemo(
    () =>
      gradeFilter === 'ALL'
        ? sortedClasses
        : sortedClasses.filter((c) => c.grade === gradeFilter),
    [sortedClasses, gradeFilter]
  );

  // KPI metrics
  const smcFemaleCount = store.smcMembers.filter((m) => m.gender === 'F').length;
  const classesWithCmc = sortedClasses.filter(
    (c) => (cmcMembersByClass.get(c.classCode.toUpperCase())?.length ?? 0) > 0
  ).length;
  const missingCmcClasses = sortedClasses.filter(
    (c) => (cmcMembersByClass.get(c.classCode.toUpperCase())?.length ?? 0) === 0
  );
  const classesWithCmcMeetings = new Set(
    store.cmcMeetings.map((m) => (m.classCode ?? '').toUpperCase()).filter(Boolean)
  ).size;

  // SMC role groupings
  const honoraryChair = store.smcMembers.find((m) => m.role === 'HONORARY_CHAIR') ?? null;
  const chair = store.smcMembers.find((m) => m.role === 'CHAIR') ?? null;
  const viceChair1 = store.smcMembers.find((m) => m.role === 'VICE_CHAIR_1') ?? null;
  const viceChair2 = store.smcMembers.find((m) => m.role === 'VICE_CHAIR_2') ?? null;
  const secretary = store.smcMembers.find((m) => m.role === 'SECRETARY') ?? null;
  const generalMembers = store.smcMembers.filter((m) => m.role === 'MEMBER');

  // Auto-generate handlers
  const handlePreviewAutoGenerate = (targetClassCodes?: string[]) => {
    const plan = buildCmcAutoGeneratePlan(db, store.cmcMembers, targetClassCodes);
    setAutoPlan({
      title: targetClassCodes?.length === 1
        ? `បង្កើត គ.គ.ថ ស្វ័យប្រវត្តិសម្រាប់ថ្នាក់ ${targetClassCodes[0]}?`
        : 'បង្កើត គ.គ.ថ ស្វ័យប្រវត្តិគ្រប់ថ្នាក់ទទេ?',
      plan,
    });
  };

  const handleConfirmAutoGenerate = () => {
    if (!autoPlan) return;
    if (autoPlan.plan.newMembers.length > 0) {
      updateStore((prev) => ({
        ...prev,
        cmcMembers: [...prev.cmcMembers, ...autoPlan.plan.newMembers],
      }));
      showNotice(
        `បានបង្កើត គ.គ.ថ ស្វ័យប្រវត្តិ ${autoPlan.plan.generatedClasses.length} ថ្នាក់ (${autoPlan.plan.newMembers.length} សមាជិក)`
      );
    } else {
      showNotice('គ្មានថ្នាក់ទទេសម្រាប់បង្កើតស្វ័យប្រវត្តិទេ');
    }
    setAutoPlan(null);
  };

  // Export handlers (Excel .xlsx, Google Sheet, PDF)
  const handleExportCmcExcel = (members: CmcMember[], scopeLabel: string) => {
    const sheets = buildCmcWorkbookSheets(members, sortedClasses);
    downloadWorkbook(`សមាជិក-គគថ-${scopeLabel}-${academicYear}.xlsx`, sheets);
    showNotice(`បានទាញយក Excel (.xlsx) សមាជិក គ.គ.ថ (${members.length} នាក់) + ជម្រើស`);
  };

  const handleExportCmcGoogleSheet = async (members: CmcMember[], scopeLabel: string) => {
    if (!onExportGoogleSheet) {
      showNotice('សូមចូលគណនី Google ដើម្បីនាំចេញទៅ Google Sheet ដោយផ្ទាល់');
      return;
    }
    setExportBusy('sheet');
    try {
      const sheets = buildCmcWorkbookSheets(members, sortedClasses);
      await onExportGoogleSheet(`សមាជិក គ.គ.ថ - ${scopeLabel} (${academicYear})`, sheets);
    } finally {
      setExportBusy(null);
    }
  };

  const handleExportCmcPdf = (members: CmcMember[], scopeLabel: string, subtitle: string) => {
    setExportBusy('pdf');
    setPdfPayload({
      title: `សមាជិក-គគថ-${scopeLabel}-${academicYear}`,
      subtitle,
      members: sortCmcMembers(members),
    });
  };

  // SMC Export handlers (2-sheet Excel .xlsx & Google Sheet)
  const handleExportSmcExcel = () => {
    const sheets = buildSmcWorkbookSheets(store.smcMembers);
    downloadWorkbook(`សមាជិក-គគស-${academicYear}.xlsx`, sheets);
    showNotice(`បានទាញយក Excel (.xlsx) សមាជិក គ.គ.ស (${store.smcMembers.length} នាក់) + ជម្រើស`);
  };

  const handleExportSmcGoogleSheet = async () => {
    if (!onExportGoogleSheet) {
      showNotice('សូមចូលគណនី Google ដើម្បីនាំចេញទៅ Google Sheet ដោយផ្ទាល់');
      return;
    }
    setExportBusy('sheet');
    try {
      const sheets = buildSmcWorkbookSheets(store.smcMembers);
      await onExportGoogleSheet(`សមាជិក គ.គ.ស (${academicYear})`, sheets);
    } finally {
      setExportBusy(null);
    }
  };

  // SMC Member modal handlers
  const openSmcAdd = (role: SmcRole) => {
    setEditingSmcId(null);
    setSmcDraft({
      role,
      fullName: '',
      gender: 'M',
      category: role === 'HONORARY_CHAIR' ? 'LOCAL_AUTHORITY' : role === 'SECRETARY' ? 'TEACHER' : 'PARENT',
      positionTitle: '',
      phone: '',
      duties: '',
      linkedTeacherId: '',
      notes: '',
    });
    setSmcModalOpen(true);
  };

  const openSmcEdit = (member: SmcMember) => {
    setEditingSmcId(member.id);
    setSmcDraft({
      role: member.role,
      fullName: member.fullName,
      gender: member.gender,
      category: member.category,
      positionTitle: member.positionTitle ?? '',
      phone: member.phone ?? '',
      duties: member.duties ?? member.notes ?? '',
      linkedTeacherId: member.linkedTeacherId ?? '',
      notes: member.notes ?? '',
    });
    setSmcModalOpen(true);
  };

  const saveSmcMember = (e: React.FormEvent) => {
    e.preventDefault();
    const name = smcDraft.fullName.trim();
    if (!name) return;

    updateStore((prev) => {
      const singletonRoles: SmcRole[] = [
        'HONORARY_CHAIR',
        'CHAIR',
        'VICE_CHAIR_1',
        'VICE_CHAIR_2',
        'SECRETARY',
      ];
      const nextMember: SmcMember = {
        id: editingSmcId || `smc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: smcDraft.role,
        fullName: name,
        gender: smcDraft.gender,
        category: smcDraft.category,
        positionTitle: smcDraft.positionTitle.trim(),
        phone: smcDraft.phone.trim(),
        duties: smcDraft.duties.trim(),
        linkedTeacherId: smcDraft.linkedTeacherId || undefined,
        notes: smcDraft.notes.trim(),
      };
      let list = prev.smcMembers;
      if (editingSmcId) {
        list = list.map((m) => (m.id === editingSmcId ? nextMember : m));
      } else {
        if (singletonRoles.includes(smcDraft.role)) {
          list = list.filter((m) => m.role !== smcDraft.role);
        }
        list = [...list, nextMember];
      }
      return { ...prev, smcMembers: list };
    });

    setSmcModalOpen(false);
    showNotice(`បានរក្សាទុក ${name} ក្នុង គ.គ.ស`);
  };

  const deleteSmcMember = (id: string) => {
    updateStore((prev) => ({
      ...prev,
      smcMembers: prev.smcMembers.filter((m) => m.id !== id),
    }));
    showNotice('បានដកសមាជិកចេញពី គ.គ.ស');
  };

  // Active class CMC derived data
  const activeClassObj: SchoolClass | null = useMemo(
    () =>
      activeClassCode
        ? sortedClasses.find((c) => c.classCode.toUpperCase() === activeClassCode.toUpperCase()) ?? null
        : null,
    [activeClassCode, sortedClasses]
  );

  const activeHomeroomTeacher = useMemo(() => {
    if (!activeClassObj) return null;
    return findHomeroomTeacherForClass(activeClassObj, db.teachers);
  }, [activeClassObj, db.teachers]);

  const activeClassStudents = useMemo(() => {
    if (!activeClassCode) return [];
    const upper = activeClassCode.toUpperCase();
    return db.students
      .filter((s) => s.classCode.trim().toUpperCase() === upper)
      .sort((a, b) => (a.khmerName || a.studentId).localeCompare(b.khmerName || b.studentId, 'km'));
  }, [activeClassCode, db.students]);

  const activeClassGuardians = useMemo(() => {
    const seen = new Set<string>();
    const list: { name: string; phone: string; studentName: string }[] = [];
    for (const st of activeClassStudents) {
      const name = (st.guardianName ?? '').trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      list.push({
        name,
        phone: (st.guardianPhone || st.phone || '').trim(),
        studentName: st.khmerName || st.englishName || st.studentId,
      });
    }
    return list;
  }, [activeClassStudents]);

  const activeClassCmcMembers = useMemo(
    () =>
      activeClassCode
        ? sortCmcMembers(cmcMembersByClass.get(activeClassCode.toUpperCase()) ?? [])
        : [],
    [activeClassCode, cmcMembersByClass]
  );

  const activeClassCmcMeetings = activeClassCode
    ? cmcMeetingsByClass.get(activeClassCode.toUpperCase()) ?? []
    : [];

  // Role slot helpers for the class org chart
  const cmcChair = activeClassCmcMembers.find((m) => m.role === 'CHAIR') ?? null;
  const cmcHonorary = activeClassCmcMembers.find((m) => m.role === 'HONORARY_CHAIR') ?? null;
  const cmcVices = activeClassCmcMembers
    .filter((m) => m.role === 'VICE_CHAIR')
    .sort((a, b) => (a.slotOrder ?? 99) - (b.slotOrder ?? 99));
  const cmcSecretary = activeClassCmcMembers.find((m) => m.role === 'SECRETARY') ?? null;
  const cmcRegularMembers = activeClassCmcMembers
    .filter((m) => m.role === 'MEMBER')
    .sort((a, b) => (a.slotOrder ?? 99) - (b.slotOrder ?? 99));

  const openCmcAdd = (
    role: CmcRole,
    defaultCategory: CmcMemberCategory,
    slotOrder?: number,
    subViceChair: CmcSubViceOption = ''
  ) => {
    setEditingCmcId(null);
    const prefillTeacher = role === 'CHAIR' && activeHomeroomTeacher ? activeHomeroomTeacher : undefined;
    setCmcDraft({
      role,
      fullName: prefillTeacher ? prefillTeacher.fullName || prefillTeacher.khmerName : '',
      gender: prefillTeacher?.gender === 'F' ? 'F' : 'M',
      category: defaultCategory,
      subViceChair,
      phone: prefillTeacher?.phone ?? '',
      duties:
        role === 'CHAIR'
          ? 'ដឹកនាំ និងសម្របសម្រួលសកម្មភាព គ.គ.ថ'
          : role === 'HONORARY_CHAIR'
            ? 'ផ្តល់ប្រឹក្សា និងគាំទ្រថ្នាក់រៀន'
            : '',
      slotOrder,
      linkedTeacherId: prefillTeacher?.teacherId ?? '',
      linkedStudentId: '',
    });
    setCmcFormOpen(true);
  };

  const openCmcEdit = (m: CmcMember) => {
    setEditingCmcId(m.id);
    setCmcDraft({
      role: m.role,
      fullName: m.fullName,
      gender: m.gender,
      category: m.category,
      subViceChair: m.subViceChair ?? '',
      phone: m.phone ?? '',
      duties: m.duties ?? m.notes ?? '',
      slotOrder: m.slotOrder,
      linkedTeacherId: m.linkedTeacherId ?? '',
      linkedStudentId: m.linkedStudentId ?? '',
    });
    setCmcFormOpen(true);
  };

  const saveCmcMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClassCode) return;
    const name = cmcDraft.fullName.trim();
    if (!name) return;

    const nextMember: CmcMember = {
      id: editingCmcId || `cmc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      classCode: activeClassCode.toUpperCase(),
      role: cmcDraft.role,
      fullName: name,
      gender: cmcDraft.gender,
      category: cmcDraft.category,
      subViceChair: cmcDraft.subViceChair,
      phone: cmcDraft.phone.trim(),
      duties: cmcDraft.duties.trim(),
      slotOrder: cmcDraft.slotOrder,
      linkedTeacherId: cmcDraft.linkedTeacherId || undefined,
      linkedStudentId: cmcDraft.linkedStudentId || undefined,
    };

    updateStore((prev) => ({
      ...prev,
      cmcMembers: editingCmcId
        ? prev.cmcMembers.map((m) => (m.id === editingCmcId ? nextMember : m))
        : [...prev.cmcMembers, nextMember],
    }));

    setCmcFormOpen(false);
    showNotice(`បានរក្សាទុកសមាជិក គ.គ.ថ ថ្នាក់ ${activeClassCode}`);
  };

  const deleteCmcMember = (id: string) => {
    updateStore((prev) => ({
      ...prev,
      cmcMembers: prev.cmcMembers.filter((m) => m.id !== id),
    }));
  };

  // Meeting modal handlers
  const openAddMeeting = (scope: 'SMC' | 'CMC', classCode?: string) => {
    const existing =
      scope === 'SMC'
        ? store.smcMeetings
        : cmcMeetingsByClass.get((classCode ?? '').toUpperCase()) ?? [];
    const nextNum = existing.length + 1;
    const now = new Date();
    const todayStr = `${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()}`;
    setMeetingDraft({
      meetingNumber: nextNum,
      title:
        scope === 'SMC'
          ? `ប្រជុំ គ.គ.ស លើកទី${toKhmerDigits(nextNum)}`
          : `ប្រជុំ គ.គ.ថ ថ្នាក់ ${classCode} លើកទី${toKhmerDigits(nextNum)}`,
      date: todayStr,
      attendeesCount: '',
      femaleAttendeesCount: '',
      agenda: '',
      decisions: '',
    });
    setMeetingModal({ scope, classCode, editingId: null });
  };

  const openEditMeeting = (mt: CommitteeMeeting) => {
    setMeetingDraft({
      meetingNumber: mt.meetingNumber,
      title: mt.title,
      date: mt.date,
      attendeesCount: mt.attendeesCount ? String(mt.attendeesCount) : '',
      femaleAttendeesCount: mt.femaleAttendeesCount ? String(mt.femaleAttendeesCount) : '',
      agenda: mt.agenda,
      decisions: mt.decisions,
    });
    setMeetingModal({ scope: mt.scope, classCode: mt.classCode, editingId: mt.id });
  };

  const saveMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingModal) return;
    const entry: CommitteeMeeting = {
      id: meetingModal.editingId || `mtg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      scope: meetingModal.scope,
      classCode: meetingModal.classCode?.toUpperCase(),
      meetingNumber: Number(meetingDraft.meetingNumber) || 1,
      title: meetingDraft.title.trim() || `ប្រជុំលើកទី${toKhmerDigits(meetingDraft.meetingNumber)}`,
      date: meetingDraft.date.trim(),
      attendeesCount: Number(meetingDraft.attendeesCount) || 0,
      femaleAttendeesCount: Number(meetingDraft.femaleAttendeesCount) || 0,
      agenda: meetingDraft.agenda.trim(),
      decisions: meetingDraft.decisions.trim(),
    };

    updateStore((prev) => {
      if (meetingModal.scope === 'SMC') {
        const list = meetingModal.editingId
          ? prev.smcMeetings.map((m) => (m.id === meetingModal.editingId ? entry : m))
          : [...prev.smcMeetings, entry];
        return { ...prev, smcMeetings: list };
      }
      const list = meetingModal.editingId
        ? prev.cmcMeetings.map((m) => (m.id === meetingModal.editingId ? entry : m))
        : [...prev.cmcMeetings, entry];
      return { ...prev, cmcMeetings: list };
    });

    setMeetingModal(null);
    showNotice('បានរក្សាទុកកំណត់ហេតុប្រជុំ');
  };

  const deleteMeeting = (scope: 'SMC' | 'CMC', id: string) => {
    updateStore((prev) => ({
      ...prev,
      smcMeetings: scope === 'SMC' ? prev.smcMeetings.filter((m) => m.id !== id) : prev.smcMeetings,
      cmcMeetings: scope === 'CMC' ? prev.cmcMeetings.filter((m) => m.id !== id) : prev.cmcMeetings,
    }));
  };

  // CSV imports
  const handleSmcCsvImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const imported = parseSmcCsv(String(reader.result ?? ''));
      if (imported.length === 0) {
        showNotice('រកមិនឃើញទិន្នន័យសមាជិក គ.គ.ស ក្នុងឯកសារ CSV ទេ');
        return;
      }
      updateStore((prev) => ({ ...prev, smcMembers: [...prev.smcMembers, ...imported] }));
      showNotice(`បាននាំចូលសមាជិក គ.គ.ស ចំនួន ${imported.length} នាក់`);
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleCmcCsvImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const imported = parseCmcCsv(String(reader.result ?? ''), sortedClasses);
      if (imported.length === 0) {
        showNotice('រកមិនឃើញទិន្នន័យសមាជិក គ.គ.ថ ក្នុងឯកសារ CSV ទេ');
        return;
      }
      updateStore((prev) => ({ ...prev, cmcMembers: [...prev.cmcMembers, ...imported] }));
      showNotice(`បាននាំចូលសមាជិក គ.គ.ថ ចំនួន ${imported.length} នាក់`);
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const renderSmcOrgSlot = (
    label: string,
    role: SmcRole,
    member: SmcMember | null,
    highlight = false
  ) => {
    if (member) {
      return (
        <div
          className={`w-full max-w-[230px] rounded-xl border bg-white p-3.5 text-center transition-colors hover:border-[#721821]/50 ${
            highlight ? 'border-[#721821]/45' : 'border-[#DFCEB8]'
          }`}
        >
          <p className="text-[11px] font-semibold text-[#721821]">{label}</p>
          <p className="mt-1 text-sm font-bold text-[#2B1512]">{member.fullName}</p>
          <p className="mt-0.5 text-[11px] text-[#7A6258]">
            {SMC_CATEGORY_LABELS_KM[member.category]} · {member.gender === 'F' ? 'ស្រី' : 'ប្រុស'}
          </p>
          {member.phone && (
            <p className="mt-0.5 font-mono text-[11px] text-[#6A5248] tabular-nums">{member.phone}</p>
          )}
          <div className="mt-2.5 flex items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => openSmcEdit(member)}
              className="inline-flex items-center gap-1 rounded-md border border-[#DFCEB8] bg-[#FAF5EC] px-2 py-0.5 text-[11px] font-semibold text-[#4A2520] hover:border-[#721821]/40 hover:text-[#721821]"
            >
              <Pencil className="h-3 w-3" />
              កែប្រែ
            </button>
            <button
              type="button"
              onClick={() => deleteSmcMember(member.id)}
              className="rounded-md p-1 text-[#8C7468] hover:bg-rose-50 hover:text-rose-700"
              aria-label={`Remove ${member.fullName}`}
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={() => openSmcAdd(role)}
        className={`flex w-full max-w-[230px] flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
          highlight
            ? 'border-[#721821]/50 bg-[#FDF9F3] hover:border-[#721821] hover:bg-[#FAF1E4]'
            : 'border-[#D5C3AA] bg-white hover:border-[#721821]/60 hover:bg-[#FDF9F3]'
        }`}
      >
        <span className="text-xs font-medium text-[#7A6258]">{label}</span>
        <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold text-[#721821]">
          <Plus className="h-3.5 w-3.5" />
          ជ្រើស
        </span>
      </button>
    );
  };

  const renderCmcOrgSlot = (params: {
    label: string;
    role: CmcRole;
    defaultCategory: CmcMemberCategory;
    member: CmcMember | null;
    slotOrder?: number;
    subViceChair?: CmcSubViceOption;
    highlight?: boolean;
  }) => {
    const { label, role, defaultCategory, member, slotOrder, subViceChair = '', highlight } = params;
    if (member) {
      return (
        <div
          className={`w-full rounded-xl border bg-white p-3 text-center transition-colors hover:border-[#721821]/50 ${
            highlight ? 'border-[#721821]/45' : 'border-[#DFCEB8]'
          }`}
        >
          <p className="text-[11px] font-semibold text-[#721821]">{label}</p>
          <p className="mt-1 text-sm font-bold text-[#2B1512]">{member.fullName}</p>
          <p className="mt-0.5 text-[11px] text-[#7A6258]">
            {CMC_CATEGORY_LABELS_KM[member.category]} · {member.gender === 'F' ? 'ស្រី' : 'ប្រុស'}
            {member.subViceChair ? ` · ${member.subViceChair}` : ''}
          </p>
          {member.phone && (
            <p className="mt-0.5 font-mono text-[11px] text-[#6A5248] tabular-nums">{member.phone}</p>
          )}
          <div className="mt-2 flex items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => openCmcEdit(member)}
              className="inline-flex items-center gap-1 rounded-md border border-[#DFCEB8] bg-[#FAF5EC] px-2 py-0.5 text-[11px] font-semibold text-[#4A2520] hover:text-[#721821]"
            >
              <Pencil className="h-3 w-3" />
              កែប្រែ
            </button>
            <button
              type="button"
              onClick={() => deleteCmcMember(member.id)}
              className="rounded-md p-1 text-[#8C7468] hover:bg-rose-50 hover:text-rose-700"
              aria-label={`Remove ${member.fullName}`}
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={() => openCmcAdd(role, defaultCategory, slotOrder, subViceChair)}
        className={`flex w-full flex-col items-center justify-center rounded-xl border border-dashed px-3 py-4 text-center transition-colors ${
          highlight
            ? 'border-[#721821]/50 bg-[#FDF9F3] hover:border-[#721821] hover:bg-[#FAF1E4]'
            : 'border-[#D5C3AA] bg-white hover:border-[#721821]/60 hover:bg-[#FDF9F3]'
        }`}
      >
        <span className="text-xs font-medium text-[#7A6258]">{label}</span>
        <span className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-[#721821]">
          <Plus className="h-3.5 w-3.5" />
          ជ្រើស
        </span>
      </button>
    );
  };

  // Precompute PDF pages when exporting
  const pdfPages = useMemo(() => {
    if (!pdfPayload) return [];
    const rows = buildCmcDataRows(pdfPayload.members, { slpClassNames: false });
    return chunkArray(rows, PDF_ROWS_PER_PAGE);
  }, [pdfPayload]);

  return (
    <div className="space-y-5">
      {/* Hidden CSV inputs */}
      <input
        ref={smcImportRef}
        type="file"
        accept=".csv,text/csv"
        onChange={handleSmcCsvImport}
        className="hidden"
      />
      <input
        ref={cmcImportRef}
        type="file"
        accept=".csv,text/csv"
        onChange={handleCmcCsvImport}
        className="hidden"
      />

      {/* Page Header */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#721821] text-[#F5D29C]">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#2B1512]">គ.គ.ស និង គ.គ.ថ</h1>
            <p className="text-xs text-[#7A6258]">
              គណៈកម្មការគ្រប់គ្រងសាលារៀន និងថ្នាក់រៀន · ឆ្នាំសិក្សា {academicYear}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setGuideOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3.5 py-2 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] whitespace-nowrap shrink-0"
        >
          <HelpCircle className="h-4 w-4 text-[#B87D32]" />
          សេចក្តីណែនាំ (Guide)
        </button>
      </div>

      {/* Inline Notice Banner */}
      {notice && (
        <div className="no-print flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-700 hover:text-emerald-950"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div className="no-print grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="flex items-center gap-3.5 rounded-xl border border-[#E8DAC6] bg-white p-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#721821]/10 text-[#721821]">
            <Users className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-lg font-bold text-[#2B1512] tabular-nums">{store.smcMembers.length}</p>
            <p className="truncate text-xs text-[#7A6258]">
              សមាជិក គ.គ.ស · ស្រី {smcFemaleCount}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-xl border border-[#E8DAC6] bg-white p-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
            <Calendar className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-lg font-bold text-[#2B1512] tabular-nums">
              {store.smcMeetings.length}/{toKhmerDigits(TARGET_SMC_MEETINGS)}
            </p>
            <p className="truncate text-xs text-[#7A6258]">ប្រជុំ គ.គ.ស</p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-xl border border-[#E8DAC6] bg-white p-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
            <UserPlus className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-lg font-bold text-[#2B1512] tabular-nums">
              {classesWithCmc}/{toKhmerDigits(sortedClasses.length)}
            </p>
            <p className="truncate text-xs text-[#7A6258]">ថ្នាក់មាន គ.គ.ថ</p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-xl border border-[#E8DAC6] bg-white p-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-800">
            <CalendarCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-lg font-bold text-[#2B1512] tabular-nums">
              {store.cmcMeetings.length}
            </p>
            <p className="truncate text-xs text-[#7A6258]">
              ប្រជុំ គ.គ.ថ · {classesWithCmcMeetings} ថ្នាក់
            </p>
          </div>
        </div>
      </div>

      {/* Main 3-Tab Switcher & Global Actions */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[#E3D5C1] bg-[#FAF5EC] p-1">
          <button
            type="button"
            onClick={() => setMainTab('smc')}
            className={`rounded-lg px-4 py-2 text-xs font-bold whitespace-nowrap transition-colors ${
              mainTab === 'smc'
                ? 'bg-white text-[#721821] shadow-xs'
                : 'text-[#6A5248] hover:text-[#2B1512]'
            }`}
          >
            គ.គ.ស សាលា
          </button>
          <button
            type="button"
            onClick={() => setMainTab('cmc')}
            className={`rounded-lg px-4 py-2 text-xs font-bold whitespace-nowrap transition-colors ${
              mainTab === 'cmc'
                ? 'bg-white text-[#721821] shadow-xs'
                : 'text-[#6A5248] hover:text-[#2B1512]'
            }`}
          >
            គ.គ.ថ តាមថ្នាក់
          </button>
          <button
            type="button"
            onClick={() => setMainTab('docs')}
            className={`rounded-lg px-4 py-2 text-xs font-bold whitespace-nowrap transition-colors ${
              mainTab === 'docs'
                ? 'bg-white text-[#721821] shadow-xs'
                : 'text-[#6A5248] hover:text-[#2B1512]'
            }`}
          >
            ឯកសារ និងហត្ថលេខា
          </button>
        </div>

        {mainTab === 'smc' && (
          <div className="inline-flex rounded-lg border border-[#E3D5C1] bg-[#FAF5EC] p-0.5">
            <button
              type="button"
              onClick={() => setSmcViewMode('org')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                smcViewMode === 'org'
                  ? 'bg-white text-[#721821] shadow-xs'
                  : 'text-[#6A5248] hover:text-[#2B1512]'
              }`}
            >
              <Network className="h-3.5 w-3.5" />
              រចនាសម្ព័ន្ធ
            </button>
            <button
              type="button"
              onClick={() => setSmcViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                smcViewMode === 'list'
                  ? 'bg-white text-[#721821] shadow-xs'
                  : 'text-[#6A5248] hover:text-[#2B1512]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              បញ្ជី
            </button>
          </div>
        )}

        {mainTab === 'cmc' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={missingCmcClasses.length === 0}
              onClick={() => handlePreviewAutoGenerate()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Wand2 className="h-3.5 w-3.5" />
              Auto-Generate គ.គ.ថ
            </button>
            <button
              type="button"
              onClick={() => handleExportCmcExcel(store.cmcMembers, 'គ្រប់ថ្នាក់')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3 py-2 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Excel (.xlsx)
            </button>
            <button
              type="button"
              disabled={exportBusy === 'sheet'}
              onClick={() => handleExportCmcGoogleSheet(store.cmcMembers, 'គ្រប់ថ្នាក់')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {exportBusy === 'sheet' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-3.5 w-3.5" />
              )}
              Google Sheet
            </button>
            <button
              type="button"
              disabled={exportBusy === 'pdf'}
              onClick={() =>
                handleExportCmcPdf(
                  store.cmcMembers,
                  'គ្រប់ថ្នាក់',
                  `បញ្ជីសមាជិក គ.គ.ថ គ្រប់ថ្នាក់ (${classesWithCmc}/${sortedClasses.length} ថ្នាក់)`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3 py-2 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {exportBusy === 'pdf' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              PDF
            </button>
            <button
              type="button"
              onClick={() => cmcImportRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3 py-2 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              នាំចូល
            </button>
          </div>
        )}

        {mainTab === 'docs' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" />
              បោះពុម្ព
            </button>
            <button
              type="button"
              disabled={exportBusy === 'pdf'}
              onClick={() =>
                handleExportCmcPdf(
                  store.cmcMembers,
                  'របាយការណ៍-គគថ',
                  `បញ្ជីសមាជិក គ.គ.ថ គ្រប់ថ្នាក់ (${classesWithCmc}/${sortedClasses.length} ថ្នាក់)`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3.5 py-2 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] whitespace-nowrap shrink-0"
            >
              <FileText className="h-3.5 w-3.5" />
              PDF
            </button>
            <button
              type="button"
              onClick={() => {
                handleExportSmcExcel();
                handleExportCmcExcel(store.cmcMembers, 'គ្រប់ថ្នាក់');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3.5 py-2 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Excel (.xlsx)
            </button>
            <button
              type="button"
              disabled={exportBusy === 'sheet'}
              onClick={() => handleExportCmcGoogleSheet(store.cmcMembers, 'គ្រប់ថ្នាក់')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Google Sheet
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: SMC (គ.គ.ស សាលា) */}
      {mainTab === 'smc' && (
        <div className="rounded-xl border border-[#E8DAC6] bg-white p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F0E6D8] pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#721821]/10 text-[#721821]">
                <Network className="h-4 w-4" />
              </div>
              <h2 className="text-base font-bold text-[#2B1512]">
                {smcStep === 4 ? 'កំណត់ហេតុប្រជុំ គ.គ.ស' : 'រចនាសម្ព័ន្ធ គ.គ.ស'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3 py-1.5 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                បោះពុម្ព
              </button>
              <button
                type="button"
                onClick={() => {
                  updateStore((prev) => ({
                    ...prev,
                    smcMembers: OFFICIAL_SMC_MEMBERS.map((m) => ({ ...m })),
                  }));
                  showNotice(`បានផ្ទុកសមាជិក គ.គ.ស ផ្លូវការ ${OFFICIAL_SMC_MEMBERS.length} នាក់ ពី Google Sheet`);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-900 hover:bg-sky-100 whitespace-nowrap"
                title="ផ្ទុកសមាជិក គ.គ.ស ទាំង 11 នាក់ពី Google Sheet"
              >
                <Sparkles className="h-3.5 w-3.5" />
                ផ្ទុក គ.គ.ស ({OFFICIAL_SMC_MEMBERS.length})
              </button>
              <button
                type="button"
                onClick={handleExportSmcExcel}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3 py-1.5 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Excel (.xlsx)
              </button>
              <button
                type="button"
                disabled={exportBusy === 'sheet'}
                onClick={handleExportSmcGoogleSheet}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Google Sheet
              </button>
              <button
                type="button"
                onClick={() => {
                  exportSmcCsv(store.smcMembers, academicYear);
                  showNotice('បានទាញយកឯកសារ CSV គ.គ.ស');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3 py-1.5 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => smcImportRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3 py-1.5 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                នាំចូល
              </button>
              {smcStep === 4 ? (
                <button
                  type="button"
                  onClick={() => openAddMeeting('SMC')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118] whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  កត់ត្រាប្រជុំ
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openSmcAdd('MEMBER')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118] whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  សមាជិក
                </button>
              )}
            </div>
          </div>

          {/* 4-Step Guide Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { step: 1, label: '១ ជ្រើសប្រធាន' },
                { step: 2, label: '២ អនុប្រធាន' },
                { step: 3, label: '៣ លេខា និងសមាជិក' },
                { step: 4, label: '៤ ប្រជុំលើកដំបូង' },
              ] as { step: SmcStep; label: string }[]
            ).map((item) => (
              <button
                key={item.step}
                type="button"
                onClick={() => setSmcStep(item.step)}
                className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  smcStep === item.step
                    ? 'border-[#721821] bg-[#721821] text-white'
                    : 'border-[#DFCEB8] bg-[#FAF5EC] text-[#4A2520] hover:border-[#721821]/40'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {smcStep === 4 ? (
            <div className="space-y-3">
              {store.smcMeetings.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#DFCEB8] bg-[#FDF9F3] p-10 text-center">
                  <CalendarCheck className="mx-auto h-8 w-8 text-[#B87D32]" />
                  <p className="mt-2 text-sm font-bold text-[#2B1512]">
                    មិនទាន់មានកំណត់ហេតុប្រជុំ គ.គ.ស ទេ
                  </p>
                  <p className="mt-1 text-xs text-[#7A6258]">
                    គោលដៅប្រចាំឆ្នាំតាមស្តង់ដា MoEYS៖ {toKhmerDigits(TARGET_SMC_MEETINGS)} លើកក្នុងមួយឆ្នាំសិក្សា
                  </p>
                  <button
                    type="button"
                    onClick={() => openAddMeeting('SMC')}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118]"
                  >
                    <Plus className="h-4 w-4" />
                    បន្ថែមប្រជុំលើកទី១
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#F0E6D8] rounded-xl border border-[#E8DAC6]">
                  {store.smcMeetings
                    .slice()
                    .sort((a, b) => a.meetingNumber - b.meetingNumber)
                    .map((mt) => (
                      <div key={mt.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#7A6258]">
                            <span className="font-bold text-[#721821]">
                              លើកទី{toKhmerDigits(mt.meetingNumber)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <h3 className="text-sm font-bold text-[#2B1512]">{mt.title}</h3>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{mt.date || '—'}</span>
                          </div>
                          <p className="text-xs text-[#6A5248]">
                            អ្នកចូលរួម៖ <strong className="tabular-nums">{mt.attendeesCount} នាក់</strong>
                            {mt.femaleAttendeesCount ? ` (ស្រី ${mt.femaleAttendeesCount})` : ''}
                          </p>
                          {mt.agenda && (
                            <p className="text-xs text-[#4A322A]">
                              <strong>របៀបវារៈ៖</strong> {mt.agenda}
                            </p>
                          )}
                          {mt.decisions && (
                            <p className="text-xs text-[#4A322A]">
                              <strong>សេចក្តីសម្រេច៖</strong> {mt.decisions}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditMeeting(mt)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#DFCEB8] bg-white px-2.5 py-1 text-xs font-semibold text-[#721821] hover:bg-[#FAF5EC]"
                          >
                            <Pencil className="h-3 w-3" />
                            កែប្រែ
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteMeeting('SMC', mt.id)}
                            className="rounded-md p-1.5 text-[#7A6258] hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          ) : smcViewMode === 'org' ? (
            <div className="overflow-x-auto py-4">
              <div className="mx-auto flex min-w-[620px] flex-col items-center">
                <div className="relative flex w-full items-center justify-center">
                  <div className="flex w-[240px] justify-center">
                    {renderSmcOrgSlot('ប្រធាន គ.គ.ស', 'CHAIR', chair, smcStep === 1)}
                  </div>
                  <div className="ml-4 shrink-0">
                    {honoraryChair ? (
                      renderSmcOrgSlot('ប្រធានកិត្តិយស', 'HONORARY_CHAIR', honoraryChair, false)
                    ) : (
                      <button
                        type="button"
                        onClick={() => openSmcAdd('HONORARY_CHAIR')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-[#D5C3AA] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#6A5248] hover:border-[#721821]/60 hover:text-[#721821]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        ប្រធានកិត្តិយស
                      </button>
                    )}
                  </div>
                </div>
                <div className="h-7 w-px bg-[#DFCEB8]" />
                <div className="h-px w-[280px] bg-[#DFCEB8]" />
                <div className="relative grid w-full max-w-[540px] grid-cols-2 justify-items-center gap-6 pt-5">
                  <div className="absolute left-1/4 top-0 h-5 w-px bg-[#DFCEB8]" />
                  <div className="absolute right-1/4 top-0 h-5 w-px bg-[#DFCEB8]" />
                  {renderSmcOrgSlot('អនុប្រធានទី១', 'VICE_CHAIR_1', viceChair1, smcStep === 2)}
                  {renderSmcOrgSlot('អនុប្រធានទី២', 'VICE_CHAIR_2', viceChair2, smcStep === 2)}
                </div>
                <div className="h-7 w-px bg-[#DFCEB8]" />
                <div className="h-px w-[90%] max-w-[780px] bg-[#DFCEB8]" />
                <div className="mt-5 flex w-full flex-wrap items-stretch justify-center gap-4">
                  {renderSmcOrgSlot('លេខា', 'SECRETARY', secretary, smcStep === 3)}
                  {generalMembers.map((m) => (
                    <div key={m.id} className="w-full max-w-[230px]">
                      {renderSmcOrgSlot('សមាជិក', 'MEMBER', m, smcStep === 3)}
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => openSmcAdd('MEMBER')}
                    className={`flex w-full max-w-[230px] flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
                      smcStep === 3
                        ? 'border-[#721821]/50 bg-[#FDF9F3] hover:border-[#721821] hover:bg-[#FAF1E4]'
                        : 'border-[#D5C3AA] bg-white hover:border-[#721821]/60 hover:bg-[#FDF9F3]'
                    }`}
                  >
                    <Plus className="h-4 w-4 text-[#721821]" />
                    <span className="mt-1 text-xs font-bold text-[#721821]">បន្ថែមសមាជិក</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[#E8DAC6]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E8DAC6] bg-[#FAF5EC] font-semibold text-[#4A2520]">
                    {SMC_TEMPLATE_HEADERS.map((h) => (
                      <th key={h} className="whitespace-nowrap px-3 py-3">
                        {h}
                      </th>
                    ))}
                    <th className="sticky right-0 bg-[#FAF5EC] px-3.5 py-3 text-right whitespace-nowrap border-l border-[#E8DAC6]">
                      សកម្មភាព
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E6D8]">
                  {sortSmcMembers(store.smcMembers).map((m, idx) => (
                    <tr key={m.id} className="hover:bg-[#FDF9F3]">
                      <td className="px-3 py-3 tabular-nums text-[#7A6258]">{idx + 1}</td>
                      <td className="px-3 py-3 font-semibold text-[#2B1512] whitespace-nowrap">
                        {m.fullName}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {m.gender === 'F' ? 'ស្រី' : 'ប្រុស'}
                      </td>
                      <td className="px-3 py-3 font-bold text-[#721821] whitespace-nowrap">
                        {SMC_ROLE_LABELS_KM[m.role]}
                      </td>
                      <td className="px-3 py-3 text-[#6A5248] whitespace-nowrap">
                        {SMC_CATEGORY_LABELS_KM[m.category]}
                      </td>
                      <td className="px-3 py-3 text-[#4A322A]">
                        {m.positionTitle || '—'}
                      </td>
                      <td className="px-3 py-3 font-mono tabular-nums whitespace-nowrap">
                        {m.phone || '—'}
                      </td>
                      <td className="px-3 py-3 text-[#6A5248] max-w-[220px]">
                        {m.duties || m.notes || '—'}
                      </td>
                      <td className="sticky right-0 whitespace-nowrap bg-white px-3.5 py-3 text-right border-l border-[#F0E6D8]">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openSmcEdit(m)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#DFCEB8] bg-white px-2 py-1 text-[11px] font-semibold text-[#721821] hover:bg-[#FAF5EC]"
                          >
                            <Pencil className="h-3 w-3" />
                            កែប្រែ
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteSmcMember(m.id)}
                            className="rounded-md p-1.5 text-[#7A6258] hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {store.smcMembers.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-[#7A6258]">
                        មិនទាន់មានសមាជិក គ.គ.ស ទេ។ ចុច «+ សមាជិក» ដើម្បីបន្ថែម។
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CMC (គ.គ.ថ តាមថ្នាក់) */}
      {mainTab === 'cmc' && (
        <div className="space-y-4">
          {missingCmcClasses.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
              <div className="text-xs text-amber-950">
                <strong className="font-bold">
                  {toKhmerDigits(missingCmcClasses.length)} ថ្នាក់មិនទាន់មាន គ.គ.ថ
                </strong>
                <span className="ml-2 text-amber-800">
                  ចុច «Auto-Generate គ្រប់ថ្នាក់» ដើម្បីបង្កើតដោយស្វ័យប្រវត្តិ (គ្រូ + មាតាបិតា + សិស្សពូកែ ៦ នាក់)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handlePreviewAutoGenerate()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] whitespace-nowrap"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  Auto-Generate គ្រប់ថ្នាក់ ({toKhmerDigits(missingCmcClasses.length)})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveClassCode(missingCmcClasses[0].classCode);
                    setCmcStep(1);
                    setCmcViewMode('org');
                    setCmcFormOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap"
                >
                  បង្កើតសម្រាប់ថ្នាក់ {missingCmcClasses[0].classCode}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Grade Filter Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setGradeFilter('ALL')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                gradeFilter === 'ALL'
                  ? 'border-[#721821] bg-[#721821] text-white'
                  : 'border-[#DFCEB8] bg-white text-[#4A2520] hover:bg-[#FAF5EC]'
              }`}
            >
              ទាំងអស់
              <span className="opacity-80 tabular-nums">{toKhmerDigits(sortedClasses.length)}</span>
            </button>
            {gradeCounts.map(([grade, count]) => (
              <button
                key={grade}
                type="button"
                onClick={() => setGradeFilter(grade)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  gradeFilter === grade
                    ? 'border-[#721821] bg-[#721821] text-white'
                    : 'border-[#DFCEB8] bg-white text-[#4A2520] hover:bg-[#FAF5EC]'
                }`}
              >
                ទី{toKhmerDigits(grade)}
                <span className="opacity-80 tabular-nums">{toKhmerDigits(count)}</span>
              </button>
            ))}
          </div>

          {/* Class Cards Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {filteredClasses.map((cls) => {
              const members = cmcMembersByClass.get(cls.classCode.toUpperCase()) ?? [];
              const studentCount = studentCountByClass.get(cls.classCode.toUpperCase()) ?? 0;
              const meetingsCount = cmcMeetingsByClass.get(cls.classCode.toUpperCase())?.length ?? 0;
              const pct = Math.min(100, Math.round((members.length / CMC_TARGET_SLOTS) * 100));
              const homeroom = findHomeroomTeacherForClass(cls, db.teachers);
              return (
                <button
                  key={cls.classCode}
                  type="button"
                  onClick={() => {
                    setActiveClassCode(cls.classCode);
                    setCmcStep(1);
                    setCmcViewMode('org');
                    setCmcFormOpen(false);
                  }}
                  className="group rounded-xl border border-[#E8DAC6] bg-white p-4 text-left transition-colors hover:border-[#721821]/50 hover:bg-[#FDF9F3]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-base font-bold text-[#2B1512] group-hover:text-[#721821]">
                        {cls.classCode}
                      </p>
                      <p className="text-xs text-[#7A6258] tabular-nums">
                        {toKhmerDigits(studentCount)} នាក់
                      </p>
                    </div>
                    {members.length >= CMC_TARGET_SLOTS && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    )}
                  </div>
                  {homeroom && (
                    <p className="mt-1.5 truncate text-[11px] text-[#6A5248]">
                      គ្រូ៖ {homeroom.fullName || homeroom.khmerName}
                    </p>
                  )}
                  <div className="mt-3 flex items-center justify-between text-[11px] text-[#7A6258]">
                    <span>{meetingsCount > 0 ? `ប្រជុំ ${toKhmerDigits(meetingsCount)}` : ''}</span>
                    <span className="font-semibold text-[#4A2520] tabular-nums">
                      {toKhmerDigits(members.length)}/{toKhmerDigits(CMC_TARGET_SLOTS)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#EFE4D4]">
                    <div
                      className={`h-full rounded-full transition-all ${
                        members.length >= CMC_TARGET_SLOTS
                          ? 'bg-emerald-600'
                          : members.length > 0
                            ? 'bg-amber-500'
                            : 'bg-transparent'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: Documents & Signatures (ឯកសារ និងហត្ថលេខា) */}
      {mainTab === 'docs' && (
        <div className="print-sheet space-y-6 rounded-xl border border-[#E8DAC6] bg-white p-6">
          <div className="flex flex-col items-center border-b border-[#E8DAC6] pb-4 text-center">
            <img
              src={SCHOOL_LOGO_URL}
              alt={SCHOOL_NAME_KM}
              referrerPolicy="no-referrer"
              className="mb-2 h-14 w-14 object-contain"
            />
            <p className="text-xs font-semibold text-[#4A2520]">ព្រះរាជាណាចក្រកម្ពុជា</p>
            <p className="text-xs font-semibold text-[#4A2520]">ជាតិ សាសនា ព្រះមហាក្សត្រ</p>
            <h2 className="mt-2 text-lg font-bold text-[#721821]">
              បញ្ជីសមាសភាព គ.គ.ស និង សមាជិក គ.គ.ថ
            </h2>
            <p className="text-xs text-[#6A5248]">
              {SCHOOL_NAME_KM} · ឆ្នាំសិក្សា {academicYear}
            </p>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-bold text-[#2B1512]">
              ១. សមាសភាព គ.គ.ស ({store.smcMembers.length} នាក់ · ប្រជុំ {store.smcMeetings.length}/{TARGET_SMC_MEETINGS} លើក)
            </h3>
            <div className="overflow-x-auto rounded-lg border border-[#E8DAC6]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E8DAC6] bg-[#FAF5EC] font-semibold text-[#4A2520]">
                    {SMC_TEMPLATE_HEADERS.map((h) => (
                      <th key={h} className="whitespace-nowrap px-3 py-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E6D8]">
                  {buildSmcDataRows(store.smcMembers).map((row, idx) => (
                    <tr key={idx}>
                      {row.map((cell, ci) => (
                        <td
                          key={ci}
                          className={`px-3 py-2 ${ci === 3 ? 'font-semibold text-[#721821]' : ''} ${
                            ci === 0 || ci === 6 ? 'font-mono tabular-nums' : ''
                          }`}
                        >
                          {cell || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {store.smcMembers.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-3 py-4 text-center text-[#7A6258]">
                        មិនទាន់មានទិន្នន័យសមាជិក គ.គ.ស
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-bold text-[#2B1512]">
              ២. សមាជិក គ.គ.ថ ({store.cmcMembers.length} នាក់ · {classesWithCmc}/{sortedClasses.length} ថ្នាក់)
            </h3>
            <div className="overflow-x-auto rounded-lg border border-[#E8DAC6]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E8DAC6] bg-[#FAF5EC] font-semibold text-[#4A2520]">
                    {CMC_TEMPLATE_HEADERS.map((h) => (
                      <th key={h} className="whitespace-nowrap px-3 py-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E6D8]">
                  {buildCmcDataRows(store.cmcMembers, { slpClassNames: false }).map((row, idx) => (
                    <tr key={idx}>
                      {row.map((cell, ci) => (
                        <td
                          key={ci}
                          className={`px-3 py-2 ${ci === 0 ? 'font-bold text-[#721821]' : ''} ${
                            ci === 1 || ci === 7 ? 'font-mono tabular-nums' : ''
                          }`}
                        >
                          {cell || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {store.cmcMembers.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-3 py-4 text-center text-[#7A6258]">
                        មិនទាន់មានទិន្នន័យសមាជិក គ.គ.ថ
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="print-break-avoid grid grid-cols-1 gap-8 pt-6 text-center sm:grid-cols-3">
            <div>
              <p className="text-xs font-semibold text-[#4A2520]">បានឃើញ និងឯកភាព</p>
              <p className="mt-1 text-xs font-bold text-[#2B1512]">នាយកសាលា</p>
              <div className="h-16" />
              <p className="text-xs text-[#6A5248]">ហត្ថលេខា និងត្រា</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-[#4A2520]">ប្រធានគណៈកម្មការ</p>
              <p className="mt-1 text-xs font-bold text-[#2B1512]">ប្រធាន គ.គ.ស</p>
              <div className="h-16" />
              <p className="text-xs text-[#6A5248]">{chair?.fullName || '............................'}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-[#4A2520]">អ្នកធ្វើរបាយការណ៍</p>
              <p className="mt-1 text-xs font-bold text-[#2B1512]">លេខា គ.គ.ស</p>
              <div className="h-16" />
              <p className="text-xs text-[#6A5248]">{secretary?.fullName || '............................'}</p>
            </div>
          </div>
        </div>
      )}

      {/* Auto-Generate Confirmation Modal */}
      {autoPlan && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-xl border border-[#E8DAC6] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E8DAC6] bg-[#FAF5EC] px-5 py-4">
              <h2 className="flex items-center gap-2 text-base font-bold text-[#2B1512]">
                <Wand2 className="h-4 w-4 text-[#721821]" />
                {autoPlan.title}
              </h2>
              <button
                type="button"
                onClick={() => setAutoPlan(null)}
                className="text-[#7A6258] hover:text-[#2B1512]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs text-[#4A322A]">
              <p>
                ប្រព័ន្ធនឹងជ្រើសរើស <strong>ប្រធាន</strong> (គ្រូបន្ទុកថ្នាក់ ឬគ្រូបង្រៀន),{' '}
                <strong>ប្រធានកិត្តិយស</strong> (មាតាបិតាសិស្សចៃដន្យ) និង{' '}
                <strong>សិស្សពិន្ទុខ្ពស់បំផុត ៦ នាក់</strong> (អនុប្រធាន ២ នាក់ + សមាជិក ៤ នាក់)។
              </p>
              <ul className="space-y-1.5 rounded-lg border border-[#E8DAC6] bg-[#FDF9F3] p-3.5">
                <li>
                  ថ្នាក់ដែលនឹងបង្កើតថ្មី៖{' '}
                  <strong className="text-[#721821] tabular-nums">
                    {autoPlan.plan.generatedClasses.length} ថ្នាក់ ({autoPlan.plan.newMembers.length} សមាជិក)
                  </strong>
                </li>
                <li>
                  ថ្នាក់ដែលរំលង (មានសមាជិករួចហើយ)៖{' '}
                  <strong className="tabular-nums">{autoPlan.plan.skippedClasses.length} ថ្នាក់</strong>
                </li>
                {Object.keys(autoPlan.plan.termUsedByClass).length > 0 && (
                  <li>
                    ឆមាស/ខែប្រើសម្រាប់រៀបចំណាត់ថ្នាក់៖{' '}
                    <strong>
                      {Array.from(new Set(Object.values(autoPlan.plan.termUsedByClass))).join(', ')}
                    </strong>
                  </li>
                )}
                {autoPlan.plan.classesWithoutScores.length > 0 && (
                  <li className="text-amber-800">
                    ថ្នាក់គ្មានពិន្ទុប្រឡង ({autoPlan.plan.classesWithoutScores.length})៖ ជ្រើសតាមអក្ខរក្រមសិស្សបណ្ដោះអាសន្ន
                  </li>
                )}
                {autoPlan.plan.classesWithoutGuardians.length > 0 && (
                  <li className="text-amber-800">
                    ថ្នាក់គ្មានឈ្មោះអាណាព្យាបាល ({autoPlan.plan.classesWithoutGuardians.length})៖ ទុកទទេសម្រាប់បំពេញបន្ថែម
                  </li>
                )}
              </ul>
            </div>
            <div className="flex justify-end gap-2 border-t border-[#E8DAC6] bg-[#FAF5EC] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setAutoPlan(null)}
                className="rounded-lg border border-[#DFCEB8] bg-white px-4 py-2 text-xs font-semibold text-[#4A2520]"
              >
                បោះបង់
              </button>
              <button
                type="button"
                disabled={autoPlan.plan.generatedClasses.length === 0}
                onClick={handleConfirmAutoGenerate}
                className="rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] disabled:opacity-45"
              >
                បង្កើតឥឡូវនេះ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SMC Add/Edit Member Modal */}
      {smcModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={saveSmcMember}
            className="w-full max-w-lg overflow-hidden rounded-xl border border-[#E8DAC6] bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[#E8DAC6] bg-[#FAF5EC] px-5 py-4">
              <h2 className="text-base font-bold text-[#2B1512]">
                {editingSmcId ? 'កែប្រែសមាជិក គ.គ.ស' : 'បន្ថែមសមាជិក គ.គ.ស'}
              </h2>
              <button
                type="button"
                onClick={() => setSmcModalOpen(false)}
                className="text-[#7A6258] hover:text-[#2B1512]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">តួនាទីក្នុង គ.គ.ស</span>
                  <select
                    value={smcDraft.role}
                    onChange={(e) => setSmcDraft({ ...smcDraft, role: e.target.value as SmcRole })}
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                  >
                    {(Object.keys(SMC_ROLE_LABELS_KM) as SmcRole[]).map((r) => (
                      <option key={r} value={r}>
                        {SMC_ROLE_LABELS_KM[r]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">តំណាង</span>
                  <select
                    value={smcDraft.category}
                    onChange={(e) =>
                      setSmcDraft({ ...smcDraft, category: e.target.value as SmcMemberCategory })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                  >
                    {(Object.keys(SMC_CATEGORY_LABELS_KM) as SmcMemberCategory[]).map((c) => (
                      <option key={c} value={c}>
                        {SMC_CATEGORY_LABELS_KM[c]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {(smcDraft.category === 'DIRECTOR' || smcDraft.category === 'TEACHER') && (
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">
                    ជ្រើសរើសពីបញ្ជីគ្រូបង្រៀន
                  </span>
                  <select
                    value={smcDraft.linkedTeacherId}
                    onChange={(e) => {
                      const t = db.teachers.find((x) => x.teacherId === e.target.value);
                      setSmcDraft({
                        ...smcDraft,
                        linkedTeacherId: e.target.value,
                        fullName: t ? t.fullName || t.khmerName : smcDraft.fullName,
                        gender: t ? (t.gender === 'F' ? 'F' : 'M') : smcDraft.gender,
                        phone: t?.phone || smcDraft.phone,
                        positionTitle: t?.position || smcDraft.positionTitle,
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-[#FDF9F3] px-3 py-2 text-sm"
                  >
                    <option value="">— ជ្រើសរើសគ្រូបង្រៀន —</option>
                    {db.teachers.map((t) => (
                      <option key={t.teacherId} value={t.teacherId}>
                        {t.fullName || t.khmerName} ({t.position || 'បង្រៀន'})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block sm:col-span-2">
                  <span className="text-xs font-semibold text-[#4A2520]">ឈ្មោះ *</span>
                  <input
                    required
                    value={smcDraft.fullName}
                    onChange={(e) => setSmcDraft({ ...smcDraft, fullName: e.target.value })}
                    placeholder="ឧ. សុខ វណ្ណា"
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">ភេទ</span>
                  <select
                    value={smcDraft.gender}
                    onChange={(e) =>
                      setSmcDraft({ ...smcDraft, gender: e.target.value as 'M' | 'F' })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                  >
                    <option value="M">ប្រុស</option>
                    <option value="F">ស្រី</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">មុខតំណែង/អង្គភាព</span>
                  <input
                    value={smcDraft.positionTitle}
                    onChange={(e) => setSmcDraft({ ...smcDraft, positionTitle: e.target.value })}
                    placeholder="ឧ. មេឃុំ / នាយកសាលា"
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">ទូរស័ព្ទ</span>
                  <input
                    value={smcDraft.phone}
                    onChange={(e) => setSmcDraft({ ...smcDraft, phone: e.target.value })}
                    placeholder="012345678"
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm font-mono"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-semibold text-[#4A2520]">ភារកិច្ច</span>
                <textarea
                  rows={2}
                  value={smcDraft.duties}
                  onChange={(e) => setSmcDraft({ ...smcDraft, duties: e.target.value })}
                  placeholder="ឧ. ដឹកនាំ និងសម្របសម្រួលសកម្មភាព គ.គ.ស"
                  className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E8DAC6] bg-[#FAF5EC] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setSmcModalOpen(false)}
                className="rounded-lg border border-[#DFCEB8] bg-white px-4 py-2 text-xs font-semibold text-[#4A2520]"
              >
                បោះបង់
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118]"
              >
                រក្សាទុក
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Class CMC Editor Modal (Official Org Chart + 9-Col Table + Meetings) */}
      {activeClassCode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#E8DAC6] bg-white shadow-xl">
            {/* Modal Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8DAC6] bg-[#FAF5EC] px-5 py-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#721821]/10 text-[#721821]">
                  <Network className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#2B1512]">
                    រចនាសម្ព័ន្ធ គ.គ.ថ ថ្នាក់ {activeClassCode}
                  </h2>
                  <p className="text-xs text-[#7A6258] tabular-nums">
                    សិស្ស {studentCountByClass.get(activeClassCode.toUpperCase()) ?? 0} នាក់ · សមាជិក{' '}
                    {activeClassCmcMembers.length}/{CMC_TARGET_SLOTS}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeClassCmcMembers.length === 0 && (
                  <button
                    type="button"
                    onClick={() => handlePreviewAutoGenerate([activeClassCode])}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118] whitespace-nowrap"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    Auto-Generate
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleExportCmcExcel(activeClassCmcMembers, activeClassCode)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DFCEB8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#4A2520] hover:bg-[#FDF9F3] whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  Excel
                </button>
                <button
                  type="button"
                  disabled={exportBusy === 'sheet'}
                  onClick={() => handleExportCmcGoogleSheet(activeClassCmcMembers, activeClassCode)}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Sheet
                </button>
                <button
                  type="button"
                  disabled={exportBusy === 'pdf'}
                  onClick={() =>
                    handleExportCmcPdf(
                      activeClassCmcMembers,
                      activeClassCode,
                      `បញ្ជីសមាជិក គ.គ.ថ ថ្នាក់ ${activeClassCode}`
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DFCEB8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#4A2520] hover:bg-[#FDF9F3] whitespace-nowrap"
                >
                  <FileText className="h-3.5 w-3.5" />
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveClassCode(null);
                    setCmcFormOpen(false);
                  }}
                  className="ml-1 rounded-lg p-1.5 text-[#7A6258] hover:bg-[#EFE4D4] hover:text-[#2B1512]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* 4-Step Controls + Org/Table Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { step: 1, label: '១ ជ្រើសប្រធាន' },
                      { step: 2, label: '២ អនុប្រធាន' },
                      { step: 3, label: '៣ លេខា និងសមាជិក' },
                      { step: 4, label: '៤ ប្រជុំជ្រើសរើស' },
                    ] as { step: CmcStep; label: string }[]
                  ).map((item) => (
                    <button
                      key={item.step}
                      type="button"
                      onClick={() => setCmcStep(item.step)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                        cmcStep === item.step
                          ? 'border-[#721821] bg-[#721821] text-white'
                          : 'border-[#DFCEB8] bg-[#FAF5EC] text-[#4A2520] hover:border-[#721821]/40'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {cmcStep !== 4 && (
                  <div className="inline-flex rounded-lg border border-[#E3D5C1] bg-[#FAF5EC] p-0.5">
                    <button
                      type="button"
                      onClick={() => setCmcViewMode('org')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                        cmcViewMode === 'org'
                          ? 'bg-white text-[#721821] shadow-xs'
                          : 'text-[#6A5248]'
                      }`}
                    >
                      <Network className="h-3.5 w-3.5" />
                      រចនាសម្ព័ន្ធ
                    </button>
                    <button
                      type="button"
                      onClick={() => setCmcViewMode('table')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                        cmcViewMode === 'table'
                          ? 'bg-white text-[#721821] shadow-xs'
                          : 'text-[#6A5248]'
                      }`}
                    >
                      <List className="h-3.5 w-3.5" />
                      តារាង (៩ ជួរ)
                    </button>
                  </div>
                )}
              </div>

              {/* Inline Add/Edit Form */}
              {cmcFormOpen && (
                <form
                  onSubmit={saveCmcMember}
                  className="space-y-3 rounded-xl border border-[#721821]/25 bg-[#FAF5EC] p-4"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-[#721821]">
                      {editingCmcId ? 'កែប្រែសមាជិក គ.គ.ថ' : 'បន្ថែមសមាជិក គ.គ.ថ'}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setCmcFormOpen(false)}
                      className="text-[#7A6258] hover:text-[#2B1512]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Official ជម្រើស dropdowns */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="block">
                      <span className="text-xs font-semibold text-[#4A2520]">តួនាទី</span>
                      <select
                        value={cmcDraft.role}
                        onChange={(e) => setCmcDraft({ ...cmcDraft, role: e.target.value as CmcRole })}
                        className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                      >
                        {CMC_OFFICIAL_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {CMC_ROLE_LABELS_KM[r]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-[#4A2520]">ប្រភេទ</span>
                      <select
                        value={cmcDraft.category}
                        onChange={(e) =>
                          setCmcDraft({ ...cmcDraft, category: e.target.value as CmcMemberCategory })
                        }
                        className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                      >
                        {CMC_OFFICIAL_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {CMC_CATEGORY_LABELS_KM[c]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-[#4A2520]">ក្រោមអនុប្រធាន</span>
                      <select
                        value={cmcDraft.subViceChair}
                        onChange={(e) =>
                          setCmcDraft({
                            ...cmcDraft,
                            subViceChair: e.target.value as CmcSubViceOption,
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                      >
                        <option value="">— គ្មាន —</option>
                        {CMC_SUB_VICE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* Smart pickers from live school records */}
                  {cmcDraft.category === 'TEACHER' && (
                    <label className="block">
                      <span className="text-xs font-semibold text-[#4A2520]">ជ្រើសពីគ្រូបង្រៀន</span>
                      <select
                        value={cmcDraft.linkedTeacherId}
                        onChange={(e) => {
                          const t = db.teachers.find((x) => x.teacherId === e.target.value);
                          setCmcDraft({
                            ...cmcDraft,
                            linkedTeacherId: e.target.value,
                            fullName: t ? t.fullName || t.khmerName : cmcDraft.fullName,
                            gender: t ? (t.gender === 'F' ? 'F' : 'M') : cmcDraft.gender,
                            phone: t?.phone || cmcDraft.phone,
                          });
                        }}
                        className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                      >
                        <option value="">— ជ្រើសរើសគ្រូបង្រៀន —</option>
                        {db.teachers.map((t) => (
                          <option key={t.teacherId} value={t.teacherId}>
                            {t.fullName || t.khmerName} ({t.position || 'បង្រៀន'})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {cmcDraft.category === 'STUDENT' && activeClassStudents.length > 0 && (
                    <label className="block">
                      <span className="text-xs font-semibold text-[#4A2520]">
                        ជ្រើសពីសិស្សក្នុងថ្នាក់ {activeClassCode}
                      </span>
                      <select
                        value={cmcDraft.linkedStudentId}
                        onChange={(e) => {
                          const st = activeClassStudents.find((x) => x.studentId === e.target.value);
                          setCmcDraft({
                            ...cmcDraft,
                            linkedStudentId: e.target.value,
                            fullName: st ? st.khmerName || st.englishName : cmcDraft.fullName,
                            gender: st ? (st.gender === 'F' ? 'F' : 'M') : cmcDraft.gender,
                            phone: st ? st.guardianPhone || st.phone || cmcDraft.phone : cmcDraft.phone,
                          });
                        }}
                        className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                      >
                        <option value="">— ជ្រើសរើសសិស្ស —</option>
                        {activeClassStudents.map((st) => (
                          <option key={st.studentId} value={st.studentId}>
                            {st.khmerName || st.englishName} ({st.studentId})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {cmcDraft.category === 'PARENT' && activeClassGuardians.length > 0 && (
                    <label className="block">
                      <span className="text-xs font-semibold text-[#4A2520]">
                        ជ្រើសពីមាតាបិតា/អាណាព្យាបាលថ្នាក់ {activeClassCode}
                      </span>
                      <select
                        value=""
                        onChange={(e) => {
                          const g = activeClassGuardians.find((x) => x.name === e.target.value);
                          if (!g) return;
                          setCmcDraft({
                            ...cmcDraft,
                            fullName: g.name,
                            phone: g.phone || cmcDraft.phone,
                          });
                        }}
                        className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                      >
                        <option value="">— ជ្រើសរើសឈ្មោះមាតាបិតា —</option>
                        {activeClassGuardians.map((g) => (
                          <option key={g.name} value={g.name}>
                            {g.name} (អាណាព្យាបាល {g.studentName})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="block sm:col-span-2">
                      <span className="text-xs font-semibold text-[#4A2520]">ឈ្មោះពេញ *</span>
                      <input
                        required
                        value={cmcDraft.fullName}
                        onChange={(e) => setCmcDraft({ ...cmcDraft, fullName: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-[#4A2520]">ភេទ</span>
                      <select
                        value={cmcDraft.gender}
                        onChange={(e) =>
                          setCmcDraft({ ...cmcDraft, gender: e.target.value as 'M' | 'F' })
                        }
                        className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                      >
                        <option value="M">ប្រុស</option>
                        <option value="F">ស្រី</option>
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="block">
                      <span className="text-xs font-semibold text-[#4A2520]">ទូរស័ព្ទ</span>
                      <input
                        value={cmcDraft.phone}
                        onChange={(e) => setCmcDraft({ ...cmcDraft, phone: e.target.value })}
                        placeholder="012345678"
                        className="mt-1 w-full rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm font-mono"
                      />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="text-xs font-semibold text-[#4A2520]">ភារកិច្ច</span>
                      <div className="mt-1 flex items-center gap-2">
                        <input
                          value={cmcDraft.duties}
                          onChange={(e) => setCmcDraft({ ...cmcDraft, duties: e.target.value })}
                          placeholder="ឧ. តាមដានវត្តមាន និងសហការការងារថ្នាក់"
                          className="w-full min-w-0 rounded-lg border border-[#E3D5C1] bg-white px-3 py-2 text-sm"
                        />
                        <button
                          type="submit"
                          className="rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] whitespace-nowrap shrink-0"
                        >
                          រក្សាទុក
                        </button>
                      </div>
                    </label>
                  </div>
                </form>
              )}

              {/* Step 4: Meetings Log */}
              {cmcStep === 4 ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#2B1512]">
                      កំណត់ហេតុប្រជុំ គ.គ.ថ ថ្នាក់ {activeClassCode} ({activeClassCmcMeetings.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => openAddMeeting('CMC', activeClassCode)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      កត់ត្រាប្រជុំ
                    </button>
                  </div>

                  {activeClassCmcMeetings.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#DFCEB8] bg-[#FDF9F3] p-8 text-center text-xs text-[#7A6258]">
                      មិនទាន់មានកំណត់ហេតុប្រជុំសម្រាប់ថ្នាក់ {activeClassCode} ទេ
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {activeClassCmcMeetings.map((mt) => (
                        <div
                          key={mt.id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-[#E8DAC6] bg-white p-3.5"
                        >
                          <div className="space-y-0.5">
                            <p className="text-xs font-bold text-[#2B1512]">
                              {mt.title}{' '}
                              <span className="font-mono font-normal text-[#7A6258]">({mt.date})</span>
                            </p>
                            {mt.agenda && <p className="text-xs text-[#4A322A]">របៀបវារៈ៖ {mt.agenda}</p>}
                            {mt.decisions && (
                              <p className="text-xs text-[#6A5248]">សេចក្តីសម្រេច៖ {mt.decisions}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditMeeting(mt)}
                              className="rounded-md p-1.5 text-[#721821] hover:bg-[#FAF5EC]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteMeeting('CMC', mt.id)}
                              className="rounded-md p-1.5 text-[#7A6258] hover:text-rose-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : cmcViewMode === 'org' ? (
                /* Official Class CMC Org Chart matching user screenshot */
                <div className="overflow-x-auto py-2">
                  <div className="mx-auto flex min-w-[680px] flex-col items-center">
                    {/* Top Row: Homeroom Teacher (left) — ប្រធាន គ.គ.ថ (center) — ប្រធានកិត្តិយស (right) */}
                    <div className="flex w-full items-center justify-center gap-4">
                      {/* Homeroom teacher card */}
                      <div className="flex w-[200px] shrink-0 flex-col items-center rounded-xl border border-[#E8DAC6] bg-[#FDF9F3] p-3.5 text-center">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#DFCEB8] bg-white text-[#7A6258]">
                          <User className="h-5 w-5" />
                        </div>
                        <span className="mt-2 text-[11px] font-semibold text-[#721821]">
                          គ្រូបន្ទុកថ្នាក់
                        </span>
                        <span className="mt-0.5 text-sm font-bold text-[#2B1512]">
                          {activeHomeroomTeacher
                            ? activeHomeroomTeacher.fullName || activeHomeroomTeacher.khmerName
                            : 'មិនទាន់កំណត់'}
                        </span>
                      </div>

                      <div className="h-px w-6 border-t border-dashed border-[#CBB59B]" />

                      {/* Chair */}
                      <div className="w-[220px] shrink-0">
                        {renderCmcOrgSlot({
                          label: 'ប្រធាន គ.គ.ថ',
                          role: 'CHAIR',
                          defaultCategory: 'TEACHER',
                          member: cmcChair,
                          highlight: cmcStep === 1,
                        })}
                      </div>

                      <div className="h-px w-4 bg-[#DFCEB8]" />

                      {/* Honorary Chair */}
                      <div className="w-[200px] shrink-0">
                        {cmcHonorary ? (
                          renderCmcOrgSlot({
                            label: 'ប្រធានកិត្តិយស',
                            role: 'HONORARY_CHAIR',
                            defaultCategory: 'PARENT',
                            member: cmcHonorary,
                          })
                        ) : (
                          <button
                            type="button"
                            onClick={() => openCmcAdd('HONORARY_CHAIR', 'PARENT')}
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#D5C3AA] bg-white px-3 py-3 text-xs font-semibold text-[#6A5248] hover:border-[#721821]/60 hover:text-[#721821]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            ប្រធានកិត្តិយស
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Vertical Connector 1 */}
                    <div className="h-6 w-px bg-[#DFCEB8]" />
                    <div className="h-px w-[300px] bg-[#DFCEB8]" />

                    {/* Middle Row: Vice Chair (1) & (2) */}
                    <div className="relative grid w-full max-w-[520px] grid-cols-2 gap-6 pt-5">
                      <div className="absolute left-1/4 top-0 h-5 w-px bg-[#DFCEB8]" />
                      <div className="absolute right-1/4 top-0 h-5 w-px bg-[#DFCEB8]" />
                      {renderCmcOrgSlot({
                        label: 'អនុប្រធាន (១)',
                        role: 'VICE_CHAIR',
                        defaultCategory: 'STUDENT',
                        slotOrder: 1,
                        member: cmcVices[0] ?? null,
                        highlight: cmcStep === 2,
                      })}
                      {renderCmcOrgSlot({
                        label: 'អនុប្រធាន (២)',
                        role: 'VICE_CHAIR',
                        defaultCategory: 'STUDENT',
                        slotOrder: 2,
                        member: cmcVices[1] ?? null,
                        highlight: cmcStep === 2,
                      })}
                    </div>

                    {/* Vertical Connector 2 */}
                    <div className="h-6 w-px bg-[#DFCEB8]" />
                    <div className="h-px w-[88%] bg-[#DFCEB8]" />

                    {/* Bottom Row: Members (1)-(4) */}
                    <div className="mt-5 grid w-full grid-cols-4 gap-3">
                      {[1, 2, 3, 4].map((num) => (
                        <div key={num}>
                          {renderCmcOrgSlot({
                            label: `សមាជិក (${toKhmerDigits(num)})`,
                            role: 'MEMBER',
                            defaultCategory: 'STUDENT',
                            slotOrder: num,
                            subViceChair: num <= 2 ? 'ទី1' : 'ទី2',
                            member: cmcRegularMembers[num - 1] ?? null,
                            highlight: cmcStep === 3,
                          })}
                        </div>
                      ))}
                    </div>

                    {/* Optional Secretary & Extra Members */}
                    <div className="mt-4 flex w-full flex-wrap items-center justify-center gap-3">
                      {cmcSecretary ? (
                        <div className="w-[210px]">
                          {renderCmcOrgSlot({
                            label: 'លេខា',
                            role: 'SECRETARY',
                            defaultCategory: 'STUDENT',
                            member: cmcSecretary,
                            highlight: cmcStep === 3,
                          })}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openCmcAdd('SECRETARY', 'STUDENT')}
                          className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[#D5C3AA] bg-white px-3 py-1.5 text-xs font-semibold text-[#6A5248] hover:border-[#721821] hover:text-[#721821]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          លេខា (Optional)
                        </button>
                      )}

                      {cmcRegularMembers.slice(4).map((extra) => (
                        <div key={extra.id} className="w-[210px]">
                          {renderCmcOrgSlot({
                            label: 'សមាជិក',
                            role: 'MEMBER',
                            defaultCategory: 'PARENT',
                            member: extra,
                          })}
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() => openCmcAdd('MEMBER', 'PARENT')}
                        className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[#D5C3AA] bg-white px-3 py-1.5 text-xs font-semibold text-[#721821] hover:border-[#721821] hover:bg-[#FAF5EC]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        បន្ថែមសមាជិក
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                /* Exact 9-column Official Template Table Preview */
                <div className="overflow-x-auto rounded-xl border border-[#E8DAC6]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E8DAC6] bg-[#FAF5EC] font-semibold text-[#4A2520]">
                        {CMC_TEMPLATE_HEADERS.map((h) => (
                          <th key={h} className="whitespace-nowrap px-3 py-2.5">
                            {h}
                          </th>
                        ))}
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">សកម្មភាព</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0E6D8]">
                      {activeClassCmcMembers.map((m, idx) => (
                        <tr key={m.id} className="hover:bg-[#FDF9F3]">
                          <td className="px-3 py-2.5 font-bold text-[#721821]">{m.classCode}</td>
                          <td className="px-3 py-2.5 tabular-nums">{idx + 1}</td>
                          <td className="px-3 py-2.5 font-semibold text-[#2B1512]">{m.fullName}</td>
                          <td className="px-3 py-2.5">{m.gender === 'F' ? 'ស្រី' : 'ប្រុស'}</td>
                          <td className="px-3 py-2.5 font-medium text-[#721821]">
                            {CMC_ROLE_LABELS_KM[m.role]}
                          </td>
                          <td className="px-3 py-2.5">{CMC_CATEGORY_LABELS_KM[m.category]}</td>
                          <td className="px-3 py-2.5">{m.subViceChair || '—'}</td>
                          <td className="px-3 py-2.5 font-mono tabular-nums">{m.phone || '—'}</td>
                          <td className="px-3 py-2.5 text-[#6A5248]">{m.duties || m.notes || '—'}</td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openCmcEdit(m)}
                                className="rounded-md border border-[#DFCEB8] p-1 text-[#721821]"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteCmcMember(m.id)}
                                className="rounded-md p-1 text-[#7A6258] hover:text-rose-700"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {activeClassCmcMembers.length === 0 && (
                        <tr>
                          <td colSpan={10} className="px-4 py-8 text-center text-[#7A6258]">
                            មិនទាន់មានសមាជិក គ.គ.ថ សម្រាប់ថ្នាក់ {activeClassCode} ទេ។
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Meeting Record Modal */}
      {meetingModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={saveMeeting}
            className="w-full max-w-lg overflow-hidden rounded-xl border border-[#E8DAC6] bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[#E8DAC6] bg-[#FAF5EC] px-5 py-4">
              <h2 className="text-base font-bold text-[#2B1512]">
                {meetingModal.editingId ? 'កែប្រែកំណត់ហេតុប្រជុំ' : 'កត់ត្រាប្រជុំថ្មី'}
              </h2>
              <button
                type="button"
                onClick={() => setMeetingModal(null)}
                className="text-[#7A6258] hover:text-[#2B1512]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3.5 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">លើកទី</span>
                  <input
                    type="number"
                    min={1}
                    value={meetingDraft.meetingNumber}
                    onChange={(e) =>
                      setMeetingDraft({ ...meetingDraft, meetingNumber: Number(e.target.value) || 1 })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm font-mono"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs font-semibold text-[#4A2520]">កាលបរិច្ឆេទ</span>
                  <div className="mt-1 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={meetingDraft.date}
                      onChange={(e) => setMeetingDraft({ ...meetingDraft, date: e.target.value })}
                      placeholder="10/15/2026"
                      className="w-full min-w-0 rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm font-mono"
                    />
                    <div className="relative shrink-0">
                      <input
                        type="date"
                        value={toDateInputValue(meetingDraft.date)}
                        onChange={(e) => {
                          const f = fromDateInputValue(e.target.value);
                          if (f) setMeetingDraft({ ...meetingDraft, date: f });
                        }}
                        aria-label="Pick meeting date"
                        className="h-[40px] w-[40px] cursor-pointer rounded-lg border border-[#E3D5C1] bg-[#FAF5EC] text-transparent [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0"
                      />
                      <Calendar className="pointer-events-none absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 text-[#721821]" />
                    </div>
                  </div>
                </label>
              </div>
              <label className="block">
                <span className="text-xs font-semibold text-[#4A2520]">ចំណងជើងប្រជុំ</span>
                <input
                  value={meetingDraft.title}
                  onChange={(e) => setMeetingDraft({ ...meetingDraft, title: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">អ្នកចូលរួមសរុប</span>
                  <input
                    type="number"
                    min={0}
                    value={meetingDraft.attendeesCount}
                    onChange={(e) =>
                      setMeetingDraft({ ...meetingDraft, attendeesCount: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#4A2520]">អ្នកចូលរួមស្រី</span>
                  <input
                    type="number"
                    min={0}
                    value={meetingDraft.femaleAttendeesCount}
                    onChange={(e) =>
                      setMeetingDraft({ ...meetingDraft, femaleAttendeesCount: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm font-mono"
                  />
                </label>
              </div>
              <label className="block">
                <span className="text-xs font-semibold text-[#4A2520]">របៀបវារៈ</span>
                <textarea
                  rows={2}
                  value={meetingDraft.agenda}
                  onChange={(e) => setMeetingDraft({ ...meetingDraft, agenda: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[#4A2520]">សេចក្តីសម្រេច / លទ្ធផល</span>
                <textarea
                  rows={2}
                  value={meetingDraft.decisions}
                  onChange={(e) => setMeetingDraft({ ...meetingDraft, decisions: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E3D5C1] px-3 py-2 text-sm"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-[#E8DAC6] bg-[#FAF5EC] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setMeetingModal(null)}
                className="rounded-lg border border-[#DFCEB8] bg-white px-4 py-2 text-xs font-semibold text-[#4A2520]"
              >
                បោះបង់
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118]"
              >
                រក្សាទុក
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Guide Modal */}
      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-xl border border-[#E8DAC6] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E8DAC6] bg-[#FAF5EC] px-5 py-4">
              <h2 className="text-base font-bold text-[#2B1512]">
                សេចក្តីណែនាំ គ.គ.ស និង គ.គ.ថ (MoEYS)
              </h2>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="text-[#7A6258] hover:text-[#2B1512]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs leading-relaxed text-[#4A322A]">
              <p>
                <strong className="text-[#721821]">Auto-Generate គ.គ.ថ៖</strong>{' '}
                ជ្រើសរើសគ្រូបន្ទុកថ្នាក់ (ឬគ្រូបង្រៀនក្នុងថ្នាក់) ធ្វើជា <strong>ប្រធាន គ.គ.ថ</strong>,
                ជ្រើសឈ្មោះមាតាបិតាចៃដន្យធ្វើជា <strong>ប្រធានកិត្តិយស</strong> និងជ្រើសសិស្សពិន្ទុខ្ពស់បំផុត ៦ នាក់
                ពីខែ/ឆមាសចុងក្រោយដែលមានពិន្ទុ ធ្វើជា <strong>អនុប្រធាន (២ នាក់)</strong> និង <strong>សមាជិក (៤ នាក់)</strong>។
              </p>
              <p>
                <strong className="text-[#721821]">ទម្រង់នាំចេញ ៩ ជួរឈរ៖</strong>{' '}
                Excel (.xlsx) និង Google Sheet រួមបញ្ចូលផ្ទាំង <strong>សមាជិក គ.គ.ថ</strong> និងផ្ទាំង{' '}
                <strong>ជម្រើស</strong> ពេញលេញតាមគំរូផ្លូវការ។
              </p>
            </div>
            <div className="flex justify-end border-t border-[#E8DAC6] bg-[#FAF5EC] px-5 py-3">
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="rounded-lg bg-[#721821] px-4 py-1.5 text-xs font-semibold text-white"
              >
                យល់ព្រម
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offscreen A4 PDF Render Container */}
      {pdfPayload && (
        <div
          ref={pdfContainerRef}
          aria-hidden="true"
          className="pointer-events-none fixed left-[-99999px] top-0 bg-white"
        >
          {pdfPages.map((pageRows, pageIdx) => (
            <div
              key={pageIdx}
              data-cmc-pdf-page="true"
              className="w-[794px] bg-white px-8 py-8 text-[#1E1412]"
              style={{ minHeight: '1123px' }}
            >
              {pageIdx === 0 && (
                <div className="mb-4 flex flex-col items-center border-b border-[#D8C7B2] pb-3 text-center">
                  <img
                    src={SCHOOL_LOGO_URL}
                    alt={SCHOOL_NAME_KM}
                    referrerPolicy="no-referrer"
                    className="mb-1.5 h-12 w-12 object-contain"
                  />
                  <p className="text-xs font-semibold">ព្រះរាជាណាចក្រកម្ពុជា</p>
                  <p className="text-xs font-semibold">ជាតិ សាសនា ព្រះមហាក្សត្រ</p>
                  <h2 className="mt-1.5 text-base font-bold text-[#721821]">
                    {pdfPayload.subtitle}
                  </h2>
                  <p className="text-[11px] text-[#5A423A]">
                    {SCHOOL_NAME_KM} · ឆ្នាំសិក្សា {academicYear}
                  </p>
                </div>
              )}

              <table className="w-full border-collapse border border-[#CBB59B] text-left text-[11px]">
                <thead>
                  <tr className="bg-[#FAF5EC] font-bold text-[#4A2520]">
                    {CMC_TEMPLATE_HEADERS.map((h) => (
                      <th key={h} className="border border-[#CBB59B] px-2 py-1.5 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pageRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="border border-[#CBB59B] px-3 py-6 text-center text-[#7A6258]"
                      >
                        មិនទាន់មានទិន្នន័យសមាជិក គ.គ.ថ
                      </td>
                    </tr>
                  ) : (
                    pageRows.map((row, ri) => (
                      <tr key={ri}>
                        {row.map((cell, ci) => (
                          <td
                            key={ci}
                            className={`border border-[#CBB59B] px-2 py-1.5 ${
                              ci === 0 ? 'font-bold text-[#721821]' : ''
                            }`}
                          >
                            {cell || ''}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

              <div className="mt-3 flex items-center justify-between text-[10px] text-[#7A6258]">
                <span>{SCHOOL_NAME_KM} · {academicYear}</span>
                <span>
                  ទំព័រ {pageIdx + 1}/{pdfPages.length}
                </span>
              </div>

              {pageIdx === pdfPages.length - 1 && (
                <div className="mt-8 grid grid-cols-3 gap-6 text-center text-xs">
                  <div>
                    <p className="font-semibold">បានឃើញ និងឯកភាព</p>
                    <p className="mt-1 font-bold">នាយកសាលា</p>
                    <div className="h-14" />
                    <p className="text-[11px] text-[#6A5248]">ហត្ថលេខា និងត្រា</p>
                  </div>
                  <div>
                    <p className="font-semibold">ប្រធានគណៈកម្មការ</p>
                    <p className="mt-1 font-bold">ប្រធាន គ.គ.ស</p>
                    <div className="h-14" />
                    <p className="text-[11px] text-[#6A5248]">
                      {chair?.fullName || '.......................'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold">អ្នកធ្វើរបាយការណ៍</p>
                    <p className="mt-1 font-bold">លេខា គ.គ.ស</p>
                    <div className="h-14" />
                    <p className="text-[11px] text-[#6A5248]">
                      {secretary?.fullName || '.......................'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
