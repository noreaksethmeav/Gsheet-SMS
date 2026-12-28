import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  Link2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  Users,
} from 'lucide-react';
import { DATABASE_SPREADSHEET_TITLE, SHEET_TABS } from '../constants/moeys';
import {
  APPS_SCRIPT_CODE,
  getStoredAppsScriptUrl,
  isValidAppsScriptUrl,
  pingAppsScript,
  setStoredAppsScriptUrl,
} from '../utils/appsScriptApi';
import { downloadWorkbook } from '../utils/exports';
import { downloadJsonBackup, parseJsonBackup } from '../utils/jsonBackup';
import {
  STUDENT_SHEET_HEADERS,
  extractSpreadsheetId,
  isValidClassCode,
  studentToSheetRow,
} from '../utils/sheetsApi';
import { TEACHER_CSV_HEADERS, formatTeacherGenderKm } from '../utils/teacherCsv';
import type { SchoolDatabase } from '../types/school';
import type { ImportBundlePayload } from './ImportExportHubView';
import { ConfirmModal } from './ConfirmModal';

type TabName = (typeof SHEET_TABS)[number];

export function DatabaseManagerView({
  db,
  loadingDb,
  onReload,
  onSwitchSpreadsheet,
  onCreateNewSpreadsheet,
  onLoadStarterData,
  onSaveAppsScriptUrl,
  onSyncAllUsersToAccounts,
  onCleanInvalidClasses,
  onImportJsonBackup,
  onToast,
}: {
  db: SchoolDatabase;
  loadingDb: boolean;
  onReload: () => Promise<void>;
  onSwitchSpreadsheet: (spreadsheetId: string) => Promise<void>;
  onCreateNewSpreadsheet: (title: string, includeStarter: boolean) => Promise<void>;
  onLoadStarterData: () => Promise<void>;
  onSaveAppsScriptUrl: (url: string) => Promise<void>;
  onSyncAllUsersToAccounts: () => Promise<void>;
  onCleanInvalidClasses: () => Promise<void>;
  onImportJsonBackup?: (payload: ImportBundlePayload, msg: string) => Promise<void>;
  onToast?: (tone: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [selectedTab, setSelectedTab] = useState<TabName>('Classes');
  const [search, setSearch] = useState('');
  const [sheetInput, setSheetInput] = useState('');
  const [newSheetTitle, setNewSheetTitle] = useState(`${DATABASE_SPREADSHEET_TITLE}_Copy`);
  const [newIncludeStarter, setNewIncludeStarter] = useState(false);

  const [confirmStarter, setConfirmStarter] = useState(false);
  const [confirmCreate, setConfirmCreate] = useState(false);
  const [confirmSyncUsers, setConfirmSyncUsers] = useState(false);
  const [confirmCleanClasses, setConfirmCleanClasses] = useState(false);
  const [pendingJsonImport, setPendingJsonImport] = useState<{
    fileName: string;
    label: string;
    details: string[];
    payload: ImportBundlePayload;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const [scriptUrlInput, setScriptUrlInput] = useState(
    db.config.appsScriptUrl || getStoredAppsScriptUrl()
  );
  const [showScriptCode, setShowScriptCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [testingScript, setTestingScript] = useState(false);
  const [scriptStatus, setScriptStatus] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const active = db.config.appsScriptUrl || getStoredAppsScriptUrl();
    if (active && !scriptUrlInput) setScriptUrlInput(active);
  }, [db.config.appsScriptUrl, scriptUrlInput]);

  const invalidClasses = useMemo(
    () => db.classes.filter((c) => !isValidClassCode(c.classCode)),
    [db.classes]
  );

  const sheetUrl = db.spreadsheetId
    ? `https://docs.google.com/spreadsheets/d/${db.spreadsheetId}/edit`
    : '';

  const tabData = useMemo((): {
    counts: Record<TabName, number>;
    headers: string[];
    rows: string[][];
  } => {
    const counts: Record<TabName, number> = {
      Classes: db.classes.length,
      Students: db.students.length,
      Subjects: db.subjects.length,
      CurriculumProfiles: db.curriculum.length,
      Teachers: db.teachers.length,
      Accounts: db.accounts.length,
      Scores: db.scores.length,
      Timetable: db.timetable.length,
      Attendance: db.attendance.length,
      Config: 12,
    };

    switch (selectedTab) {
      case 'Classes':
        return {
          counts,
          headers: ['classCode', 'grade', 'section', 'track', 'shift', 'status', 'maxStudents', 'roomName'],
          rows: db.classes.map((c) => [
            c.classCode,
            String(c.grade),
            c.section,
            c.track,
            c.shift,
            c.status,
            String(c.maxStudents),
            c.roomName,
          ]),
        };
      case 'Students':
        return {
          counts,
          headers: [...STUDENT_SHEET_HEADERS],
          rows: db.students.map(studentToSheetRow),
        };
      case 'Subjects':
        return {
          counts,
          headers: ['code', 'khmerName', 'englishName', 'maxScore', 'requiresLab', 'group', 'isActive'],
          rows: db.subjects.map((s) => [
            s.code,
            s.khmerName,
            s.englishName,
            String(s.maxScore),
            String(s.requiresLab),
            s.group,
            String(s.isActive),
          ]),
        };
      case 'CurriculumProfiles':
        return {
          counts,
          headers: ['grade', 'track', 'subjectCode', 'weeklyHours', 'maxScore', 'isEnabled'],
          rows: db.curriculum.map((p) => [
            String(p.grade),
            p.track,
            p.subjectCode,
            String(p.weeklyHours),
            String(p.maxScore),
            String(p.isEnabled),
          ]),
        };
      case 'Teachers':
        return {
          counts,
          headers: [...TEACHER_CSV_HEADERS],
          rows: db.teachers.map((t) => [
            t.teacherId,
            t.familyName || t.fullName.split(/\s+/)[0] || '',
            t.givenName || t.fullName.split(/\s+/).slice(1).join(' ') || '',
            t.fullName || t.khmerName,
            formatTeacherGenderKm(t.gender),
            t.dob,
            t.phone,
            t.specialization || t.subject,
            t.subject,
            t.position || 'បង្រៀន',
            t.department || 'បង្រៀន',
            t.academicYear || db.config.activeAcademicYear,
            t.teachingClasses.join(';'),
            t.status || 'active',
          ]),
        };
      case 'Accounts':
        return {
          counts,
          headers: ['uid', 'username', 'displayName', 'role', 'teacherId', 'assignedClasses', 'password', 'status', 'source'],
          rows: db.accounts.map((a) => [
            a.uid,
            a.username || a.email || '—',
            a.displayName,
            a.role,
            a.teacherId,
            a.assignedClasses.join(', '),
            a.passwordHash ? 'SHA-256 ✓' : 'missing',
            a.status,
            a.source,
          ]),
        };
      case 'Scores':
        return {
          counts,
          headers: ['academicYear', 'classCode', 'termId', 'studentId', 'subjectCode', 'score', 'updatedBy'],
          rows: db.scores.map((sc) => [
            sc.academicYear,
            sc.classCode,
            sc.termId,
            sc.studentId,
            sc.subjectCode,
            String(sc.score),
            sc.updatedBy,
          ]),
        };
      case 'Timetable':
        return {
          counts,
          headers: ['semester', 'classCode', 'subjectCode', 'teacherId', 'day', 'period', 'roomId', 'duration', 'isPinned'],
          rows: db.timetable.map((sl) => [
            String(sl.semester),
            sl.classCode,
            sl.subjectCode,
            sl.teacherId,
            sl.day,
            sl.period,
            sl.roomId,
            String(sl.duration),
            String(sl.isPinned),
          ]),
        };
      case 'Attendance':
        return {
          counts,
          headers: ['date', 'classCode', 'studentId', 'status', 'note', 'updatedBy'],
          rows: db.attendance.map((a) => [a.date, a.classCode, a.studentId, a.status, a.note, a.updatedBy]),
        };
      case 'Config':
      default:
        return {
          counts,
          headers: ['key', 'value'],
          rows: [
            ['activeAcademicYear', db.config.activeAcademicYear],
            ['academicYears', (db.config.academicYears ?? []).join(', ')],
            ['activeSemester', String(db.config.activeSemester)],
            ['lockedTerms', (db.config.lockedTerms ?? []).join(', ')],
            ['morningPeriods', String(db.config.morningPeriods)],
            ['labRooms', db.config.labRooms.join(', ')],
            ['allowSplit2h', String(db.config.allowSplit2h)],
            ['restrictIctToHighSchool', String(db.config.restrictIctToHighSchool)],
            ['allowIctTheoryInHomeroom', String(db.config.allowIctTheoryInHomeroom)],
            ['schoolNameKm', db.config.schoolNameKm],
            ['schoolNameEn', db.config.schoolNameEn],
            ['appsScriptUrl', db.config.appsScriptUrl || getStoredAppsScriptUrl() || ''],
          ],
        };
    }
  }, [db, selectedTab]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tabData.rows;
    return tabData.rows.filter((r) => r.some((cell) => cell.toLowerCase().includes(q)));
  }, [tabData.rows, search]);

  const handleFullBackup = () => {
    downloadWorkbook(`${db.spreadsheetTitle.replace(/\s+/g, '_')}_backup.xlsx`, [
      {
        name: 'Classes',
        rows: [
          ['classCode', 'grade', 'section', 'track', 'shift', 'status', 'homeroomTeacherId', 'maxStudents', 'academicYear', 'roomName'],
          ...db.classes.map((c) => [c.classCode, c.grade, c.section, c.track, c.shift, c.status, c.homeroomTeacherId, c.maxStudents, c.academicYear, c.roomName]),
        ],
      },
      {
        name: 'Students',
        rows: [
          [...STUDENT_SHEET_HEADERS],
          ...db.students.map(studentToSheetRow),
        ],
      },
      {
        name: 'Teachers',
        rows: [
          [...TEACHER_CSV_HEADERS],
          ...db.teachers.map((t) => [
            t.teacherId,
            t.familyName || t.fullName.split(/\s+/)[0] || '',
            t.givenName || t.fullName.split(/\s+/).slice(1).join(' ') || '',
            t.fullName || t.khmerName,
            formatTeacherGenderKm(t.gender),
            t.dob,
            t.phone,
            t.specialization || t.subject,
            t.subject,
            t.position || 'បង្រៀន',
            t.department || 'បង្រៀន',
            t.academicYear || db.config.activeAcademicYear,
            t.teachingClasses.join(';'),
            t.status || 'active',
          ]),
        ],
      },
      {
        name: 'Accounts',
        rows: [
          ['uid', 'email', 'displayName', 'role', 'teacherId', 'assignedClasses', 'assignedSubjects', 'status', 'source'],
          ...db.accounts.map((a) => [a.uid, a.email, a.displayName, a.role, a.teacherId, a.assignedClasses.join(','), a.assignedSubjects.join(','), a.status, a.source]),
        ],
      },
      {
        name: 'Scores',
        rows: [
          ['academicYear', 'classCode', 'termId', 'studentId', 'subjectCode', 'score', 'updatedAt', 'updatedBy'],
          ...db.scores.map((sc) => [sc.academicYear, sc.classCode, sc.termId, sc.studentId, sc.subjectCode, sc.score, sc.updatedAt, sc.updatedBy]),
        ],
      },
      {
        name: 'Timetable',
        rows: [
          ['semester', 'id', 'classCode', 'subjectCode', 'teacherId', 'day', 'period', 'roomId', 'duration', 'isPinned', 'isManualLock'],
          ...db.timetable.map((sl) => [sl.semester, sl.id, sl.classCode, sl.subjectCode, sl.teacherId, sl.day, sl.period, sl.roomId, sl.duration, String(sl.isPinned), String(sl.isManualLock)]),
        ],
      },
      {
        name: 'Attendance',
        rows: [
          ['date', 'classCode', 'studentId', 'status', 'note', 'updatedBy'],
          ...db.attendance.map((a) => [a.date, a.classCode, a.studentId, a.status, a.note, a.updatedBy]),
        ],
      },
    ]);
  };

  const handleSwitchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractSpreadsheetId(sheetInput);
    if (!id) {
      setSwitchError('Enter a valid Google Sheet URL or spreadsheet ID.');
      return;
    }
    setSwitchError(null);
    setBusy(true);
    try {
      await onSwitchSpreadsheet(id);
      setSheetInput('');
    } catch (err: unknown) {
      setSwitchError(err instanceof Error ? err.message : 'Unable to connect spreadsheet.');
    } finally {
      setBusy(false);
    }
  };

  const totalRecords =
    db.classes.length +
    db.students.length +
    db.teachers.length +
    db.accounts.length +
    db.scores.length +
    db.timetable.length +
    db.attendance.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">៩. មូលដ្ឋានទិន្នន័យ Google Sheet</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Google Sheet Database
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Live table inspector, schema overview, full Excel backup, and spreadsheet connection manager.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loadingDb}
            onClick={() => void onReload()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingDb ? 'animate-spin' : ''}`} />
            Sync Now
          </button>
          <button
            type="button"
            onClick={() => {
              const filename = downloadJsonBackup(db);
              onToast?.('success', `Exported JSON backup: ${filename}`);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Backup (.json)
          </button>
          {onImportJsonBackup && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#C9A875] bg-[#FFFCF6] px-3 py-2 text-xs font-semibold text-[#59131A] hover:bg-[#FAF3E8] whitespace-nowrap shrink-0">
              <Upload className="h-3.5 w-3.5" />
              Restore (.json)
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  e.target.value = '';
                  try {
                    const text = await file.text();
                    const parsed = parseJsonBackup(text, db);
                    setPendingJsonImport({
                      fileName: file.name,
                      label: parsed.formatLabel,
                      details: [
                        `Academic Year: ${parsed.academicYear}`,
                        `Students: ${parsed.stats.students.toLocaleString()}`,
                        `Scores: ${parsed.stats.scores.toLocaleString()} (${parsed.stats.matchedStudentsInScores.toLocaleString()} matched)`,
                        `Classes: ${parsed.stats.classes} · Teachers: ${parsed.stats.teachers}`,
                        ...(parsed.stats.termsDetected.length
                          ? [`Terms: ${parsed.stats.termsDetected.join(', ')}`]
                          : []),
                      ],
                      payload: parsed.payload,
                    });
                  } catch (err: unknown) {
                    onToast?.(
                      'error',
                      err instanceof Error ? err.message : 'Unable to parse JSON backup file.'
                    );
                  }
                }}
              />
            </label>
          )}
          <button
            type="button"
            onClick={handleFullBackup}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Backup (.xlsx)
          </button>
          {sheetUrl && (
            <a
              href={sheetUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open in Google Sheets
            </a>
          )}
        </div>
      </div>

      {/* Warning banner when malformed class rows are detected */}
      {invalidClasses.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
            <div>
              <p className="font-semibold">
                Detected {invalidClasses.length} invalid class row(s) in Google Sheets:{' '}
                <span className="font-mono">{invalidClasses.map((c) => c.classCode).join(', ')}</span>
              </p>
              <p className="text-rose-700 mt-0.5">
                Valid class codes must start with grades 7–12 and a section letter (e.g. 7A, 10G(CL1), 12F(CL2)).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setConfirmCleanClasses(true)}
            className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 whitespace-nowrap shrink-0"
          >
            Clean Invalid Classes ({invalidClasses.length})
          </button>
        </div>
      )}

      {/* Connected Spreadsheet Summary */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Connected Spreadsheet</p>
          <p className="mt-1 text-sm font-semibold text-slate-900 truncate" title={db.spreadsheetTitle}>
            {db.spreadsheetTitle}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500 truncate">
            {db.spreadsheetId}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Database Tabs</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {SHEET_TABS.length}
          </p>
          <p className="mt-0.5 text-xs text-emerald-700">Schema verified</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Live Rows Synced</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {totalRecords.toLocaleString()}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
            {db.scores.length} score rows
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Last Synced</p>
          <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
            {db.lastSyncedAt ? new Date(db.lastSyncedAt).toLocaleTimeString() : '—'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {db.lastSyncedAt ? new Date(db.lastSyncedAt).toLocaleDateString() : 'Not synced yet'}
          </p>
        </div>
      </div>

      {/* Multi-User Live Google Sheets Sync (Apps Script Web App) + All Users Accounts Sync */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="lg:col-span-2 rounded-xl border border-[#D4A56A]/60 bg-[#FFFCF6] p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[#59131A]">
                <Globe className="h-4 w-4 text-[#721821]" />
                Multi-User Live Google Sheets Sync (Apps Script Web App)
              </h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Deploy this script once inside your Google Sheet (<span className="font-mono">Extensions → Apps Script → Deploy → Web app</span>, Execute as <span className="font-semibold">Me</span>, Access <span className="font-semibold">Anyone</span>). Then every teacher &amp; student on any phone or computer loads live data and saves scores, attendance, passwords, and registrations directly to your Google Sheet.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 2000);
                  } catch {
                    setShowScriptCode(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A56A] bg-white px-3 py-1.5 text-xs font-semibold text-[#59131A] hover:bg-[#FAF3E8]"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCode ? 'Copied!' : 'Copy Code.gs'}
              </button>
              <button
                type="button"
                onClick={() => setShowScriptCode((v) => !v)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {showScriptCode ? 'Hide Code' : 'View Code'}
              </button>
            </div>
          </div>

          {showScriptCode && (
            <pre className="max-h-56 overflow-auto rounded-lg border border-slate-200 bg-slate-900 p-3 text-[11px] font-mono text-emerald-200 leading-relaxed">
              {APPS_SCRIPT_CODE}
            </pre>
          )}

          <div className="flex flex-wrap gap-2">
            <input
              type="url"
              value={scriptUrlInput}
              onChange={(e) => {
                setScriptUrlInput(e.target.value);
                setScriptStatus(null);
              }}
              placeholder="https://script.google.com/macros/s/AKfycb.../exec"
              className="flex-1 min-w-[240px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
            />
            <button
              type="button"
              disabled={testingScript || !scriptUrlInput.trim()}
              onClick={async () => {
                setTestingScript(true);
                setScriptStatus(null);
                try {
                  const res = await pingAppsScript(scriptUrlInput);
                  if (res.ok) {
                    setScriptStatus({
                      tone: 'ok',
                      text: `Connected to "${res.title || 'Google Sheet'}" successfully.`,
                    });
                  } else {
                    setScriptStatus({ tone: 'err', text: res.error || 'Connection test failed.' });
                  }
                } catch (err: unknown) {
                  setScriptStatus({
                    tone: 'err',
                    text: err instanceof Error ? err.message : 'Unable to reach Web App URL.',
                  });
                } finally {
                  setTestingScript(false);
                }
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              {testingScript ? 'Testing...' : 'Test Connection'}
            </button>
            <button
              type="button"
              disabled={busy || !scriptUrlInput.trim()}
              onClick={async () => {
                const clean = scriptUrlInput.trim();
                if (!isValidAppsScriptUrl(clean)) {
                  setScriptStatus({
                    tone: 'err',
                    text: 'URL must start with https://script.google.com/macros/s/ and end with /exec',
                  });
                  return;
                }
                setBusy(true);
                setScriptStatus(null);
                try {
                  await onSaveAppsScriptUrl(clean);
                  setStoredAppsScriptUrl(clean);
                  setScriptStatus({
                    tone: 'ok',
                    text: 'Saved Web App URL to Google Sheets Config tab and this browser.',
                  });
                } catch (err: unknown) {
                  setScriptStatus({
                    tone: 'err',
                    text: err instanceof Error ? err.message : 'Failed to save Web App URL.',
                  });
                } finally {
                  setBusy(false);
                }
              }}
              className="rounded-lg bg-[#721821] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] disabled:opacity-50 whitespace-nowrap"
            >
              Save URL to Sheet
            </button>
          </div>

          {scriptStatus && (
            <p
              className={`text-xs font-medium ${
                scriptStatus.tone === 'ok' ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {scriptStatus.text}
            </p>
          )}
        </section>

        {/* Sync All Users (Teachers + Students) to Accounts Tab */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Users className="h-4 w-4 text-[#721821]" />
              Sync All Users to Accounts
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Ensures every Teacher (phone username) and every Student (Student ID username) has a login row inside the Google Sheets <span className="font-mono">Accounts</span> tab. Existing custom passwords are preserved.
            </p>
            <div className="pt-1 font-mono text-[11px] text-slate-500 space-y-0.5">
              <p>Teachers: {db.teachers.length}</p>
              <p>Students: {db.students.length}</p>
              <p>Accounts rows: {db.accounts.length}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmSyncUsers(true)}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#59131A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#460E14] disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync Teachers + Students
          </button>
        </section>
      </div>

      {/* 9-Tab Interactive Sheet Explorer */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 bg-slate-50/60">
          <div className="flex flex-wrap items-center gap-1">
            {SHEET_TABS.map((tabName) => {
              const active = selectedTab === tabName;
              return (
                <button
                  key={tabName}
                  type="button"
                  onClick={() => {
                    setSelectedTab(tabName);
                    setSearch('');
                  }}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-emerald-800 shadow-sm border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tabName}{' '}
                  <span className="font-mono text-[10px] text-slate-400">
                    ({tabData.counts[tabName]})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${selectedTab} rows...`}
              className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-1.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
          <p className="text-xs font-mono tabular-nums text-slate-500">
            Showing {Math.min(filteredRows.length, 150)} of {filteredRows.length} rows
          </p>
        </div>

        <div className="overflow-x-auto max-h-[420px]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 font-mono text-slate-600">
              <tr>
                <th className="px-3 py-2.5 w-12 text-slate-400">#</th>
                {tabData.headers.map((h) => (
                  <th key={h} className="px-3 py-2.5 whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-mono">
              {filteredRows.slice(0, 150).map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-50">
                  <td className="px-3 py-2 text-slate-400 tabular-nums">{rIdx + 2}</td>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-slate-800 whitespace-nowrap max-w-[240px] truncate">
                      {cell || '—'}
                    </td>
                  ))}
                </tr>
              ))}
              {filteredRows.length === 0 && (
                <tr>
                  <td
                    colSpan={tabData.headers.length + 1}
                    className="px-4 py-10 text-center font-sans text-sm text-slate-500"
                  >
                    No rows match in the <span className="font-mono">{selectedTab}</span> tab.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Connection Management Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Switch Existing Spreadsheet */}
        <form
          onSubmit={handleSwitchSubmit}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Link2 className="h-4 w-4 text-emerald-600" />
            Switch to Another Google Sheet
          </div>
          <p className="text-xs text-slate-600">
            Paste any Google Sheet URL or ID. Missing database tabs are created automatically with headers.
          </p>
          <input
            type="text"
            value={sheetInput}
            onChange={(e) => setSheetInput(e.target.value)}
            placeholder="https://docs.google.com/spreadsheets/d/..."
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
          />
          {switchError && <p className="text-xs text-rose-700">{switchError}</p>}
          <button
            type="submit"
            disabled={busy || !sheetInput.trim()}
            className="w-full rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            Connect Spreadsheet
          </button>
        </form>

        {/* Create New Database Sheet */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Plus className="h-4 w-4 text-emerald-600" />
            Create New Database Sheet
          </div>
          <input
            type="text"
            value={newSheetTitle}
            onChange={(e) => setNewSheetTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            placeholder="Spreadsheet name"
          />
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={newIncludeStarter}
              onChange={(e) => setNewIncludeStarter(e.target.checked)}
              className="h-3.5 w-3.5 accent-emerald-600"
            />
            Include official 39-section blueprint &amp; starter scores
          </label>
          <button
            type="button"
            onClick={() => setConfirmCreate(true)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <FileSpreadsheet className="inline h-3.5 w-3.5 mr-1.5" />
            Create New Sheet
          </button>
        </div>

        {/* Initialize / Reset with Official 39-Section Blueprint */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Database className="h-4 w-4 text-amber-600" />
            Official 39-Section Blueprint
          </div>
          <p className="text-xs text-slate-600">
            Populates this spreadsheet with Grades 7–12 (39 sections), 14 MoEYS subjects, Grade+Stream hours, starter students, teachers, and exam scores.
          </p>
          <button
            type="button"
            onClick={() => setConfirmStarter(true)}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Initialize 39-Section Blueprint
          </button>
        </div>
      </div>

      <ConfirmModal
        open={confirmCreate}
        title="Create New Google Sheet Database?"
        description={`Creates a brand-new spreadsheet named "${newSheetTitle.trim() || DATABASE_SPREADSHEET_TITLE}" in your Google Drive with all ${SHEET_TABS.length} database tabs.`}
        details={[
          newIncludeStarter
            ? 'Includes 39 official sections, starter students, teachers, and sample exam scores.'
            : 'Creates empty structured tables with headers only.',
        ]}
        confirmLabel="Create Sheet"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            await onCreateNewSpreadsheet(
              newSheetTitle.trim() || DATABASE_SPREADSHEET_TITLE,
              newIncludeStarter
            );
            setConfirmCreate(false);
          } finally {
            setBusy(false);
          }
        }}
        onCancel={() => setConfirmCreate(false)}
      />

      <ConfirmModal
        open={confirmStarter}
        tone="amber"
        title="Overwrite Tabs with Official 39-Section Blueprint?"
        description={`This will replace all rows in "${db.spreadsheetTitle}" (Classes, Students, Teachers, Accounts, Scores, CurriculumProfiles, and Config) with the official 39-section blueprint and starter dataset.`}
        details={[
          '39 sections across Grades 7–12 (including 10G(CL1) and 12F(CL2))',
          '14 MoEYS subjects & stream-specific Science/Social hours',
          'Includes 2 intentional teacher-account mismatches so you can test one-click sync',
        ]}
        confirmLabel="Initialize Blueprint"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            await onLoadStarterData();
            setConfirmStarter(false);
          } finally {
            setBusy(false);
          }
        }}
        onCancel={() => setConfirmStarter(false)}
      />

      <ConfirmModal
        open={confirmSyncUsers}
        tone="amber"
        title="Sync All Teachers & Students to Accounts Tab?"
        description="Creates or updates login rows in the Google Sheets Accounts tab for all teachers (phone username) and all students (Student ID username). Existing custom passwords are never overwritten."
        details={[
          `${db.teachers.length} teacher profiles`,
          `${db.students.length} student records`,
          'Default password for new accounts: 123 (stored as salted SHA-256 hash)',
        ]}
        confirmLabel="Sync All Users"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            await onSyncAllUsersToAccounts();
            setConfirmSyncUsers(false);
          } finally {
            setBusy(false);
          }
        }}
        onCancel={() => setConfirmSyncUsers(false)}
      />

      <ConfirmModal
        open={confirmCleanClasses}
        tone="danger"
        title={`Remove ${invalidClasses.length} Invalid Class Row(s)?`}
        description="Removes malformed rows (such as score header rows accidentally saved inside the Classes tab) from Google Sheets."
        details={invalidClasses.map((c) => `${c.classCode} (${c.academicYear || 'invalid'})`)}
        confirmLabel="Clean & Save Classes"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            await onCleanInvalidClasses();
            setConfirmCleanClasses(false);
          } finally {
            setBusy(false);
          }
        }}
        onCancel={() => setConfirmCleanClasses(false)}
      />
      <ConfirmModal
        open={Boolean(pendingJsonImport)}
        tone="amber"
        title="Restore Google Sheet Database from JSON?"
        description={`Restores data from "${pendingJsonImport?.fileName ?? ''}" (${pendingJsonImport?.label ?? ''}) into your connected Google Sheet.`}
        details={pendingJsonImport?.details}
        confirmLabel="Restore to Google Sheet"
        busy={busy}
        onConfirm={async () => {
          if (!pendingJsonImport || !onImportJsonBackup) return;
          setBusy(true);
          try {
            await onImportJsonBackup(
              pendingJsonImport.payload,
              `Restored JSON backup "${pendingJsonImport.fileName}" to Google Sheets`
            );
            setPendingJsonImport(null);
          } finally {
            setBusy(false);
          }
        }}
        onCancel={() => setPendingJsonImport(null)}
      />
    </div>
  );
}
