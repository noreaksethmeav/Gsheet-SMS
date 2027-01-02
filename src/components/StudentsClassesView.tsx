import { useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { TRACK_LABELS } from '../constants/moeys';
import type {
  ClassStatus,
  GenderType,
  SchoolClass,
  SchoolDatabase,
  ShiftType,
  Student,
  TeacherProfile,
  TrackType,
} from '../types/school';
import {
  OFFICIAL_COMMUNITY_ROSTERS,
  applyCommunityRosterImport,
  applyCommunityRostersBatch,
  parseCommunityRosterCsv,
} from '../utils/communityRosterImport';
import {
  buildStudentsExportRows,
  downloadDelimitedCsv,
  parseStudentsSheetRows,
} from '../utils/dataExchange';
import { STUDENT_SHEET_HEADERS, extractGradeFromClassCode } from '../utils/sheetsApi';
import { parseCsvRows } from '../utils/teacherCsv';
import { ConfirmModal } from './ConfirmModal';

export function StudentsClassesView({
  db,
  onSaveStudents,
  onSaveClasses,
  onImportStudentsBundle,
}: {
  db: SchoolDatabase;
  onSaveStudents: (next: Student[], msg: string) => Promise<void>;
  onSaveClasses: (next: SchoolClass[], msg: string) => Promise<void>;
  onImportStudentsBundle?: (
    nextStudents: Student[],
    nextClasses: SchoolClass[],
    nextTeachers: TeacherProfile[],
    msg: string
  ) => Promise<void>;
}) {
  const [tab, setTab] = useState<'students' | 'classes'>('students');
  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [classFilter, setClassFilter] = useState('ALL');

  // Multi-select state (works on both Students & Classes tabs)
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const [selectedClassCodes, setSelectedClassCodes] = useState<Set<string>>(new Set());

  // Bulk edit modals
  const [bulkEditStudentsOpen, setBulkEditStudentsOpen] = useState(false);
  const [bulkStudentGrade, setBulkStudentGrade] = useState<string>('KEEP');
  const [bulkStudentClass, setBulkStudentClass] = useState<string>('KEEP');
  const [bulkStudentStatus, setBulkStudentStatus] = useState<string>('KEEP');

  const [bulkEditClassesOpen, setBulkEditClassesOpen] = useState(false);
  const [bulkClassTrack, setBulkClassTrack] = useState<string>('KEEP');
  const [bulkClassShift, setBulkClassShift] = useState<string>('KEEP');
  const [bulkClassStatus, setBulkClassStatus] = useState<string>('KEEP');

  // Single record modal state
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [isNewStudent, setIsNewStudent] = useState(false);
  const [pendingDeleteStudent, setPendingDeleteStudent] = useState<Student | null>(null);

  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null);
  const [isNewClass, setIsNewClass] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    details: string[];
    confirmLabel?: string;
    tone?: 'emerald' | 'amber' | 'danger';
    run: () => Promise<void>;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.students.filter((s) => {
      const gradeVal = s.grade || extractGradeFromClassCode(s.classCode);
      if (gradeFilter !== 'ALL' && String(gradeVal) !== gradeFilter) return false;
      if (classFilter !== 'ALL' && s.classCode !== classFilter) return false;
      if (q) {
        const hay = [
          s.studentId,
          s.khmerName,
          s.englishName,
          s.classCode,
          String(gradeVal || ''),
          s.guardianName,
          s.guardianPhone || s.phone,
          s.status,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [db.students, gradeFilter, classFilter, search]);

  const studentCountsByClass = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of db.students) {
      if (s.status === 'ACTIVE') m.set(s.classCode, (m.get(s.classCode) ?? 0) + 1);
    }
    return m;
  }, [db.students]);

  const availableClassesForGrade = useMemo(() => {
    if (gradeFilter === 'ALL') return db.classes;
    return db.classes.filter((c) => String(c.grade) === gradeFilter);
  }, [db.classes, gradeFilter]);

  // Multi-select helpers
  const allFilteredStudentsSelected =
    filteredStudents.length > 0 &&
    filteredStudents.every((st) => selectedStudentIds.has(st.studentId));
  const allClassesSelected =
    db.classes.length > 0 && db.classes.every((c) => selectedClassCodes.has(c.classCode));

  const toggleMultiSelectMode = () => {
    setMultiSelectMode((prev) => {
      if (prev) {
        setSelectedStudentIds(new Set());
        setSelectedClassCodes(new Set());
      }
      return !prev;
    });
  };

  const toggleStudentSelection = (id: string) => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllFilteredStudents = () => {
    if (allFilteredStudentsSelected) {
      setSelectedStudentIds((prev) => {
        const next = new Set(prev);
        for (const st of filteredStudents) next.delete(st.studentId);
        return next;
      });
    } else {
      setSelectedStudentIds((prev) => {
        const next = new Set(prev);
        for (const st of filteredStudents) next.add(st.studentId);
        return next;
      });
    }
  };

  const toggleClassSelection = (code: string) => {
    setSelectedClassCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const toggleAllClasses = () => {
    if (allClassesSelected) {
      setSelectedClassCodes(new Set());
    } else {
      setSelectedClassCodes(new Set(db.classes.map((c) => c.classCode)));
    }
  };

  const openNewStudent = () => {
    const defaultClass = db.classes[0]?.classCode ?? '';
    setIsNewStudent(true);
    setEditingStudent({
      studentId: '',
      khmerName: '',
      englishName: '',
      gender: 'M',
      dob: '',
      grade: extractGradeFromClassCode(defaultClass) || 7,
      classCode: defaultClass,
      guardianName: '',
      guardianPhone: '',
      status: 'ACTIVE',
      phone: '',
    });
  };

  const openNewClass = () => {
    setIsNewClass(true);
    setEditingClass({
      classCode: '',
      grade: 10,
      section: '',
      track: 'general',
      shift: 'BOTH',
      status: 'ACTIVE',
      homeroomTeacherId: '',
      maxStudents: 45,
      academicYear: db.config.activeAcademicYear,
      roomName: '',
    });
  };

  const handleSaveStudentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent || !editingStudent.studentId.trim() || !editingStudent.khmerName.trim()) {
      return;
    }
    const cleanPhone = (editingStudent.guardianPhone ?? editingStudent.phone ?? '').trim();
    const cleanClass = editingStudent.classCode.trim().toUpperCase();
    const cleanGrade =
      editingStudent.grade >= 7 && editingStudent.grade <= 12
        ? editingStudent.grade
        : extractGradeFromClassCode(cleanClass);
    setConfirmAction({
      title: isNewStudent ? 'Add Student to Google Sheets?' : 'Update Student Record?',
      description: `${isNewStudent ? 'Adds' : 'Updates'} ${editingStudent.khmerName} (${editingStudent.studentId}) in the Students tab.`,
      details: [
        `Grade: ${cleanGrade || '—'} · Class: ${cleanClass}`,
        `Gender: ${editingStudent.gender} · Status: ${editingStudent.status.toLowerCase()}`,
        cleanPhone ? `Guardian Phone: ${cleanPhone}` : 'Guardian Phone: —',
      ],
      run: async () => {
        const clean: Student = {
          ...editingStudent,
          studentId: editingStudent.studentId.trim().toUpperCase(),
          khmerName: editingStudent.khmerName.trim(),
          englishName: editingStudent.englishName.trim(),
          dob: editingStudent.dob.trim(),
          grade: cleanGrade,
          classCode: cleanClass,
          guardianName: (editingStudent.guardianName ?? '').trim(),
          guardianPhone: cleanPhone,
          phone: cleanPhone,
        };
        const next = isNewStudent
          ? [...db.students, clean]
          : db.students.map((s) => (s.studentId === clean.studentId ? clean : s));
        await onSaveStudents(
          next,
          `${isNewStudent ? 'Added' : 'Updated'} student ${clean.studentId}`
        );
        setEditingStudent(null);
      },
    });
  };

  const handleSaveClassSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClass || !editingClass.classCode.trim()) return;
    const cleanCode = editingClass.classCode.trim().toUpperCase();
    setConfirmAction({
      title: isNewClass ? 'Create Class Section?' : 'Update Class Section?',
      description: `${isNewClass ? 'Creates' : 'Updates'} class ${cleanCode} in the Classes tab.`,
      details: [
        `Grade ${editingClass.grade} · ${TRACK_LABELS[editingClass.track].en}`,
        `Shift: ${editingClass.shift} · Status: ${editingClass.status}`,
      ],
      run: async () => {
        const clean: SchoolClass = {
          ...editingClass,
          classCode: cleanCode,
          roomName: editingClass.roomName.trim() || `RM-${cleanCode}`,
        };
        const next = isNewClass
          ? [...db.classes, clean]
          : db.classes.map((c) => (c.classCode === clean.classCode ? clean : c));
        await onSaveClasses(next, `${isNewClass ? 'Created' : 'Updated'} class ${cleanCode}`);
        setEditingClass(null);
      },
    });
  };

  const openCommunityRosterConfirm = (
    roster: ReturnType<typeof parseCommunityRosterCsv>,
    sourceLabel: string
  ) => {
    if (!roster) return;
    const plan = applyCommunityRosterImport(db, roster);
    const hrLabel = plan.matchedTeacherId
      ? `${plan.matchedTeacherName} (${plan.matchedTeacherId})`
      : plan.matchedTeacherName
        ? `${plan.matchedTeacherName} (not found in Teachers tab)`
        : '—';
    setConfirmAction({
      title: `Import Class ${plan.classCode} (${plan.totalInRoster} Students)?`,
      description: `Merges ${plan.totalInRoster} student(s) into Google Sheets (Students tab) and syncs Class ${plan.classCode} with homeroom teacher (1-to-1) in Classes & Teachers tabs.`,
      details: [
        `Source: ${sourceLabel}`,
        `StudentCode: ${plan.firstAssignedCode} – ${plan.lastAssignedCode}${plan.renumberedCount > 0 ? ` (${plan.renumberedCount} temporary IDs upgraded)` : ''}`,
        `Added: ${plan.addedCount} · Updated: ${plan.updatedCount} · Gender: ${plan.maleCount}M / ${plan.femaleCount}F`,
        `Homeroom Teacher (បន្ទុកថ្នាក់): ${hrLabel}`,
        plan.createdClass
          ? `Class ${plan.classCode} will be created automatically in Classes tab.`
          : `Class ${plan.classCode} will be kept ACTIVE with capacity ≥ ${plan.totalInRoster}.`,
      ],
      confirmLabel: `Import ${plan.classCode} (${plan.totalInRoster})`,
      tone: 'emerald',
      run: async () => {
        const msg = `Imported Class ${plan.classCode} (${plan.totalInRoster} students · ${plan.firstAssignedCode}–${plan.lastAssignedCode})`;
        if (onImportStudentsBundle) {
          await onImportStudentsBundle(
            plan.nextStudents,
            plan.nextClasses,
            plan.nextTeachers,
            msg
          );
        } else {
          await onSaveStudents(plan.nextStudents, msg);
          await onSaveClasses(plan.nextClasses, `Synced Class ${plan.classCode} homeroom`);
        }
      },
    });
  };

  const handleImportCommunityRosters = () => {
    const batch = applyCommunityRostersBatch(db, OFFICIAL_COMMUNITY_ROSTERS);
    const details = batch.perClass.map((res, idx) => {
      const footerNote = OFFICIAL_COMMUNITY_ROSTERS[idx]?.footerHomeroomTeacherNote;
      const hr = res.matchedTeacherId
        ? `${res.matchedTeacherName} (${res.matchedTeacherId})`
        : res.matchedTeacherName || '—';
      const noteSuffix = footerNote ? ` · ${footerNote}` : '';
      return `${res.classCode}: ${res.totalInRoster} (${res.firstAssignedCode}–${res.lastAssignedCode}) · ${res.maleCount}M/${res.femaleCount}F · HR: ${hr}${noteSuffix}`;
    });
    setConfirmAction({
      title: `Import / Fix StudentCodes for 7A, 8A & 9A (${batch.totalStudents} Students)?`,
      description: `Continues your database StudentCode sequence (${batch.firstAssignedCode} – ${batch.lastAssignedCode}) and syncs Classes & Teachers strictly 1-to-1.`,
      details: [
        `StudentCode: ${batch.firstAssignedCode} – ${batch.lastAssignedCode}${batch.totalRenumbered > 0 ? ` (${batch.totalRenumbered} temporary IDs upgraded)` : ''}`,
        `Added: ${batch.totalAdded} · Updated: ${batch.totalUpdated}`,
        ...details,
      ],
      confirmLabel: batch.totalRenumbered > 0
        ? `Fix IDs & Sync (${batch.totalRenumbered})`
        : `Import 7A/8A/9A (${batch.totalStudents})`,
      tone: 'emerald',
      run: async () => {
        const msg = batch.totalRenumbered > 0
          ? `Upgraded ${batch.totalRenumbered} StudentCodes (${batch.firstAssignedCode}–${batch.lastAssignedCode})`
          : `Imported 7A/8A/9A (${batch.firstAssignedCode}–${batch.lastAssignedCode})`;
        if (onImportStudentsBundle) {
          await onImportStudentsBundle(
            batch.nextStudents,
            batch.nextClasses,
            batch.nextTeachers,
            msg
          );
        } else {
          await onSaveStudents(batch.nextStudents, msg);
          await onSaveClasses(batch.nextClasses, 'Synced 7A/8A/9A homerooms');
        }
      },
    });
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      const rows = parseCsvRows(text);
      const communityRoster = parseCommunityRosterCsv(rows, classFilter !== 'ALL' ? classFilter : '');
      if (communityRoster) {
        openCommunityRosterConfirm(communityRoster, file.name);
        return;
      }
      const imported = parseStudentsSheetRows(rows, db.classes[0]?.classCode ?? '7A');
      if (imported.length === 0) return;
      setConfirmAction({
        title: `Import ${imported.length.toLocaleString()} Students from CSV?`,
        description: `Adds or updates ${imported.length.toLocaleString()} student row(s) in your Google Sheets Students tab using the exact 10-column schema.`,
        details: [
          `File: ${file.name}`,
          `Columns: ${STUDENT_SHEET_HEADERS.join(', ')}`,
        ],
        run: async () => {
          const map = new Map(db.students.map((s) => [s.studentId, s]));
          imported.forEach((st) => map.set(st.studentId, st));
          await onSaveStudents(
            Array.from(map.values()),
            `Imported ${imported.length.toLocaleString()} students from CSV`
          );
        },
      });
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleExportStudentsCsv = () => {
    downloadDelimitedCsv(
      `students_${db.config.activeAcademicYear}.csv`,
      buildStudentsExportRows(db),
      ','
    );
  };

  const handleBulkEditStudentsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const count = selectedStudentIds.size;
    if (count === 0) return;
    const changes: string[] = [];
    if (bulkStudentGrade !== 'KEEP') changes.push(`Grade → ${bulkStudentGrade}`);
    if (bulkStudentClass !== 'KEEP') changes.push(`Class → ${bulkStudentClass}`);
    if (bulkStudentStatus !== 'KEEP') changes.push(`Status → ${bulkStudentStatus.toLowerCase()}`);
    if (changes.length === 0) return;

    setBulkEditStudentsOpen(false);
    setConfirmAction({
      title: `Update ${count.toLocaleString()} Selected Student(s)?`,
      description: 'Applies your selected changes to all checked student records and saves directly to Google Sheets.',
      details: changes,
      confirmLabel: `Update ${count.toLocaleString()} Students`,
      tone: 'amber',
      run: async () => {
        const next = db.students.map((s) => {
          if (!selectedStudentIds.has(s.studentId)) return s;
          const nextClass = bulkStudentClass !== 'KEEP' ? bulkStudentClass : s.classCode;
          const nextGrade =
            bulkStudentGrade !== 'KEEP'
              ? Number(bulkStudentGrade)
              : bulkStudentClass !== 'KEEP'
                ? extractGradeFromClassCode(nextClass) || s.grade
                : s.grade;
          const nextStatus =
            bulkStudentStatus !== 'KEEP'
              ? (bulkStudentStatus as Student['status'])
              : s.status;
          return { ...s, grade: nextGrade, classCode: nextClass, status: nextStatus };
        });
        await onSaveStudents(next, `Bulk updated ${count.toLocaleString()} student record(s)`);
        setSelectedStudentIds(new Set());
        setBulkStudentGrade('KEEP');
        setBulkStudentClass('KEEP');
        setBulkStudentStatus('KEEP');
      },
    });
  };

  const handleBulkEditClassesSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const count = selectedClassCodes.size;
    if (count === 0) return;
    const changes: string[] = [];
    if (bulkClassTrack !== 'KEEP') changes.push(`Track → ${bulkClassTrack}`);
    if (bulkClassShift !== 'KEEP') changes.push(`Shift → ${bulkClassShift}`);
    if (bulkClassStatus !== 'KEEP') changes.push(`Status → ${bulkClassStatus}`);
    if (changes.length === 0) return;

    setBulkEditClassesOpen(false);
    setConfirmAction({
      title: `Update ${count} Selected Class(es)?`,
      description: 'Applies changes to all checked class sections and saves to Google Sheets.',
      details: changes,
      confirmLabel: `Update ${count} Classes`,
      tone: 'amber',
      run: async () => {
        const next = db.classes.map((c) => {
          if (!selectedClassCodes.has(c.classCode)) return c;
          return {
            ...c,
            track: bulkClassTrack !== 'KEEP' ? (bulkClassTrack as TrackType) : c.track,
            shift: bulkClassShift !== 'KEEP' ? (bulkClassShift as ShiftType) : c.shift,
            status: bulkClassStatus !== 'KEEP' ? (bulkClassStatus as ClassStatus) : c.status,
          };
        });
        await onSaveClasses(next, `Bulk updated ${count} class section(s)`);
        setSelectedClassCodes(new Set());
        setBulkClassTrack('KEEP');
        setBulkClassShift('KEEP');
        setBulkClassStatus('KEEP');
      },
    });
  };

  const handleDeleteSelectedStudents = () => {
    const count = selectedStudentIds.size;
    if (count === 0) return;
    setConfirmAction({
      title: `Delete ${count.toLocaleString()} Selected Student(s)?`,
      description: `Permanently removes ${count.toLocaleString()} selected student row(s) from the Google Sheets Students tab.`,
      details: ['This action updates Google Sheets immediately and cannot be undone.'],
      confirmLabel: `Delete ${count.toLocaleString()} Selected`,
      tone: 'danger',
      run: async () => {
        const next = db.students.filter((s) => !selectedStudentIds.has(s.studentId));
        await onSaveStudents(next, `Deleted ${count.toLocaleString()} selected student(s)`);
        setSelectedStudentIds(new Set());
      },
    });
  };

  const handleDeleteAllStudents = () => {
    const count = db.students.length;
    if (count === 0) return;
    setConfirmAction({
      title: `Delete ALL ${count.toLocaleString()} Student Records?`,
      description:
        'Clears every student row in your live Google Sheet Students tab while keeping the 10-column header row intact.',
      details: [
        `Headers preserved: ${STUDENT_SHEET_HEADERS.join(', ')}`,
        'Classes, Teachers, Scores, and Accounts tabs remain untouched.',
      ],
      confirmLabel: `Delete All ${count.toLocaleString()} Students`,
      tone: 'danger',
      run: async () => {
        await onSaveStudents([], `Cleared all ${count.toLocaleString()} student records`);
        setSelectedStudentIds(new Set());
        setMultiSelectMode(false);
      },
    });
  };

  const handleDeleteSelectedClasses = () => {
    const count = selectedClassCodes.size;
    if (count === 0) return;
    setConfirmAction({
      title: `Delete ${count} Selected Class(es)?`,
      description: `Permanently removes ${count} selected class section(s) from Google Sheets.`,
      details: Array.from(selectedClassCodes).slice(0, 8),
      confirmLabel: `Delete ${count} Selected`,
      tone: 'danger',
      run: async () => {
        const next = db.classes.filter((c) => !selectedClassCodes.has(c.classCode));
        await onSaveClasses(next, `Deleted ${count} selected class section(s)`);
        setSelectedClassCodes(new Set());
      },
    });
  };

  const handleDeleteAllClasses = () => {
    const count = db.classes.length;
    if (count === 0) return;
    setConfirmAction({
      title: `Delete ALL ${count} Class Sections?`,
      description: 'Clears every row in your Google Sheet Classes tab while keeping the column header row intact.',
      details: ['This action cannot be undone.'],
      confirmLabel: `Delete All ${count} Classes`,
      tone: 'danger',
      run: async () => {
        await onSaveClasses([], `Cleared all ${count} class sections`);
        setSelectedClassCodes(new Set());
        setMultiSelectMode(false);
      },
    });
  };

  const activeSelectedCount =
    tab === 'students' ? selectedStudentIds.size : selectedClassCodes.size;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">៣. សិស្ស និងថ្នាក់រៀន</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Students &amp; Classes
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {db.students.filter((s) => s.status === 'ACTIVE').length.toLocaleString()} active students ·{' '}
            {db.classes.filter((c) => c.status === 'ACTIVE').length} active / {db.classes.length} total sections
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setTab('students')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === 'students'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Students ({db.students.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('classes')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === 'classes'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Classes ({db.classes.length})
            </button>
          </div>

          <button
            type="button"
            onClick={toggleMultiSelectMode}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              multiSelectMode
                ? 'border-[#721821] bg-[#721821] text-white hover:bg-[#5B1118]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {multiSelectMode ? (
              <CheckSquare className="h-3.5 w-3.5" />
            ) : (
              <Square className="h-3.5 w-3.5" />
            )}
            Multi-Select
          </button>

          {tab === 'students' ? (
            <>
              <button
                type="button"
                onClick={handleImportCommunityRosters}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-600/40 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-100 whitespace-nowrap shrink-0"
                title="នាំចូលសិស្សថ្នាក់ 7A (45), 8A (40), 9A (39) សរុប 124 នាក់ និងភ្ជាប់គ្រូបន្ទុកថ្នាក់ 1-to-1"
              >
                <Sparkles className="h-3.5 w-3.5" />
                នាំចូល 7A/8A/9A (124)
              </button>
              <button
                type="button"
                onClick={handleExportStudentsCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0">
                <Upload className="h-3.5 w-3.5" />
                Import CSV
                <input type="file" accept=".csv" onChange={handleCsvUpload} className="hidden" />
              </label>
              <button
                type="button"
                onClick={openNewStudent}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Student
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={openNewClass}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Class
            </button>
          )}
        </div>
      </div>

      {/* Multi-Select Bulk Actions Bar */}
      {multiSelectMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D4A56A] bg-[#FFFCF6] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-[#59131A]">
              {activeSelectedCount.toLocaleString()} selected
            </span>
            <button
              type="button"
              onClick={tab === 'students' ? toggleAllFilteredStudents : toggleAllClasses}
              className="rounded-md border border-[#DFCEB8] bg-white px-2.5 py-1 font-medium text-[#4A2520] hover:bg-[#FAF5EC]"
            >
              {tab === 'students'
                ? allFilteredStudentsSelected
                  ? `Deselect All (${filteredStudents.length})`
                  : `Select All Filtered (${filteredStudents.length})`
                : allClassesSelected
                  ? `Deselect All (${db.classes.length})`
                  : `Select All (${db.classes.length})`}
            </button>
            {activeSelectedCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  tab === 'students'
                    ? setSelectedStudentIds(new Set())
                    : setSelectedClassCodes(new Set())
                }
                className="rounded-md px-2 py-1 font-medium text-slate-500 hover:text-slate-900"
              >
                Clear Selection
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={activeSelectedCount === 0}
              onClick={() =>
                tab === 'students'
                  ? setBulkEditStudentsOpen(true)
                  : setBulkEditClassesOpen(true)
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-45 whitespace-nowrap"
            >
              <Pencil className="h-3.5 w-3.5" />
              Bulk Edit ({activeSelectedCount})
            </button>
            <button
              type="button"
              disabled={activeSelectedCount === 0}
              onClick={
                tab === 'students'
                  ? handleDeleteSelectedStudents
                  : handleDeleteSelectedClasses
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-45 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Selected ({activeSelectedCount})
            </button>
            <button
              type="button"
              disabled={tab === 'students' ? db.students.length === 0 : db.classes.length === 0}
              onClick={
                tab === 'students' ? handleDeleteAllStudents : handleDeleteAllClasses
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-45 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete All ({tab === 'students' ? db.students.length : db.classes.length})
            </button>
          </div>
        </div>
      )}

      {tab === 'students' ? (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code, name, class, or guardian phone..."
                className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
            <select
              value={gradeFilter}
              onChange={(e) => {
                setGradeFilter(e.target.value);
                setClassFilter('ALL');
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
            >
              <option value="ALL">All Grades</option>
              {[7, 8, 9, 10, 11, 12].map((g) => (
                <option key={g} value={String(g)}>
                  Grade {g}
                </option>
              ))}
            </select>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
            >
              <option value="ALL">All Classes</option>
              {availableClassesForGrade.map((c) => (
                <option key={c.classCode} value={c.classCode}>
                  {c.classCode}
                </option>
              ))}
            </select>
            <p className="ml-auto font-mono text-xs tabular-nums text-slate-500">
              Showing {filteredStudents.length.toLocaleString()} of {db.students.length.toLocaleString()}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    {multiSelectMode && (
                      <th className="w-10 px-3 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={allFilteredStudentsSelected}
                          onChange={toggleAllFilteredStudents}
                          aria-label="Select all visible students"
                          className="h-4 w-4 accent-[#721821] cursor-pointer"
                        />
                      </th>
                    )}
                    {STUDENT_SHEET_HEADERS.map((header) => (
                      <th key={header} className="px-3.5 py-3 whitespace-nowrap font-mono">
                        {header}
                      </th>
                    ))}
                    <th className="px-3.5 py-3 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredStudents.map((st) => {
                    const checked = selectedStudentIds.has(st.studentId);
                    const gradeVal = st.grade || extractGradeFromClassCode(st.classCode);
                    const guardianPhone = st.guardianPhone || st.phone || '';
                    return (
                      <tr
                        key={st.studentId}
                        className={checked ? 'bg-[#FDF4E7]' : 'hover:bg-slate-50'}
                      >
                        {multiSelectMode && (
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleStudentSelection(st.studentId)}
                              aria-label={`Select ${st.studentId}`}
                              className="h-4 w-4 accent-[#721821] cursor-pointer"
                            />
                          </td>
                        )}
                        <td className="px-3.5 py-2.5 font-mono text-xs text-slate-700 whitespace-nowrap">
                          {st.studentId}
                        </td>
                        <td className="px-3.5 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                          {st.khmerName}
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-600 whitespace-nowrap">
                          {st.englishName || '—'}
                        </td>
                        <td className="px-3.5 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                          {st.gender}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-xs text-slate-500 whitespace-nowrap">
                          {st.dob || '—'}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                          {gradeVal || '—'}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-xs text-slate-700 whitespace-nowrap">
                          {st.classCode}
                        </td>
                        <td className="px-3.5 py-2.5 text-xs text-slate-700 whitespace-nowrap">
                          {st.guardianName || '—'}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {guardianPhone || '—'}
                        </td>
                        <td
                          className={`px-3.5 py-2.5 font-mono text-xs font-medium whitespace-nowrap ${
                            st.status === 'ACTIVE'
                              ? 'text-emerald-700'
                              : st.status === 'TRANSFERRED'
                                ? 'text-amber-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {st.status.toLowerCase()}
                        </td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setIsNewStudent(false);
                              setEditingStudent({ ...st });
                            }}
                            className="mr-1.5 rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            aria-label="Edit student"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteStudent(st)}
                            className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                            aria-label="Delete student"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredStudents.length === 0 && (
                    <tr>
                      <td
                        colSpan={STUDENT_SHEET_HEADERS.length + (multiSelectMode ? 2 : 1)}
                        className="px-4 py-12 text-center text-sm text-slate-500"
                      >
                        No students found. Click &ldquo;Import CSV&rdquo; (10-column schema) or
                        &ldquo;Add Student&rdquo; to populate the Students tab.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  {multiSelectMode && (
                    <th className="w-10 px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={allClassesSelected}
                        onChange={toggleAllClasses}
                        aria-label="Select all classes"
                        className="h-4 w-4 accent-[#721821] cursor-pointer"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Grade</th>
                  <th className="px-4 py-3">Track</th>
                  <th className="px-4 py-3">Shift</th>
                  <th className="px-4 py-3">Room</th>
                  <th className="px-4 py-3 text-right">Students</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {db.classes.map((cls) => {
                  const checked = selectedClassCodes.has(cls.classCode);
                  return (
                    <tr
                      key={cls.classCode}
                      className={checked ? 'bg-[#FDF4E7]' : 'hover:bg-slate-50'}
                    >
                      {multiSelectMode && (
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleClassSelection(cls.classCode)}
                            aria-label={`Select class ${cls.classCode}`}
                            className="h-4 w-4 accent-[#721821] cursor-pointer"
                          />
                        </td>
                      )}
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                        {cls.classCode}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-slate-700">
                        {cls.grade}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">
                        {TRACK_LABELS[cls.track].en}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{cls.shift}</td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-500">
                        {cls.roomName}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {studentCountsByClass.get(cls.classCode) ?? 0} / {cls.maxStudents}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-xs font-medium ${
                          cls.status === 'ACTIVE' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {cls.status}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setIsNewClass(false);
                            setEditingClass({ ...cls });
                          }}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          aria-label="Edit class"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {db.classes.length === 0 && (
                  <tr>
                    <td
                      colSpan={multiSelectMode ? 9 : 8}
                      className="px-4 py-10 text-center text-sm text-slate-500"
                    >
                      No class sections yet. Click &ldquo;Add Class&rdquo; to create one.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Bulk Edit Students Modal */}
      {bulkEditStudentsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleBulkEditStudentsSubmit}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                Bulk Edit {selectedStudentIds.size.toLocaleString()} Student(s)
              </h2>
              <button
                type="button"
                onClick={() => setBulkEditStudentsOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5">
              <p className="text-xs text-slate-600">
                Choose only the fields you want to update. Fields left as &ldquo;Keep current&rdquo;
                will not be modified.
              </p>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Grade</span>
                <select
                  value={bulkStudentGrade}
                  onChange={(e) => setBulkStudentGrade(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="KEEP">Keep current</option>
                  {[7, 8, 9, 10, 11, 12].map((g) => (
                    <option key={g} value={String(g)}>
                      Grade {g}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Class</span>
                <select
                  value={bulkStudentClass}
                  onChange={(e) => setBulkStudentClass(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="KEEP">Keep current</option>
                  {db.classes.map((c) => (
                    <option key={c.classCode} value={c.classCode}>
                      {c.classCode}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Status</span>
                <select
                  value={bulkStudentStatus}
                  onChange={(e) => setBulkStudentStatus(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="KEEP">Keep current</option>
                  <option value="ACTIVE">active</option>
                  <option value="INACTIVE">inactive</option>
                  <option value="TRANSFERRED">transferred</option>
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setBulkEditStudentsOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  bulkStudentGrade === 'KEEP' &&
                  bulkStudentClass === 'KEEP' &&
                  bulkStudentStatus === 'KEEP'
                }
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Apply Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Edit Classes Modal */}
      {bulkEditClassesOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleBulkEditClassesSubmit}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                Bulk Edit {selectedClassCodes.size} Class(es)
              </h2>
              <button
                type="button"
                onClick={() => setBulkEditClassesOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5">
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Track</span>
                <select
                  value={bulkClassTrack}
                  onChange={(e) => setBulkClassTrack(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="KEEP">Keep current</option>
                  <option value="general">General</option>
                  <option value="science">Science</option>
                  <option value="social">Social</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Shift</span>
                <select
                  value={bulkClassShift}
                  onChange={(e) => setBulkClassShift(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="KEEP">Keep current</option>
                  <option value="AM">AM</option>
                  <option value="PM">PM</option>
                  <option value="BOTH">BOTH</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Status</span>
                <select
                  value={bulkClassStatus}
                  onChange={(e) => setBulkClassStatus(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="KEEP">Keep current</option>
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="SUSPENDED">SUSPENDED</option>
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setBulkEditClassesOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  bulkClassTrack === 'KEEP' &&
                  bulkClassShift === 'KEEP' &&
                  bulkClassStatus === 'KEEP'
                }
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Apply Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Single Student Modal (exact 10 columns) */}
      {editingStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveStudentSubmit}
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                {isNewStudent ? 'Add Student' : 'Edit Student'}
              </h2>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5">
              <div className="grid grid-cols-3 gap-3">
                <label className="block col-span-1">
                  <span className="text-xs font-medium text-slate-600 font-mono">StudentCode</span>
                  <input
                    required
                    disabled={!isNewStudent}
                    placeholder="CTCTK000001"
                    value={editingStudent.studentId}
                    onChange={(e) =>
                      setEditingStudent({ ...editingStudent, studentId: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono disabled:bg-slate-50"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 font-mono">Grade</span>
                  <select
                    value={String(
                      editingStudent.grade || extractGradeFromClassCode(editingStudent.classCode) || 7
                    )}
                    onChange={(e) =>
                      setEditingStudent({ ...editingStudent, grade: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm font-mono"
                  >
                    {[7, 8, 9, 10, 11, 12].map((g) => (
                      <option key={g} value={String(g)}>
                        {g}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 font-mono">Class</span>
                  <select
                    value={editingStudent.classCode}
                    onChange={(e) => {
                      const nextClass = e.target.value;
                      setEditingStudent({
                        ...editingStudent,
                        classCode: nextClass,
                        grade: extractGradeFromClassCode(nextClass) || editingStudent.grade,
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm font-mono"
                  >
                    {db.classes.map((c) => (
                      <option key={c.classCode} value={c.classCode}>
                        {c.classCode}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 font-mono">FullNameKh</span>
                  <input
                    required
                    value={editingStudent.khmerName}
                    onChange={(e) =>
                      setEditingStudent({ ...editingStudent, khmerName: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 font-mono">FullNameEn</span>
                  <input
                    value={editingStudent.englishName}
                    onChange={(e) =>
                      setEditingStudent({ ...editingStudent, englishName: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 font-mono">Gender</span>
                  <select
                    value={editingStudent.gender}
                    onChange={(e) =>
                      setEditingStudent({
                        ...editingStudent,
                        gender: e.target.value as GenderType,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm"
                  >
                    <option value="M">M</option>
                    <option value="F">F</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 font-mono">DateOfBirth</span>
                  <input
                    type="text"
                    placeholder="YYYY-MM-DD"
                    value={editingStudent.dob}
                    onChange={(e) =>
                      setEditingStudent({ ...editingStudent, dob: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 font-mono">Status</span>
                  <select
                    value={editingStudent.status}
                    onChange={(e) =>
                      setEditingStudent({
                        ...editingStudent,
                        status: e.target.value as Student['status'],
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-sm font-mono"
                  >
                    <option value="ACTIVE">active</option>
                    <option value="INACTIVE">inactive</option>
                    <option value="TRANSFERRED">transferred</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 font-mono">GuardianName</span>
                  <input
                    value={editingStudent.guardianName}
                    onChange={(e) =>
                      setEditingStudent({ ...editingStudent, guardianName: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 font-mono">
                    GuardianPhone
                  </span>
                  <input
                    value={editingStudent.guardianPhone}
                    onChange={(e) =>
                      setEditingStudent({
                        ...editingStudent,
                        guardianPhone: e.target.value,
                        phone: e.target.value,
                      })
                    }
                    placeholder="012345678"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                  />
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Class Modal */}
      {editingClass && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveClassSubmit}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                {isNewClass ? 'Add Class Section' : `Edit Class ${editingClass.classCode}`}
              </h2>
              <button
                type="button"
                onClick={() => setEditingClass(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Class Code</span>
                  <input
                    required
                    disabled={!isNewClass}
                    value={editingClass.classCode}
                    onChange={(e) =>
                      setEditingClass({ ...editingClass, classCode: e.target.value })
                    }
                    placeholder="e.g. 12A"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono disabled:bg-slate-50"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Grade</span>
                  <select
                    value={String(editingClass.grade)}
                    onChange={(e) =>
                      setEditingClass({ ...editingClass, grade: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    {[7, 8, 9, 10, 11, 12].map((g) => (
                      <option key={g} value={String(g)}>
                        Grade {g}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Track</span>
                  <select
                    value={editingClass.track}
                    onChange={(e) =>
                      setEditingClass({ ...editingClass, track: e.target.value as TrackType })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm"
                  >
                    <option value="general">General</option>
                    <option value="science">Science</option>
                    <option value="social">Social</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Shift</span>
                  <select
                    value={editingClass.shift}
                    onChange={(e) =>
                      setEditingClass({ ...editingClass, shift: e.target.value as ShiftType })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm"
                  >
                    <option value="AM">AM</option>
                    <option value="PM">PM</option>
                    <option value="BOTH">BOTH</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Status</span>
                  <select
                    value={editingClass.status}
                    onChange={(e) =>
                      setEditingClass({ ...editingClass, status: e.target.value as ClassStatus })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-sm"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="SUSPENDED">SUSPENDED</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Room Name</span>
                  <input
                    value={editingClass.roomName}
                    onChange={(e) =>
                      setEditingClass({ ...editingClass, roomName: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Max Students</span>
                  <input
                    type="number"
                    value={editingClass.maxStudents}
                    onChange={(e) =>
                      setEditingClass({
                        ...editingClass,
                        maxStudents: Number(e.target.value) || 45,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                  />
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setEditingClass(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Single Student Confirmation */}
      <ConfirmModal
        open={Boolean(pendingDeleteStudent)}
        tone="danger"
        title="Delete Student?"
        description={`Remove ${pendingDeleteStudent?.khmerName ?? ''} (${pendingDeleteStudent?.studentId ?? ''}) from the Google Sheets Students tab? This action cannot be undone.`}
        confirmLabel="Delete Student"
        busy={busy}
        onConfirm={async () => {
          if (!pendingDeleteStudent) return;
          setBusy(true);
          try {
            await onSaveStudents(
              db.students.filter((s) => s.studentId !== pendingDeleteStudent.studentId),
              `Removed student ${pendingDeleteStudent.studentId}`
            );
            setSelectedStudentIds((prev) => {
              const next = new Set(prev);
              next.delete(pendingDeleteStudent.studentId);
              return next;
            });
            setPendingDeleteStudent(null);
          } finally {
            setBusy(false);
          }
        }}
        onCancel={() => setPendingDeleteStudent(null)}
      />

      {/* General / Bulk Confirmation */}
      <ConfirmModal
        open={Boolean(confirmAction)}
        tone={confirmAction?.tone ?? 'emerald'}
        title={confirmAction?.title ?? ''}
        description={confirmAction?.description ?? ''}
        details={confirmAction?.details}
        confirmLabel={confirmAction?.confirmLabel ?? 'Confirm & Save'}
        busy={busy}
        onConfirm={async () => {
          if (!confirmAction) return;
          setBusy(true);
          try {
            await confirmAction.run();
            setConfirmAction(null);
          } finally {
            setBusy(false);
          }
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
