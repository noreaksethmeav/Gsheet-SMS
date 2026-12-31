import { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  CheckSquare,
  Download,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  GraduationCap,
  Link2,
  School,
  ShieldCheck,
  Table2,
  Upload,
  Users,
} from 'lucide-react';
import {
  buildAccountsExportRows,
  buildAllEightSheetExportTabs,
  buildAttendanceExportRows,
  buildClassesExportRows,
  buildCurriculumExportRows,
  buildFourSheetExportTabs,
  buildOfficialScoresExportRows,
  buildStudentsExportRows,
  buildTimetableExportRows,
  downloadDelimitedCsv,
  getTemplateRows,
  parseAccountsSheetRows,
  parseAttendanceSheetRows,
  parseClassesSheetRows,
  parseCurriculumSheetRows,
  parseFileToNamedSheets,
  parseScoresSheetRows,
  parseStudentsSheetRows,
  parseTeachersSheetRows,
  parseTimetableSheetRows,
} from '../utils/dataExchange';
import { downloadWorkbook } from '../utils/exports';
import {
  exportReportToNewGoogleSheet,
  extractSpreadsheetId,
  listExternalSpreadsheetTabs,
  readExternalSpreadsheetTabs,
} from '../utils/sheetsApi';
import { downloadJsonBackup, parseJsonBackup } from '../utils/jsonBackup';
import { buildTeachersCsvRows } from '../utils/teacherCsv';
import {
  SLP_EDTECH_HEADERS,
  buildSlpEdtechStudentExport,
  downloadSlpEdtechCsv,
  type SlpStatusFilter,
} from '../utils/slpEdtechExport';
import {
  SLP_TEACHER_HEADERS,
  buildSlpEdtechTeacherExport,
  buildSlpTeacherWorkbookSheets,
  type SlpTeacherStatusFilter,
} from '../utils/slpEdtechTeacherExport';
import type {
  AttendanceRecord,
  CurriculumProfile,
  SchoolClass,
  SchoolConfig,
  SchoolDatabase,
  ScoreRecord,
  Student,
  SubjectDef,
  TeacherProfile,
  TimetableSlot,
  UserAccountRecord,
} from '../types/school';
import { ConfirmModal } from './ConfirmModal';

export interface ImportBundlePayload {
  classes?: SchoolClass[];
  students?: Student[];
  subjects?: SubjectDef[];
  curriculum?: CurriculumProfile[];
  teachers?: TeacherProfile[];
  accounts?: UserAccountRecord[];
  scores?: ScoreRecord[];
  timetable?: TimetableSlot[];
  attendance?: AttendanceRecord[];
  config?: SchoolConfig;
}

type HubTabKey =
  | 'scores'
  | 'curriculum'
  | 'teachers'
  | 'students'
  | 'classes'
  | 'accounts'
  | 'timetable'
  | 'attendance';

type ImportMode = 'merge' | 'replace';

export function ImportExportHubView({
  db,
  accessToken,
  onImportBundle,
  onOpenDatabaseManager,
  onToast,
}: {
  db: SchoolDatabase;
  accessToken: string;
  onImportBundle: (payload: ImportBundlePayload, msg: string) => Promise<void>;
  onOpenDatabaseManager: () => void;
  onToast: (tone: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [importMode, setImportMode] = useState<ImportMode>('merge');
  const [jsonScope, setJsonScope] = useState<'students_scores' | 'all'>('students_scores');
  const [csvDelimiter, setCsvDelimiter] = useState<',' | ';'>(',');
  const [autoSyncFromScores, setAutoSyncFromScores] = useState(true);
  const [slpStatusFilter, setSlpStatusFilter] = useState<SlpStatusFilter>('ALL');
  const [slpGradeFilter, setSlpGradeFilter] = useState<'ALL' | number>('ALL');

  const slpExport = useMemo(
    () =>
      buildSlpEdtechStudentExport(db, {
        statusFilter: slpStatusFilter,
        gradeFilter: slpGradeFilter,
      }),
    [db, slpStatusFilter, slpGradeFilter]
  );

  const slpFileBase = useMemo(() => {
    const scope =
      slpGradeFilter === 'ALL'
        ? slpStatusFilter === 'ACTIVE'
          ? 'Active_All_Grades'
          : 'All_Students'
        : `Grade_${slpGradeFilter}${slpStatusFilter === 'ACTIVE' ? '_Active' : ''}`;
    return `SATKHS_SLP_EdTech_Students_${scope}_${db.config.activeAcademicYear}`;
  }, [slpGradeFilter, slpStatusFilter, db.config.activeAcademicYear]);

  const handleDownloadSlpCsv = () => {
    if (slpExport.dataRows.length === 0) {
      onToast('error', 'No students match the selected SLP EdTech filters.');
      return;
    }
    downloadSlpEdtechCsv(`${slpFileBase}.csv`, slpExport.rows);
    onToast(
      'success',
      `Exported ${slpExport.dataRows.length.toLocaleString()} students in MoEYS SLP EdTech CSV template`
    );
  };

  const [slpTeacherStatusFilter, setSlpTeacherStatusFilter] =
    useState<SlpTeacherStatusFilter>('ACTIVE');

  const slpTeacherExport = useMemo(
    () =>
      buildSlpEdtechTeacherExport(db.teachers, {
        statusFilter: slpTeacherStatusFilter,
      }),
    [db.teachers, slpTeacherStatusFilter]
  );

  const slpTeacherFileBase = useMemo(() => {
    const scope = slpTeacherStatusFilter === 'ACTIVE' ? 'Active' : 'All';
    return `SATKHS_SLP_EdTech_Teachers_${scope}_${db.config.activeAcademicYear}`;
  }, [slpTeacherStatusFilter, db.config.activeAcademicYear]);

  const handleDownloadSlpTeacherCsv = () => {
    if (slpTeacherExport.dataRows.length === 0) {
      onToast('error', 'No teachers match the selected SLP EdTech filter.');
      return;
    }
    downloadSlpEdtechCsv(`${slpTeacherFileBase}.csv`, slpTeacherExport.rows);
    onToast(
      'success',
      `Exported ${slpTeacherExport.dataRows.length.toLocaleString()} teachers in MoEYS SLP EdTech CSV template`
    );
  };

  const [exportingSheet, setExportingSheet] = useState<string | null>(null);
  const [exportedUrl, setExportedUrl] = useState<{ label: string; url: string } | null>(null);

  // Pull directly from another Google Sheet
  const [extUrl, setExtUrl] = useState('');
  const [extLoading, setExtLoading] = useState(false);
  const [extSheet, setExtSheet] = useState<{
    id: string;
    title: string;
    tabs: string[];
    selected: string[];
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    details: string[];
    confirmLabel: string;
    tone?: 'emerald' | 'amber' | 'danger';
    run: () => Promise<void>;
  } | null>(null);

  const applyMode = <T,>(existing: T[], incoming: T[], keyFn: (item: T) => string): T[] => {
    if (importMode === 'replace') return incoming;
    const map = new Map<string, T>();
    existing.forEach((item) => map.set(keyFn(item), item));
    incoming.forEach((item) => map.set(keyFn(item), item));
    return Array.from(map.values());
  };

  const mapNamedSheetsToPayload = (
    sheets: Array<{ name: string; rows: string[][] }>,
    sourceLabel: string
  ): { payload: ImportBundlePayload; details: string[] } => {
    const payload: ImportBundlePayload = {};
    const details: string[] = [
      `Source: ${sourceLabel}`,
      `Mode: ${importMode === 'replace' ? 'Replace entire tab(s)' : 'Merge & update matching rows'}`,
    ];

    let mergedStudents = db.students;
    let mergedClasses = db.classes;

    for (const s of sheets) {
      if (s.rows.length <= 1) continue;
      const lower = s.name.toLowerCase();
      if (lower.includes('score')) {
        const parsed = parseScoresSheetRows(s.rows, db.subjects, db.config.activeAcademicYear);
        if (parsed.scores.length > 0) {
          payload.scores = applyMode(
            payload.scores ?? db.scores,
            parsed.scores,
            (sc) => `${sc.academicYear}|${sc.classCode}|${sc.termId}|${sc.studentId}|${sc.subjectCode}`
          );
          details.push(
            `Scores (${s.name}): ${parsed.scores.length.toLocaleString()} rows (${parsed.duplicateUpdates} deduped)`
          );
          if (autoSyncFromScores) {
            mergedStudents = applyMode(mergedStudents, parsed.derivedStudents, (st) => st.studentId);
            mergedClasses = applyMode(mergedClasses, parsed.derivedClasses, (c) => c.classCode);
            payload.students = mergedStudents;
            payload.classes = mergedClasses;
          }
        }
      } else if (lower.includes('curr')) {
        const parsed = parseCurriculumSheetRows(s.rows, db.subjects);
        if (parsed.length > 0) {
          payload.curriculum = applyMode(
            db.curriculum,
            parsed,
            (p) => `${p.grade}|${p.track}|${p.subjectCode}`
          );
          details.push(`Curriculum (${s.name}): ${parsed.length} rows`);
        }
      } else if (lower.includes('teach')) {
        const parsed = parseTeachersSheetRows(s.rows, db.config.activeAcademicYear);
        if (parsed.length > 0) {
          payload.teachers = applyMode(db.teachers, parsed, (t) => t.teacherId);
          details.push(`Teachers (${s.name}): ${parsed.length} rows`);
        }
      } else if (lower.includes('stud')) {
        const parsed = parseStudentsSheetRows(s.rows, db.classes[0]?.classCode ?? '7A');
        if (parsed.length > 0) {
          mergedStudents = applyMode(mergedStudents, parsed, (st) => st.studentId);
          payload.students = mergedStudents;
          details.push(`Students (${s.name}): ${parsed.length.toLocaleString()} rows`);
        }
      } else if (lower.includes('class')) {
        const parsed = parseClassesSheetRows(s.rows, db.config.activeAcademicYear);
        if (parsed.length > 0) {
          mergedClasses = applyMode(mergedClasses, parsed, (c) => c.classCode);
          payload.classes = mergedClasses;
          details.push(`Classes (${s.name}): ${parsed.length} rows`);
        }
      } else if (lower.includes('account')) {
        const parsed = parseAccountsSheetRows(s.rows);
        if (parsed.length > 0) {
          payload.accounts = applyMode(db.accounts, parsed, (a) => a.uid);
          details.push(`Accounts (${s.name}): ${parsed.length} rows`);
        }
      } else if (lower.includes('time')) {
        const parsed = parseTimetableSheetRows(s.rows);
        if (parsed.length > 0) {
          payload.timetable = applyMode(db.timetable, parsed, (sl) => sl.id);
          details.push(`Timetable (${s.name}): ${parsed.length} rows`);
        }
      } else if (lower.includes('attend')) {
        const parsed = parseAttendanceSheetRows(s.rows);
        if (parsed.length > 0) {
          payload.attendance = applyMode(
            db.attendance,
            parsed,
            (a) => `${a.date}|${a.classCode}|${a.studentId}`
          );
          details.push(`Attendance (${s.name}): ${parsed.length} rows`);
        }
      }
    }

    return { payload, details };
  };

  const handleExportToGoogleSheet = async (
    label: string,
    tabs: Array<{ name: string; rows: (string | number)[][] }>
  ) => {
    setExportingSheet(label);
    setExportedUrl(null);
    try {
      const title = `${db.config.schoolNameEn}_${label.replace(/\s+/g, '_')}_${db.config.activeAcademicYear}`;
      const res = await exportReportToNewGoogleSheet(accessToken, title, tabs);
      setExportedUrl({ label, url: res.spreadsheetUrl });
      onToast('success', `Exported "${label}" to a new Google Sheet`);
    } catch (err: unknown) {
      onToast('error', err instanceof Error ? err.message : 'Failed to export Google Sheet');
    } finally {
      setExportingSheet(null);
    }
  };

  const handleFetchExternalSheet = async () => {
    const id = extractSpreadsheetId(extUrl);
    if (!id) {
      onToast('error', 'Enter a valid Google Sheet URL or Spreadsheet ID.');
      return;
    }
    setExtLoading(true);
    try {
      const meta = await listExternalSpreadsheetTabs(accessToken, id);
      const preselected = meta.tabNames.filter((n) =>
        /score|curr|teach|stud|class|account|time|attend/i.test(n)
      );
      setExtSheet({
        id,
        title: meta.title,
        tabs: meta.tabNames,
        selected: preselected.length > 0 ? preselected : meta.tabNames.slice(0, 1),
      });
    } catch (err: unknown) {
      onToast('error', err instanceof Error ? err.message : 'Unable to read Google Sheet tabs');
    } finally {
      setExtLoading(false);
    }
  };

  const handleImportFromExternalSheet = async () => {
    if (!extSheet || extSheet.selected.length === 0) return;
    setExtLoading(true);
    try {
      const rawTabs = await readExternalSpreadsheetTabs(
        accessToken,
        extSheet.id,
        extSheet.selected
      );
      const { payload, details } = mapNamedSheetsToPayload(
        rawTabs,
        `Google Sheet: ${extSheet.title}`
      );
      if (Object.keys(payload).length === 0) {
        onToast(
          'error',
          'Selected tabs did not match recognized headers (Scores, Curriculum, Teachers, Students, Classes, Accounts, Timetable, Attendance).'
        );
        return;
      }
      setConfirmAction({
        title: `Import ${extSheet.selected.length} Tab(s) from Google Sheet?`,
        description: `Pulls data from "${extSheet.title}" into your active school database.`,
        details,
        confirmLabel: importMode === 'replace' ? 'Replace & Import' : 'Merge & Import',
        tone: importMode === 'replace' ? 'amber' : 'emerald',
        run: async () => {
          await onImportBundle(payload, `Imported tabs from "${extSheet.title}"`);
          setExtSheet(null);
          setExtUrl('');
        },
      });
    } catch (err: unknown) {
      onToast('error', err instanceof Error ? err.message : 'Failed reading Google Sheet');
    } finally {
      setExtLoading(false);
    }
  };

  const handleSingleImport = async (target: HubTabKey, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const buf = await file.arrayBuffer();
      const sheets = parseFileToNamedSheets(file.name, buf);
      if (sheets.length === 0 || sheets[0].rows.length <= 1) {
        onToast('error', 'No data rows found in uploaded file.');
        return;
      }
      const matchSheet =
        sheets.find((s) => s.name.toLowerCase().includes(target.slice(0, 5))) ?? sheets[0];

      const { payload, details } = mapNamedSheetsToPayload(
        [{ name: target, rows: matchSheet.rows }],
        `${file.name} (${matchSheet.name})`
      );
      if (Object.keys(payload).length === 0) {
        onToast('error', `Could not parse valid ${target} rows from this file.`);
        return;
      }
      setConfirmAction({
        title: `${importMode === 'replace' ? 'Replace' : 'Import'} ${target.toUpperCase()}?`,
        description: `Writes parsed records from "${file.name}" into your Google Sheets database.`,
        details,
        confirmLabel: importMode === 'replace' ? 'Replace Tab' : 'Confirm Import',
        tone: importMode === 'replace' ? 'amber' : 'emerald',
        run: async () => {
          await onImportBundle(payload, `${importMode === 'replace' ? 'Replaced' : 'Imported'} ${target} from ${file.name}`);
        },
      });
    } catch (err: unknown) {
      onToast('error', err instanceof Error ? err.message : 'Unable to read file');
    }
  };

  const handleJsonBackupImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const text = await file.text();
      const parsed = parseJsonBackup(text, db);
      const isStudentsScoresOnly =
        parsed.format === 'external_firestore' && jsonScope === 'students_scores';

      const payload: ImportBundlePayload = {};
      if (parsed.payload.students?.length) {
        payload.students = applyMode(db.students, parsed.payload.students, (s) => s.studentId);
      }
      if (parsed.payload.scores?.length) {
        payload.scores = applyMode(
          db.scores,
          parsed.payload.scores,
          (sc) => `${sc.academicYear}|${sc.classCode}|${sc.termId}|${sc.studentId}|${sc.subjectCode}`
        );
      }
      if (parsed.payload.config) {
        payload.config = isStudentsScoresOnly
          ? {
              ...db.config,
              activeAcademicYear: parsed.academicYear,
              academicYears: Array.from(
                new Set([...(db.config.academicYears ?? []), parsed.academicYear])
              ).sort(),
            }
          : parsed.payload.config;
      }

      if (!isStudentsScoresOnly) {
        if (parsed.payload.classes?.length) {
          payload.classes = applyMode(db.classes, parsed.payload.classes, (c) => c.classCode);
        }
        if (parsed.payload.teachers?.length) {
          payload.teachers = applyMode(db.teachers, parsed.payload.teachers, (t) => t.teacherId);
        }
        if (parsed.payload.subjects?.length) {
          payload.subjects = parsed.payload.subjects;
        }
        if (parsed.payload.curriculum?.length) {
          payload.curriculum = applyMode(
            db.curriculum,
            parsed.payload.curriculum,
            (p) => `${p.grade}|${p.track}|${p.subjectCode}`
          );
        }
        if (parsed.payload.accounts?.length) {
          payload.accounts = applyMode(db.accounts, parsed.payload.accounts, (a) => a.uid);
        }
        if (parsed.payload.timetable?.length) {
          payload.timetable = applyMode(db.timetable, parsed.payload.timetable, (sl) => sl.id);
        }
        if (parsed.payload.attendance?.length) {
          payload.attendance = applyMode(
            db.attendance,
            parsed.payload.attendance,
            (a) => `${a.date}|${a.classCode}|${a.studentId}`
          );
        }
      }

      if (Object.keys(payload).length === 0) {
        onToast('error', 'No importable records found in this JSON backup.');
        return;
      }

      const details: string[] = [
        `Format: ${parsed.formatLabel}`,
        `Academic Year: ${parsed.academicYear}`,
        `Mode: ${importMode === 'replace' ? 'Replace tab(s)' : 'Merge & update matching records'}`,
        `Students: ${parsed.stats.students.toLocaleString()}`,
        `Scores: ${parsed.stats.scores.toLocaleString()} (${parsed.stats.matchedStudentsInScores.toLocaleString()} matched students · terms: ${parsed.stats.termsDetected.join(', ') || '—'})`,
      ];
      if (!isStudentsScoresOnly) {
        if (parsed.stats.classes > 0) details.push(`Classes: ${parsed.stats.classes}`);
        if (parsed.stats.teachers > 0) details.push(`Teachers: ${parsed.stats.teachers}`);
        if (parsed.stats.timetable > 0) details.push(`Timetable: ${parsed.stats.timetable}`);
        if (parsed.stats.attendance > 0) details.push(`Attendance: ${parsed.stats.attendance}`);
      }
      if (parsed.stats.unmappedSubjects.length > 0) {
        details.push(`Unmapped subjects skipped: ${parsed.stats.unmappedSubjects.join(', ')}`);
      }

      setConfirmAction({
        title: `Import JSON Backup into Google Sheets?`,
        description: `Writes ${isStudentsScoresOnly ? 'Students & Scores' : 'all detected tabs'} from "${file.name}" directly to your live Google Sheet database.`,
        details,
        confirmLabel: importMode === 'replace' ? 'Replace & Import JSON' : 'Merge & Import JSON',
        tone: importMode === 'replace' ? 'amber' : 'emerald',
        run: async () => {
          await onImportBundle(
            payload,
            `Imported JSON backup "${file.name}" (${parsed.stats.students.toLocaleString()} students, ${parsed.stats.scores.toLocaleString()} scores)`
          );
        },
      });
    } catch (err: unknown) {
      onToast('error', err instanceof Error ? err.message : 'Unable to parse JSON backup file.');
    }
  };

  const handleMultiSheetImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const buf = await file.arrayBuffer();
      const sheets = parseFileToNamedSheets(file.name, buf);
      const { payload, details } = mapNamedSheetsToPayload(sheets, `Workbook: ${file.name}`);
      if (Object.keys(payload).length === 0) {
        onToast('error', 'No matching tabs found in workbook.');
        return;
      }
      setConfirmAction({
        title: 'Import Multi-Sheet Workbook?',
        description: 'Writes all matched tabs into your connected Google Sheets database.',
        details,
        confirmLabel: importMode === 'replace' ? 'Replace Matched Tabs' : 'Merge All Tabs',
        tone: importMode === 'replace' ? 'amber' : 'emerald',
        run: async () => {
          await onImportBundle(payload, `Imported workbook "${file.name}" into Google Sheets`);
        },
      });
    } catch (err: unknown) {
      onToast('error', err instanceof Error ? err.message : 'Unable to parse workbook');
    }
  };

  const tabCards: Array<{
    key: HubTabKey;
    titleKm: string;
    sheetName: string;
    count: number;
    icon: typeof Table2;
    schemaHint: string;
    buildRows: () => string[][];
  }> = [
    {
      key: 'scores',
      titleKm: 'ពិន្ទុ (Scores)',
      sheetName: 'Scores',
      count: db.scores.length,
      icon: Table2,
      schemaHint: 'ScoreID, AcademicYear, Semester, ExamMonth, ClassName, StudentID, StudentName, Subject, Score, MaxScore, TeacherID, UpdatedAt',
      buildRows: () => buildOfficialScoresExportRows(db),
    },
    {
      key: 'curriculum',
      titleKm: 'កម្មវិធីសិក្សា (Curriculum)',
      sheetName: 'Curriculum',
      count: db.curriculum.length,
      icon: BookOpen,
      schemaHint: 'grade, track, subjectCode, subjectNameKm, weeklyHours, maxScore, isEnabled',
      buildRows: () => buildCurriculumExportRows(db),
    },
    {
      key: 'teachers',
      titleKm: 'បុគ្គលិក និងគ្រូ (Teachers)',
      sheetName: 'Teachers',
      count: db.teachers.length,
      icon: Users,
      schemaHint: 'TeacherID, FamilyName, GivenName, FullName, Gender, DOB, Phone, Specialization, Subject, Position, Department, AcademicYear, TeachingClasses, Status, CivilServantId, SlpRole, StaffFramework, Specialty1, EnglishName, JoinDate, SalaryRank, Degree, Notes',
      buildRows: () => buildTeachersCsvRows(db.teachers),
    },
    {
      key: 'students',
      titleKm: 'សិស្ស (Students)',
      sheetName: 'Students',
      count: db.students.length,
      icon: GraduationCap,
      schemaHint: 'StudentCode, FullNameKh, FullNameEn, Gender, DateOfBirth, Grade, Class, GuardianName, GuardianPhone, Status',
      buildRows: () => buildStudentsExportRows(db),
    },
    {
      key: 'classes',
      titleKm: 'ថ្នាក់រៀន (Classes)',
      sheetName: 'Classes',
      count: db.classes.length,
      icon: School,
      schemaHint: 'classCode, grade, section, track, shift, status, homeroomTeacherId, maxStudents, academicYear, roomName',
      buildRows: () => buildClassesExportRows(db),
    },
    {
      key: 'accounts',
      titleKm: 'គណនីអ្នកប្រើ (Accounts)',
      sheetName: 'Accounts',
      count: db.accounts.length,
      icon: ShieldCheck,
      schemaHint: 'uid, email, displayName, role, teacherId, assignedClasses, assignedSubjects, assignedSubject, status, source',
      buildRows: () => buildAccountsExportRows(db),
    },
    {
      key: 'timetable',
      titleKm: 'កាលវិភាគ (Timetable)',
      sheetName: 'Timetable',
      count: db.timetable.length,
      icon: CalendarClock,
      schemaHint: 'semester, id, classCode, subjectCode, teacherId, day, period, roomId, duration, isPinned, isManualLock',
      buildRows: () => buildTimetableExportRows(db),
    },
    {
      key: 'attendance',
      titleKm: 'វត្តមាន (Attendance)',
      sheetName: 'Attendance',
      count: db.attendance.length,
      icon: CheckSquare,
      schemaHint: 'date, classCode, studentId, status, note, updatedBy',
      buildRows: () => buildAttendanceExportRows(db),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header & Top Global Export Actions */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#C89448]">នាំចូល និងនាំចេញ CSV / Excel / Google Sheets</p>
          <h1 className="text-2xl font-bold tracking-tight text-[#2B1512]">
            Import &amp; Export Hub
          </h1>
          <p className="mt-1 text-sm text-[#7A6258]">
            Transfer all 8 database sheets via CSV, Excel (.xlsx/.xls), or directly between Google Sheets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenDatabaseManager}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3 py-2 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Database Inspector
          </button>

          <button
            type="button"
            disabled={Boolean(exportingSheet)}
            onClick={() => handleExportToGoogleSheet('Core 4 Sheets', buildFourSheetExportTabs(db))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C9A875] bg-[#FDF9F2] px-3 py-2 text-xs font-semibold text-[#721821] hover:bg-[#F5ECE0] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {exportingSheet === 'Core 4 Sheets' ? 'Creating...' : 'Google Sheet (4 Core)'}
          </button>

          <button
            type="button"
            disabled={Boolean(exportingSheet)}
            onClick={() => handleExportToGoogleSheet('Full 8 Sheets', buildAllEightSheetExportTabs(db))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C9A875] bg-[#FDF9F2] px-3 py-2 text-xs font-semibold text-[#721821] hover:bg-[#F5ECE0] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {exportingSheet === 'Full 8 Sheets' ? 'Creating...' : 'Google Sheet (All 8)'}
          </button>

          <button
            type="button"
            onClick={() => {
              const name = downloadJsonBackup(db);
              onToast('success', `Exported full JSON backup: ${name}`);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C9A875] bg-white px-3 py-2 text-xs font-semibold text-[#59131A] hover:bg-[#FAF5EC] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>

          <button
            type="button"
            onClick={() => {
              downloadWorkbook(
                `${db.spreadsheetTitle.replace(/\s+/g, '_')}_all_8_sheets.xlsx`,
                buildAllEightSheetExportTabs(db)
              );
              onToast('success', 'Downloaded complete 8-tab Excel (.xlsx) backup');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Excel Backup (All 8)
          </button>
        </div>
      </div>

      {exportedUrl && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <span>Created Google Sheet for <strong>{exportedUrl.label}</strong>.</span>
          <a
            href={exportedUrl.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold underline"
          >
            Open Google Sheet
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}

      {/* Global Import / Export Options Bar */}
      <section className="grid grid-cols-1 gap-4 rounded-xl border border-[#E8DAC6] bg-white p-4 lg:grid-cols-3">
        <div>
          <p className="mb-1.5 text-xs font-bold text-[#4A2520]">Import Mode</p>
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#E6DAC8] bg-[#F2ECE2] p-1">
            <button
              type="button"
              onClick={() => setImportMode('merge')}
              className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                importMode === 'merge' ? 'bg-white text-[#721821] shadow-sm' : 'text-[#6A564D]'
              }`}
            >
              Merge (Safe)
            </button>
            <button
              type="button"
              onClick={() => setImportMode('replace')}
              className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                importMode === 'replace' ? 'bg-amber-600 text-white shadow-sm' : 'text-[#6A564D]'
              }`}
            >
              Replace Tab
            </button>
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-xs font-bold text-[#4A2520]">CSV Export Delimiter</p>
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#E6DAC8] bg-[#F2ECE2] p-1">
            <button
              type="button"
              onClick={() => setCsvDelimiter(',')}
              className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                csvDelimiter === ',' ? 'bg-white text-[#721821] shadow-sm' : 'text-[#6A564D]'
              }`}
            >
              Comma ( , )
            </button>
            <button
              type="button"
              onClick={() => setCsvDelimiter(';')}
              className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                csvDelimiter === ';' ? 'bg-white text-[#721821] shadow-sm' : 'text-[#6A564D]'
              }`}
            >
              Semicolon ( ; )
            </button>
          </div>
        </div>

        <label className="flex items-center gap-2.5 rounded-lg border border-[#E8DAC6] bg-[#FDF9F3] px-3.5 py-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={autoSyncFromScores}
            onChange={(e) => setAutoSyncFromScores(e.target.checked)}
            className="h-4 w-4 accent-[#721821]"
          />
          <span className="text-xs leading-snug text-[#4A2520]">
            <strong>Auto-sync Students &amp; Classes</strong> from uploaded Scores files
          </span>
        </label>
      </section>

      {/* MoEYS SLP EdTech Student Template Export */}
      <section className="rounded-xl border border-[#721821]/25 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8DAC6] bg-[#FAF5EC] px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-[#721821] shrink-0" />
              <h2 className="text-sm font-bold text-[#59131A]">
                MoEYS SLP EdTech Student Export (ទម្រង់នាំចេញសិស្ស SLP EdTech)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[#7A6258]">
              Matches the exact 8-column MoEYS CSV template · UTF-8 BOM · Khmer gender (ប្រុស / ស្រី) · DOB (DD/MM/YYYY) · Grade (ថ្នាក់ទី 7–12) · Stream for Grades 11–12.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadSlpCsv}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Download SLP CSV ({slpExport.dataRows.length.toLocaleString()})
            </button>
            <button
              type="button"
              onClick={() => {
                if (slpExport.dataRows.length === 0) {
                  onToast('error', 'No students match the selected SLP EdTech filters.');
                  return;
                }
                downloadWorkbook(`${slpFileBase}.xlsx`, [
                  { name: 'SLP_Students', rows: slpExport.rows },
                ]);
                onToast(
                  'success',
                  `Downloaded ${slpExport.dataRows.length.toLocaleString()} students in Excel (.xlsx)`
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3 py-2 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              .xlsx
            </button>
            <button
              type="button"
              disabled={Boolean(exportingSheet) || slpExport.dataRows.length === 0}
              onClick={() =>
                handleExportToGoogleSheet('SLP EdTech Students', [
                  { name: 'SLP_Students', rows: slpExport.rows },
                ])
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#C9A875] bg-[#FDF9F2] px-3 py-2 text-xs font-semibold text-[#721821] hover:bg-[#F5ECE0] disabled:opacity-50 whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {exportingSheet === 'SLP EdTech Students' ? 'Creating...' : 'Google Sheet'}
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex rounded-lg border border-[#E6DAC8] bg-[#F2ECE2] p-0.5">
                <button
                  type="button"
                  onClick={() => setSlpStatusFilter('ALL')}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                    slpStatusFilter === 'ALL'
                      ? 'bg-white text-[#721821] shadow-sm'
                      : 'text-[#6A564D]'
                  }`}
                >
                  All Students ({slpExport.totalStudents.toLocaleString()})
                </button>
                <button
                  type="button"
                  onClick={() => setSlpStatusFilter('ACTIVE')}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                    slpStatusFilter === 'ACTIVE'
                      ? 'bg-white text-[#721821] shadow-sm'
                      : 'text-[#6A564D]'
                  }`}
                >
                  Active Only ({slpExport.activeCount.toLocaleString()})
                </button>
              </div>

              <select
                value={slpGradeFilter === 'ALL' ? 'ALL' : String(slpGradeFilter)}
                onChange={(e) =>
                  setSlpGradeFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                }
                className="rounded-lg border border-[#E3D5C1] bg-white px-3 py-1.5 text-xs font-semibold text-[#4A2520]"
              >
                <option value="ALL">All Grades (7–12)</option>
                {[7, 8, 9, 10, 11, 12].map((g) => (
                  <option key={g} value={String(g)}>
                    Grade {g} ({slpExport.gradeCounts[g] ?? 0})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#7A6258] tabular-nums">
              {slpExport.inactiveCount > 0 && slpStatusFilter === 'ALL' && (
                <span>Inactive/Transferred included: <strong className="text-[#4A2520]">{slpExport.inactiveCount}</strong></span>
              )}
              {slpExport.missingDobCount > 0 && (
                <span className="text-amber-700 font-medium">
                  Missing DOB: {slpExport.missingDobCount}
                </span>
              )}
              {slpExport.singleWordNameCount > 0 && (
                <span className="text-amber-700 font-medium">
                  Single-word names (check Last/First): {slpExport.singleWordNameCount}
                </span>
              )}
              {slpExport.missingStreamCount > 0 && (
                <span className="text-amber-700 font-medium">
                  Grade 11–12 missing stream: {slpExport.missingStreamCount}
                </span>
              )}
            </div>
          </div>

          {/* Exact template preview (first 5 rows) */}
          <div className="overflow-x-auto rounded-lg border border-[#E8DAC6]">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="bg-[#FDF9F3] border-b border-[#E8DAC6] text-[11px] font-semibold text-[#59131A]">
                <tr>
                  {SLP_EDTECH_HEADERS.map((h) => (
                    <th key={h} className="px-2.5 py-2 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E6D8] text-[#2B1512]">
                {slpExport.dataRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-4 text-center text-[#7A6258]">
                      No students match the selected filter.
                    </td>
                  </tr>
                ) : (
                  slpExport.dataRows.slice(0, 5).map((row, idx) => (
                    <tr key={`${row[0]}-${idx}`} className="hover:bg-[#FAF5EC]/60">
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`px-2.5 py-1.5 whitespace-nowrap ${
                            cIdx === 0 || cIdx === 4 ? 'font-mono text-[11px] tabular-nums' : ''
                          } ${!cell && (cIdx === 1 || cIdx === 2) ? 'bg-amber-50 text-amber-700' : ''}`}
                        >
                          {cell || <span className="text-[#B8A89C]">—</span>}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {slpExport.dataRows.length > 5 && (
            <p className="text-[11px] text-[#7A6258]">
              Previewing first 5 of <strong>{slpExport.dataRows.length.toLocaleString()}</strong> rows in exact MoEYS SLP EdTech CSV format.
            </p>
          )}
        </div>
      </section>

      {/* MoEYS SLP EdTech Teacher Template Export */}
      <section className="rounded-xl border border-[#721821]/25 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8DAC6] bg-[#FAF5EC] px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#721821] shrink-0" />
              <h2 className="text-sm font-bold text-[#59131A]">
                MoEYS SLP EdTech Teacher Export (ទម្រង់នាំចេញគ្រូ SLP EdTech)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[#7A6258]">
              Matches the exact 9-column MoEYS template · UTF-8 BOM · Sample rows excluded · Excel (.xlsx) &amp; Google Sheet include បញ្ជីជម្រើស and សេចក្ដីណែនាំ.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadSlpTeacherCsv}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Download SLP CSV ({slpTeacherExport.dataRows.length.toLocaleString()})
            </button>
            <button
              type="button"
              onClick={() => {
                if (slpTeacherExport.dataRows.length === 0) {
                  onToast('error', 'No teachers match the selected SLP EdTech filter.');
                  return;
                }
                downloadWorkbook(
                  `${slpTeacherFileBase}.xlsx`,
                  buildSlpTeacherWorkbookSheets(slpTeacherExport)
                );
                onToast(
                  'success',
                  `Downloaded ${slpTeacherExport.dataRows.length.toLocaleString()} teachers with បញ្ជីជម្រើស & សេចក្ដីណែនាំ (.xlsx)`
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-3 py-2 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              .xlsx (3 sheets)
            </button>
            <button
              type="button"
              disabled={Boolean(exportingSheet) || slpTeacherExport.dataRows.length === 0}
              onClick={() =>
                handleExportToGoogleSheet(
                  'SLP EdTech Teachers',
                  buildSlpTeacherWorkbookSheets(slpTeacherExport)
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#C9A875] bg-[#FDF9F2] px-3 py-2 text-xs font-semibold text-[#721821] hover:bg-[#F5ECE0] disabled:opacity-50 whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {exportingSheet === 'SLP EdTech Teachers' ? 'Creating...' : 'Google Sheet'}
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-[#E6DAC8] bg-[#F2ECE2] p-0.5">
              <button
                type="button"
                onClick={() => setSlpTeacherStatusFilter('ACTIVE')}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                  slpTeacherStatusFilter === 'ACTIVE'
                    ? 'bg-white text-[#721821] shadow-sm'
                    : 'text-[#6A564D]'
                }`}
              >
                Active Only ({slpTeacherExport.activeCount.toLocaleString()})
              </button>
              <button
                type="button"
                onClick={() => setSlpTeacherStatusFilter('ALL')}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                  slpTeacherStatusFilter === 'ALL'
                    ? 'bg-white text-[#721821] shadow-sm'
                    : 'text-[#6A564D]'
                }`}
              >
                All Teachers ({slpTeacherExport.totalTeachers.toLocaleString()})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#7A6258] tabular-nums">
              {slpTeacherExport.missingFrameworkCount > 0 && (
                <span className="text-amber-700 font-semibold">
                  Missing ក្របខ័ណ្ឌ *: {slpTeacherExport.missingFrameworkCount}
                </span>
              )}
              {slpTeacherExport.missingGenderCount > 0 && (
                <span className="text-amber-700 font-semibold">
                  Missing Gender *: {slpTeacherExport.missingGenderCount}
                </span>
              )}
              {slpTeacherExport.singleWordNameCount > 0 && (
                <span className="text-amber-700 font-medium">
                  Single-word names: {slpTeacherExport.singleWordNameCount}
                </span>
              )}
              {slpTeacherExport.missingCivilIdCount > 0 && (
                <span>No 10-digit ID: {slpTeacherExport.missingCivilIdCount}</span>
              )}
              {slpTeacherExport.missingDobCount > 0 && (
                <span>Missing DOB: {slpTeacherExport.missingDobCount}</span>
              )}
              {slpTeacherExport.missingRoleCount > 0 && (
                <span>Missing Role: {slpTeacherExport.missingRoleCount}</span>
              )}
              {slpTeacherExport.missingSpecialtyCount > 0 && (
                <span>Missing Specialty 1: {slpTeacherExport.missingSpecialtyCount}</span>
              )}
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#E8DAC6]">
            <table className="w-full min-w-[920px] text-left text-xs">
              <thead className="bg-[#FDF9F3] border-b border-[#E8DAC6] text-[11px] font-semibold text-[#59131A]">
                <tr>
                  {SLP_TEACHER_HEADERS.map((h) => (
                    <th key={h} className="px-2.5 py-2 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E6D8] text-[#2B1512]">
                {slpTeacherExport.dataRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-3 py-4 text-center text-[#7A6258]">
                      No teachers match the selected filter.
                    </td>
                  </tr>
                ) : (
                  slpTeacherExport.dataRows.slice(0, 5).map((row, idx) => (
                    <tr key={`${row[0]}-${row[1]}-${idx}`} className="hover:bg-[#FAF5EC]/60">
                      {row.map((cell, cIdx) => {
                        const isRequiredEmpty =
                          !cell && (cIdx === 1 || cIdx === 2 || cIdx === 3 || cIdx === 7);
                        return (
                          <td
                            key={cIdx}
                            className={`px-2.5 py-1.5 whitespace-nowrap ${
                              cIdx === 0 || cIdx === 4 || cIdx === 5
                                ? 'font-mono text-[11px] tabular-nums'
                                : ''
                            } ${isRequiredEmpty ? 'bg-amber-50 text-amber-700' : ''}`}
                          >
                            {cell || <span className="text-[#B8A89C]">—</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {slpTeacherExport.dataRows.length > 5 && (
            <p className="text-[11px] text-[#7A6258]">
              Previewing first 5 of <strong>{slpTeacherExport.dataRows.length.toLocaleString()}</strong> rows in exact MoEYS SLP EdTech teacher format.
            </p>
          )}
        </div>
      </section>

      {/* Full JSON Backup / Restore Card */}
      <section className="rounded-xl border border-[#D4A56A]/70 bg-[#FFFCF6] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <h2 className="text-sm font-bold text-[#59131A]">
            Full Database JSON Backup &amp; Restore (Google Sheet ↔ .json)
          </h2>
          <p className="text-xs text-[#7A6258] leading-relaxed">
            Export the entire Google Sheet database as a single <code className="font-mono">.json</code> snapshot, or import either a native backup or an external backup JSON (auto-maps <code className="font-mono">civics→morals</code>, <code className="font-mono">economy→economics</code>, <code className="font-mono">it→ict</code>, <code className="font-mono">sports→pe</code>, <code className="font-mono">art→agriculture</code>, and <code className="font-mono">M1/M2/S1→nov/dec/s1_exam</code>).
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[#4A2520]">
            <span className="font-semibold">External JSON Import Scope:</span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="jsonScope"
                checked={jsonScope === 'students_scores'}
                onChange={() => setJsonScope('students_scores')}
                className="accent-[#721821]"
              />
              Students &amp; Scores only
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="jsonScope"
                checked={jsonScope === 'all'}
                onChange={() => setJsonScope('all')}
                className="accent-[#721821]"
              />
              All tabs (Classes, Teachers, Timetable, etc.)
            </label>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const name = downloadJsonBackup(db);
              onToast('success', `Saved JSON backup: ${name}`);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C9A875] bg-white px-3.5 py-2 text-xs font-semibold text-[#59131A] hover:bg-[#FAF5EC] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON Backup
          </button>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#721821] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] whitespace-nowrap">
            <Upload className="h-3.5 w-3.5" />
            Import JSON Backup
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleJsonBackupImport}
              className="hidden"
            />
          </label>
        </div>
      </section>

      {/* Two Bulk Importers: Excel Workbook + Direct Google Sheet Pull */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-[#E8DAC6] bg-white p-5 flex flex-col justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#2B1512]">
              Bulk Import Multi-Sheet Excel (.xlsx / .xls)
            </h2>
            <p className="mt-1 text-xs text-[#7A6258]">
              Auto-detects tabs named <code className="font-mono">Scores, Curriculum, Teachers, Students, Classes, Accounts, Timetable, Attendance</code> inside one workbook.
            </p>
          </div>
          <label className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg bg-[#59131A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#420C11] whitespace-nowrap">
            <Upload className="h-3.5 w-3.5" />
            Upload Excel Workbook (.xlsx / .xls)
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleMultiSheetImport}
              className="hidden"
            />
          </label>
        </section>

        <section className="rounded-xl border border-[#E8DAC6] bg-white p-5 space-y-3">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#2B1512]">
              <Link2 className="h-4 w-4 text-[#721821]" />
              Import Directly from Another Google Sheet URL / ID
            </h2>
            <p className="mt-0.5 text-xs text-[#7A6258]">
              Paste any accessible Google Sheet URL to inspect its tabs and pull selected sheets directly into your database.
            </p>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={extUrl}
              onChange={(e) => setExtUrl(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              className="flex-1 min-w-0 rounded-lg border border-[#E3D5C1] px-3 py-2 text-xs font-mono"
            />
            <button
              type="button"
              disabled={extLoading || !extUrl.trim()}
              onClick={handleFetchExternalSheet}
              className="rounded-lg bg-[#721821] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {extLoading ? 'Loading...' : 'Fetch Tabs'}
            </button>
          </div>

          {extSheet && (
            <div className="rounded-lg border border-[#E8DAC6] bg-[#FDF9F3] p-3 space-y-2.5">
              <p className="text-xs font-semibold text-[#2B1512]">
                Found: {extSheet.title} ({extSheet.tabs.length} tabs)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {extSheet.tabs.map((tabName) => {
                  const checked = extSheet.selected.includes(tabName);
                  return (
                    <button
                      key={tabName}
                      type="button"
                      onClick={() =>
                        setExtSheet({
                          ...extSheet,
                          selected: checked
                            ? extSheet.selected.filter((x) => x !== tabName)
                            : [...extSheet.selected, tabName],
                        })
                      }
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                        checked
                          ? 'border-[#721821] bg-[#721821] text-white'
                          : 'border-[#DFCEB8] bg-white text-[#4A2520]'
                      }`}
                    >
                      {tabName}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={extLoading || extSheet.selected.length === 0}
                onClick={handleImportFromExternalSheet}
                className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Import {extSheet.selected.length} Selected Tab(s)
              </button>
            </div>
          )}
        </section>
      </div>

      {/* All 8 Database Sheet Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {tabCards.map((card) => {
          const Icon = card.icon;
          const fileBase = `${card.key}_${db.config.activeAcademicYear}`;
          return (
            <section
              key={card.key}
              className="rounded-xl border border-[#E8DAC6] bg-white overflow-hidden flex flex-col"
            >
              <div className="flex items-center justify-between gap-3 border-b border-[#E8DAC6] bg-[#FAF5EC] px-5 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 text-[#721821] shrink-0" />
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-[#2B1512]">
                      {card.titleKm}
                    </h3>
                    <p className="text-[11px] font-mono text-[#7A6258] tabular-nums">
                      {card.count.toLocaleString()} live rows
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      downloadDelimitedCsv(
                        `${card.key}_template.csv`,
                        getTemplateRows(card.key),
                        csvDelimiter
                      )
                    }
                    className="inline-flex items-center gap-1 rounded border border-[#DFCEB8] bg-white px-2 py-1 text-[11px] font-medium text-[#6A5248] hover:text-[#721821]"
                    title="Download CSV template"
                  >
                    <FileDown className="h-3 w-3" />
                    Template
                  </button>
                </div>
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-3.5">
                <p className="rounded-lg border border-[#F0E6D8] bg-[#FDF9F3] px-3 py-2 font-mono text-[10.5px] leading-relaxed text-[#6A5248] break-words">
                  {card.schemaHint}
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#721821] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118] whitespace-nowrap shrink-0">
                    <Upload className="h-3.5 w-3.5" />
                    Import CSV/XLSX
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      onChange={(e) => handleSingleImport(card.key, e)}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      downloadDelimitedCsv(`${fileBase}.csv`, card.buildRows(), csvDelimiter)
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV ({csvDelimiter})
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      downloadWorkbook(`${fileBase}.xlsx`, [
                        { name: card.sheetName, rows: card.buildRows() },
                      ])
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFCEB8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#4A2520] hover:bg-[#FAF5EC] whitespace-nowrap shrink-0"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    .xlsx
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(exportingSheet)}
                    onClick={() =>
                      handleExportToGoogleSheet(card.sheetName, [
                        { name: card.sheetName, rows: card.buildRows() },
                      ])
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#C9A875] bg-[#FDF9F2] px-2.5 py-1.5 text-xs font-semibold text-[#721821] hover:bg-[#F5ECE0] disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {exportingSheet === card.sheetName ? '...' : 'Google Sheet'}
                  </button>

                  {card.key === 'students' && (
                    <button
                      type="button"
                      onClick={handleDownloadSlpCsv}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#721821]/40 bg-[#FAF1F2] px-2.5 py-1.5 text-xs font-semibold text-[#721821] hover:bg-[#F3E2E4] whitespace-nowrap shrink-0"
                      title="Export students using exact MoEYS SLP EdTech CSV template"
                    >
                      <Download className="h-3.5 w-3.5" />
                      SLP CSV
                    </button>
                  )}

                  {card.key === 'teachers' && (
                    <button
                      type="button"
                      onClick={handleDownloadSlpTeacherCsv}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#721821]/40 bg-[#FAF1F2] px-2.5 py-1.5 text-xs font-semibold text-[#721821] hover:bg-[#F3E2E4] whitespace-nowrap shrink-0"
                      title="Export teachers using exact MoEYS SLP EdTech CSV template"
                    >
                      <Download className="h-3.5 w-3.5" />
                      SLP CSV
                    </button>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </div>

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title ?? ''}
        description={confirmAction?.description ?? ''}
        details={confirmAction?.details}
        confirmLabel={confirmAction?.confirmLabel ?? 'Confirm Import'}
        tone={confirmAction?.tone ?? 'emerald'}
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
