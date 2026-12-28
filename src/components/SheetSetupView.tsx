import { useEffect, useState } from 'react';
import { FileSpreadsheet, Link2, LogOut, Plus, RefreshCw, Sparkles } from 'lucide-react';
import { DATABASE_SPREADSHEET_TITLE, SCHOOL_LOGO_URL, SCHOOL_NAME_EN, SCHOOL_NAME_KM, SHEET_TABS } from '../constants/moeys';
import {
  extractSpreadsheetId,
  listAppSpreadsheets,
  type DriveSpreadsheetFile,
} from '../utils/sheetsApi';
import { ConfirmModal } from './ConfirmModal';

export function SheetSetupView({
  userEmail,
  userName,
  accessToken,
  lastError,
  onConnectExisting,
  onCreateNew,
  onSignOut,
  onAuthExpired,
}: {
  userEmail: string;
  userName: string;
  accessToken: string;
  lastError: string | null;
  onConnectExisting: (spreadsheetId: string) => Promise<void>;
  onCreateNew: (title: string, includeStarterData: boolean) => Promise<void>;
  onSignOut: () => void;
  onAuthExpired: () => void;
}) {
  const [files, setFiles] = useState<DriveSpreadsheetFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(true);
  const [manualInput, setManualInput] = useState('');
  const [newTitle, setNewTitle] = useState(DATABASE_SPREADSHEET_TITLE);
  const [includeStarter, setIncludeStarter] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmCreate, setConfirmCreate] = useState(false);
  const [localError, setLocalError] = useState<string | null>(lastError);

  const loadFiles = async () => {
    setLoadingFiles(true);
    setLocalError(null);
    try {
      const list = await listAppSpreadsheets(accessToken);
      setFiles(list);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to list spreadsheets';
      if (msg.toLowerCase().includes('expired') || msg.includes('401')) {
        onAuthExpired();
        return;
      }
      setLocalError(msg);
    } finally {
      setLoadingFiles(false);
    }
  };

  useEffect(() => {
    void loadFiles();
  }, [accessToken]);

  const handleConnectManual = async () => {
    const id = extractSpreadsheetId(manualInput);
    if (!id) {
      setLocalError('Please paste a valid Google Sheet URL or spreadsheet ID.');
      return;
    }
    setBusy(true);
    setLocalError(null);
    try {
      await onConnectExisting(id);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Failed to open spreadsheet.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCreate = async () => {
    setBusy(true);
    setLocalError(null);
    try {
      await onCreateNew(newTitle.trim() || DATABASE_SPREADSHEET_TITLE, includeStarter);
      setConfirmCreate(false);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Failed to create spreadsheet.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={SCHOOL_LOGO_URL}
              alt={SCHOOL_NAME_EN}
              className="h-9 w-9 shrink-0 rounded-full border border-slate-200 bg-white object-contain p-0.5"
            />
            <span className="text-base font-bold text-slate-900 whitespace-nowrap shrink-0">
              {SCHOOL_NAME_EN}
            </span>
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden sm:inline text-xs text-slate-500 truncate max-w-[220px]">
              {userEmail}
            </span>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10 space-y-6">
        <div className="space-y-1">
          <p className="text-xs font-medium text-emerald-700">
            {SCHOOL_NAME_KM} · Connected as {userName || userEmail}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Connect Your Google Sheets School Database
          </h1>
          <p className="text-sm text-slate-600">
            Select an existing school database spreadsheet, paste a Google Sheet URL/ID, or create a new spreadsheet with all {SHEET_TABS.length} database tabs.
          </p>
        </div>

        {(localError || lastError) && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {localError || lastError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Option 1: Create new Google Sheet Database */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <Plus className="h-5 w-5 text-emerald-600 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900">
                Create New Database Spreadsheet
              </h2>
            </div>
            <p className="text-sm text-slate-600">
              Creates a structured Google Sheet in your Drive with tabs for Classes, Students, Subjects, Curriculum Profiles, Teachers, Accounts, Scores, Timetable, Attendance, and Config.
            </p>

            <div className="space-y-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Spreadsheet Name</span>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  placeholder="SATKHS_School_Database"
                />
              </label>

              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeStarter}
                  onChange={(e) => setIncludeStarter(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-emerald-600"
                />
                <div className="text-xs leading-relaxed text-slate-700">
                  <span className="font-semibold text-slate-900 inline-flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                    Initialize with official 39-section blueprint &amp; starter records
                  </span>
                  <span className="block mt-0.5 text-slate-500">
                    Populates Grades 7–12 (39 sections), 14 MoEYS subjects, Grade+Stream curriculum hours, sample students, teachers (including 2 sync mismatches to test reconciliation), and Semester 1 &amp; 2 exam scores.
                  </span>
                </div>
              </label>
            </div>

            <button
              type="button"
              onClick={() => setConfirmCreate(true)}
              disabled={busy}
              className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors disabled:opacity-60"
            >
              Create Google Sheet Database
            </button>
          </section>

          {/* Option 2: Connect existing */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <FileSpreadsheet className="h-5 w-5 text-emerald-600 shrink-0" />
                <h2 className="text-base font-semibold text-slate-900">
                  Open Existing Spreadsheet
                </h2>
              </div>
              <button
                type="button"
                onClick={loadFiles}
                disabled={loadingFiles}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Link2 className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="Paste Google Sheet URL or ID..."
                  className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
              <button
                type="button"
                onClick={handleConnectManual}
                disabled={busy || !manualInput.trim()}
                className="rounded-lg border border-slate-200 bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Open
              </button>
            </div>

            <div className="flex-1 space-y-2 border-t border-slate-200 pt-3">
              <p className="text-xs font-medium text-slate-500">
                Spreadsheets created with this app
              </p>
              {loadingFiles ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((k) => (
                    <div key={k} className="h-11 rounded-lg bg-slate-100 animate-pulse" />
                  ))}
                </div>
              ) : files.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                  No app-created spreadsheets found yet. Create a new database spreadsheet on the left to get started.
                </div>
              ) : (
                <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 max-h-60 overflow-y-auto">
                  {files.map((f) => (
                    <li key={f.id}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          setLocalError(null);
                          try {
                            await onConnectExisting(f.id);
                          } catch (err: unknown) {
                            setLocalError(err instanceof Error ? err.message : 'Unable to load sheet');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-slate-50 transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">{f.name}</p>
                          <p className="text-xs text-slate-500 font-mono tabular-nums">
                            {f.modifiedTime ? new Date(f.modifiedTime).toLocaleDateString() : '—'}
                          </p>
                        </div>
                        <span className="text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
                          Connect
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </main>

      <ConfirmModal
        open={confirmCreate}
        title="Create Google Sheets Database?"
        description={`This will create a new Google Spreadsheet named "${newTitle.trim() || DATABASE_SPREADSHEET_TITLE}" in your Google Drive with ${SHEET_TABS.length} structured tabs.`}
        details={[
          `Tabs: ${SHEET_TABS.join(', ')}`,
          includeStarter
            ? 'Initial data: 39 official sections (Grades 7–12), 14 MoEYS subjects, Grade+Stream curriculum, starter students, teachers, and sample exam scores.'
            : 'Initial data: Clean empty tables with column headers only (plus your admin account).',
        ]}
        confirmLabel="Create Spreadsheet"
        busy={busy}
        onConfirm={handleConfirmCreate}
        onCancel={() => setConfirmCreate(false)}
      />
    </div>
  );
}
