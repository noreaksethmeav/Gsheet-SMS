import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowUpCircle,
  Award,
  BarChart2,
  BookMarked,
  BookOpen,
  BookOpenCheck,
  Building2,
  Calendar,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Database,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Home,
  IdCard,
  KeyRound,
  ListChecks,
  Lock,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  Smartphone,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_SUBJECTS,
  SCHOOL_LOGO_URL,
  buildDefaultCurriculumProfiles,
  getRoleLabel,
  getSchoolName,
} from './constants/moeys';
import { LanguageSwitcher, useLanguage } from './i18n/LanguageContext';
import { buildEmptySchoolBlueprint, buildStarterSchoolBlueprint } from './data/bootstrapBlueprint';
import {
  DEFAULT_EXAM_FILTERS,
  computeCohortAnalytics,
} from './utils/analytics';
import {
  clearAccessToken,
  formatGoogleSignInError,
  googleSignIn,
  initAuth,
  logout,
} from './utils/auth';
import {
  SheetsAuthError,
  createSchoolDatabaseSpreadsheet,
  exportReportToNewGoogleSheet,
  isValidClassCode,
  loadSchoolDatabase,
  saveDatabaseTabs,
} from './utils/sheetsApi';
import {
  getStoredAppsScriptUrl,
  loadDatabaseViaAppsScript,
  registerStudentViaAppsScript,
  saveTabsViaAppsScript,
  setStoredAppsScriptUrl,
  updatePasswordViaAppsScript,
} from './utils/appsScriptApi';
import { hashPassword } from './utils/passwordHash';
import { loadOfflineSnapshot, saveOfflineSnapshot } from './utils/offlineSnapshot';
import {
  buildStudentViewerDatabase,
  buildTeacherPortalDatabase,
  registerStudentPortalAccount,
  syncTeacherAuthIndex,
  updateCachedTeacherPassword,
  verifyPortalLogin,
  type StudentLocalSession,
  type TeacherLocalSession,
} from './utils/teacherAuth';
import { readQrIntentFromLocation } from './utils/qrPortal';
import {
  detectTeacherAccountMismatches,
  ensureAllStudentsHaveLogins,
  ensureAllTeachersHaveLogins,
  reconcileAllMismatches,
  resolveScoreInputScope,
} from './utils/teacherSync';
import type {
  AttendanceRecord,
  AttendanceStatus,
  CurriculumProfile,
  ExamFilterState,
  SchoolClass,
  SchoolConfig,
  SchoolDatabase,
  ScoreRecord,
  Student,
  TeacherProfile,
  TimetableSlot,
  UserAccountRecord,
  UserRole,
} from './types/school';
import { AttendanceView } from './components/AttendanceView';
import { AutoTimetableView } from './components/AutoTimetableView';
import { CheckingScoresView } from './components/CheckingScoresView';
import { ClassesCurriculumAccountsView } from './components/ClassesCurriculumAccountsView';
import { CommitteesView } from './components/CommitteesView';
import { ConfirmModal } from './components/ConfirmModal';
import { CurriculumSettingsView } from './components/CurriculumSettingsView';
import { DashboardHomeView } from './components/DashboardHomeView';
import { DatabaseManagerView } from './components/DatabaseManagerView';
import { EvaluationDecisionsView } from './components/EvaluationDecisionsView';
import { ExamAttendanceView } from './components/ExamAttendanceView';
import { GeminiChatPanel } from './components/GeminiChatPanel';
import { HonorCertificatesView } from './components/HonorCertificatesView';
import { ImportExportHubView } from './components/ImportExportHubView';
import { RankingReportView } from './components/RankingReportView';
import { ScoreAuditView } from './components/ScoreAuditView';
import { ScoreInputView } from './components/ScoreInputView';
import { ScoreTranscriptView } from './components/ScoreTranscriptView';
import {
  AcademicYearsView,
  AnnualPromotionView,
  LockTermsView,
  SecurityPasswordView,
} from './components/SettingsModulesView';
import { SheetSetupView } from './components/SheetSetupView';
import { SignedOutLanding } from './components/SignedOutLanding';
import { StudentIdCard } from './components/StudentIdCard';
import { StudentPortalView } from './components/StudentPortalView';
import { StudentsClassesView } from './components/StudentsClassesView';
import { StudentIDCardsView, StudentStatsView } from './components/StudentStatsAndCardsView';
import { SummaryAFView } from './components/SummaryAFView';
import { TeachersStaffView } from './components/TeachersStaffView';
import { ToastStack, type ToastMessage } from './components/Toast';
import { TrackingBookView } from './components/TrackingBookView';

type MenuKey =
  | 'home'
  | 'teachers_staff'
  | 'students_roster'
  | 'student_stats'
  | 'student_cards'
  | 'school_committees'
  | 'score_input'
  | 'checking_scores'
  | 'score_audit'
  | 'ranking_report'
  | 'summary_af'
  | 'score_transcript'
  | 'exam_attendance'
  | 'tracking_book'
  | 'honor_certificates'
  | 'evaluation_decisions'
  | 'classes_curriculum_accounts'
  | 'attendance'
  | 'auto_timetable'
  | 'ai_assistant'
  | 'change_password'
  | 'import_export'
  | 'settings_locks'
  | 'settings_curriculum'
  | 'settings_years'
  | 'settings_promotion'
  | 'database_manager';

const VIEWER_MENU_KEYS: MenuKey[] = [
  'checking_scores',
  'score_audit',
  'ranking_report',
  'score_transcript',
];

const LAST_SHEET_KEY = 'satkhs_last_spreadsheet_id';

const AUTO_SYNC_INTERVAL_MS = 15_000;

export default function App() {
  const { lang, t } = useLanguage();
  const schoolName = getSchoolName(lang);
  const isAutoSyncingRef = useRef(false);
  const isSavingRef = useRef(false);
  const saveSeqRef = useRef(0);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [teacherSession, setTeacherSession] = useState<TeacherLocalSession | null>(null);
  const [studentSession, setStudentSession] = useState<StudentLocalSession | null>(null);

  const [db, setDb] = useState<SchoolDatabase | null>(null);
  const [loadingDb, setLoadingDb] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  const [activeMenu, setActiveMenu] = useState<MenuKey>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState({
    students: true,
    exams: false,
    settings: true,
  });

  const [filters, setFilters] = useState<ExamFilterState>(DEFAULT_EXAM_FILTERS);
  const [previewRole, setPreviewRole] = useState<UserRole>('SUPER_ADMIN');
  const [previewTeacherId, setPreviewTeacherId] = useState<string | null>(null);

  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [pendingQrStudentId, setPendingQrStudentId] = useState<string | null>(() => {
    const intent = readQrIntentFromLocation();
    if (intent && typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    return intent?.studentId ?? null;
  });
  const [qrModalBusy, setQrModalBusy] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6000);
  }, []);

  const handleAuthExpired = useCallback(() => {
    clearAccessToken();
    setAccessToken(null);
    setNeedsAuth(true);
    setAuthNotice(t.status.sessionExpired);
  }, [t.status.sessionExpired]);

  const connectSpreadsheet = useCallback(
    async (token: string, spreadsheetId: string, silentIfMissing = false) => {
      setLoadingDb(true);
      setSetupError(null);
      try {
        const loaded = await loadSchoolDatabase(token, spreadsheetId);
        if (loaded.config.appsScriptUrl) {
          setStoredAppsScriptUrl(loaded.config.appsScriptUrl);
        }
        setDb(loaded);
        syncTeacherAuthIndex(loaded);
        await saveOfflineSnapshot(loaded);
        localStorage.setItem(LAST_SHEET_KEY, loaded.spreadsheetId);
        if (loaded.teachers.length > 0 && !previewTeacherId) {
          setPreviewTeacherId(loaded.teachers[0].teacherId);
        }
      } catch (err: unknown) {
        if (err instanceof SheetsAuthError) {
          handleAuthExpired();
          return;
        }
        const msg = err instanceof Error ? err.message : 'Unable to open Google Sheet database.';
        if (!silentIfMissing) {
          setSetupError(msg);
          pushToast({ tone: 'error', text: msg });
        }
        throw err;
      } finally {
        setLoadingDb(false);
      }
    },
    [handleAuthExpired, previewTeacherId, pushToast]
  );

  const loadLiveOrCachedDatabase = useCallback(async (): Promise<{
    snapshot: SchoolDatabase | null;
    fromLiveSheet: boolean;
  }> => {
    const scriptUrl = getStoredAppsScriptUrl();
    if (scriptUrl) {
      try {
        const live = await loadDatabaseViaAppsScript(scriptUrl);
        syncTeacherAuthIndex(live);
        await saveOfflineSnapshot(live);
        return { snapshot: live, fromLiveSheet: true };
      } catch (err: unknown) {
        const cached = await loadOfflineSnapshot();
        pushToast({
          tone: 'error',
          text:
            err instanceof Error
              ? `Could not reach live Google Sheet Web App (${err.message}). Using last cached snapshot.`
              : 'Could not reach live Google Sheet Web App. Using last cached snapshot.',
        });
        return { snapshot: cached, fromLiveSheet: false };
      }
    }
    const cached = await loadOfflineSnapshot();
    return { snapshot: cached, fromLiveSheet: false };
  }, [pushToast]);

  useEffect(() => {
    const unsub = initAuth(
      (signedInUser, token) => {
        setUser(signedInUser);
        setAccessToken(token);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setAccessToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    if (!accessToken || db) return;
    const savedId = localStorage.getItem(LAST_SHEET_KEY);
    if (savedId) {
      connectSpreadsheet(accessToken, savedId, true).catch(() => {
        localStorage.removeItem(LAST_SHEET_KEY);
      });
    }
  }, [accessToken, db, connectSpreadsheet]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const res = await googleSignIn();
      if (res) {
        setTeacherSession(null);
        setStudentSession(null);
        setDb(null);
        setUser(res.user);
        setAccessToken(res.accessToken);
        setNeedsAuth(false);
        setPreviewRole('SUPER_ADMIN');
      }
    } catch (err) {
      setAuthNotice(formatGoogleSignInError(err));
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleTeacherSignIn = async (identifier: string, password: string): Promise<string | null> => {
    const { snapshot, fromLiveSheet } = await loadLiveOrCachedDatabase();
    if (snapshot) {
      syncTeacherAuthIndex(snapshot);
    }

    const res = verifyPortalLogin(identifier, password, snapshot);
    if (res.kind === 'error') return res.error;

    if (res.kind === 'student') {
      const viewerDb = buildStudentViewerDatabase(res.session, snapshot);
      setTeacherSession(null);
      setStudentSession(res.session);
      setPendingQrStudentId(null);
      setDb(viewerDb);
      setActiveMenu('checking_scores');
      setAuthNotice(null);
      pushToast({
        tone: 'success',
        text: `Signed in as ${res.session.khmerName} (${res.session.studentId})${fromLiveSheet ? ' · Live Google Sheet' : ''}.`,
      });
      return null;
    }

    const portalDb = buildTeacherPortalDatabase(res.session, snapshot);
    setStudentSession(null);
    setTeacherSession(res.session);
    setDb(portalDb);
    setPreviewRole(res.session.role);
    setPreviewTeacherId(res.session.teacherId || null);
    setActiveMenu('home');
    setAuthNotice(null);
    pushToast({
      tone: 'success',
      text: `Signed in as ${res.session.displayName} (${res.session.username})${fromLiveSheet ? ' · Live Google Sheet' : ''}.`,
    });
    return null;
  };

  const handleStudentRegister = async (params: {
    studentId: string;
    fullName: string;
    phone: string;
    classCode: string;
    password: string;
  }): Promise<string | null> => {
    const { snapshot } = await loadLiveOrCachedDatabase();
    if (snapshot) {
      syncTeacherAuthIndex(snapshot);
    }
    const res = registerStudentPortalAccount(params);
    if (!res.ok) return res.error;

    const scriptUrl = snapshot?.config.appsScriptUrl || getStoredAppsScriptUrl();
    if (scriptUrl) {
      try {
        await registerStudentViaAppsScript(scriptUrl, res.account);
      } catch (err: unknown) {
        return err instanceof Error
          ? `Could not save account to Google Sheet: ${err.message}`
          : 'Could not save account to Google Sheet.';
      }
    }

    const nextSnapshot = snapshot
      ? {
          ...snapshot,
          accounts: [
            ...snapshot.accounts.filter((a) => a.uid.toUpperCase() !== res.account.uid.toUpperCase()),
            res.account,
          ],
          lastSyncedAt: new Date().toISOString(),
        }
      : null;
    if (nextSnapshot) {
      syncTeacherAuthIndex(nextSnapshot);
      await saveOfflineSnapshot(nextSnapshot);
    }

    const viewerDb = buildStudentViewerDatabase(res.session, nextSnapshot);
    setTeacherSession(null);
    setStudentSession(res.session);
    setDb(viewerDb);
    setActiveMenu('checking_scores');
    setAuthNotice(null);
    pushToast({
      tone: scriptUrl ? 'success' : 'info',
      text: scriptUrl
        ? `${res.message} User ID: ${res.session.studentId}. Saved to Google Sheets.`
        : `${res.message} User ID: ${res.session.studentId}.`,
    });
    return null;
  };

  const handleSignOut = async () => {
    if (user) {
      await logout();
    }
    setTeacherSession(null);
    setStudentSession(null);
    setPendingQrStudentId(null);
    setDb(null);
    setUser(null);
    setAccessToken(null);
    setNeedsAuth(true);
    setPreviewRole('SUPER_ADMIN');
    setPreviewTeacherId(null);
  };

  const handleCreateDatabase = async (title: string, includeStarter: boolean) => {
    if (!accessToken || !user) return;
    setLoadingDb(true);
    setSetupError(null);
    try {
      const initial = includeStarter
        ? buildStarterSchoolBlueprint(user.email || '', user.displayName || '')
        : buildEmptySchoolBlueprint(user.email || '', user.displayName || '');
      const created = await createSchoolDatabaseSpreadsheet(accessToken, title, {
        ...initial,
        attendance: [],
      });
      setDb(created);
      syncTeacherAuthIndex(created);
      await saveOfflineSnapshot(created);
      localStorage.setItem(LAST_SHEET_KEY, created.spreadsheetId);
      if (created.teachers.length > 0) setPreviewTeacherId(created.teachers[0].teacherId);
      pushToast({
        tone: 'success',
        text: `Created Google Sheet database "${created.spreadsheetTitle}".`,
        link: {
          label: 'Open in Google Sheets',
          href: `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
        },
      });
    } catch (err: unknown) {
      if (err instanceof SheetsAuthError) {
        handleAuthExpired();
        return;
      }
      const msg = err instanceof Error ? err.message : 'Failed to create spreadsheet.';
      setSetupError(msg);
      throw err;
    } finally {
      setLoadingDb(false);
    }
  };

  const persistTabs = useCallback(
    async (
      updates: Parameters<typeof saveDatabaseTabs>[2],
      optimisticApply: (prev: SchoolDatabase) => SchoolDatabase,
      successMsg: string
    ) => {
      if (!db) return;
      const scriptUrl = db.config.appsScriptUrl || getStoredAppsScriptUrl();
      if (!accessToken && !scriptUrl) {
        pushToast({
          tone: 'error',
          text: 'Connect Google Account or configure the Google Sheet Web App URL to save records directly to Google Sheets.',
        });
        return;
      }
      isSavingRef.current = true;
      saveSeqRef.current += 1;
      try {
        if (accessToken && db.spreadsheetId) {
          await saveDatabaseTabs(accessToken, db.spreadsheetId, updates);
        } else if (scriptUrl) {
          await saveTabsViaAppsScript(scriptUrl, updates);
        }
        setDb((prev) => {
          if (!prev) return prev;
          const next = { ...optimisticApply(prev), lastSyncedAt: new Date().toISOString() };
          if (updates.Config?.appsScriptUrl !== undefined) {
            setStoredAppsScriptUrl(updates.Config.appsScriptUrl);
          }
          if (updates.Teachers || updates.Accounts || updates.Students) {
            syncTeacherAuthIndex(next);
          }
          void saveOfflineSnapshot(next);
          return next;
        });
        pushToast({ tone: 'success', text: successMsg });
      } catch (err: unknown) {
        if (err instanceof SheetsAuthError) {
          handleAuthExpired();
          return;
        }
        const msg = err instanceof Error ? err.message : 'Failed to save changes to Google Sheets.';
        pushToast({ tone: 'error', text: msg });
        throw err;
      } finally {
        isSavingRef.current = false;
      }
    },
    [accessToken, db, handleAuthExpired, pushToast]
  );

  // Silent 15s auto-sync from Google Sheets (paused when tab is hidden or saving)
  useEffect(() => {
    const spreadsheetId = db?.spreadsheetId || '';
    const scriptUrl = db?.config.appsScriptUrl || getStoredAppsScriptUrl();
    const canSyncGoogle = Boolean(accessToken && spreadsheetId);
    const canSyncAppsScript = Boolean(!accessToken && scriptUrl && (teacherSession || studentSession));
    if (!db || (!canSyncGoogle && !canSyncAppsScript)) return;

    let cancelled = false;
    const runSync = async () => {
      if (
        cancelled ||
        document.hidden ||
        loadingDb ||
        isAutoSyncingRef.current ||
        isSavingRef.current
      ) {
        return;
      }
      isAutoSyncingRef.current = true;
      const startSeq = saveSeqRef.current;
      try {
        if (canSyncGoogle) {
          const latest = await loadSchoolDatabase(accessToken!, spreadsheetId);
          if (cancelled || isSavingRef.current || saveSeqRef.current !== startSeq) return;
          if (latest.config.appsScriptUrl) {
            setStoredAppsScriptUrl(latest.config.appsScriptUrl);
          }
          syncTeacherAuthIndex(latest);
          void saveOfflineSnapshot(latest);
          setDb(latest);
        } else if (canSyncAppsScript && scriptUrl) {
          const live = await loadDatabaseViaAppsScript(scriptUrl);
          if (cancelled || isSavingRef.current || saveSeqRef.current !== startSeq) return;
          syncTeacherAuthIndex(live);
          void saveOfflineSnapshot(live);
          if (teacherSession) {
            setDb(buildTeacherPortalDatabase(teacherSession, live));
          } else {
            setDb(live);
          }
        }
      } catch (err: unknown) {
        if (err instanceof SheetsAuthError) {
          handleAuthExpired();
        }
        // Keep silent on transient background polling errors; manual Sync Sheet reports details
      } finally {
        isAutoSyncingRef.current = false;
      }
    };

    const timerId = window.setInterval(runSync, AUTO_SYNC_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timerId);
    };
  }, [accessToken, db?.spreadsheetId, db?.config.appsScriptUrl, loadingDb, teacherSession, studentSession, handleAuthExpired]);

  const mismatches = useMemo(() => {
    if (!db) return [];
    return detectTeacherAccountMismatches(db.teachers, db.accounts, db.subjects, db.classes);
  }, [db]);

  const authorizedClasses = useMemo(() => {
    if (!db) return [];
    const isViewer = Boolean(studentSession && !(accessToken && user));
    if (isViewer || previewRole !== 'TEACHER') return db.classes;
    return resolveScoreInputScope({
      role: 'TEACHER',
      activeTeacherId: previewTeacherId,
      teachers: db.teachers,
      accounts: db.accounts,
      allClasses: db.classes,
      subjects: db.subjects,
    }).allowedClasses;
  }, [db, studentSession, accessToken, user, previewRole, previewTeacherId]);

  // All classes for read-only reports & verification views (Checking Scores, Ranking, Summary A-F, Transcript)
  // Teachers remain strictly scoped to their assigned classes in Score Input & editing views.
  const reportClasses = useMemo(() => (db ? db.classes : []), [db]);

  const analytics = useMemo(() => {
    if (!db) return null;
    return computeCohortAnalytics({
      authorizedClasses: reportClasses,
      students: db.students,
      subjects: db.subjects,
      curriculum: db.curriculum,
      scores: db.scores,
      academicYear: db.config.activeAcademicYear,
      filters,
    });
  }, [db, reportClasses, filters]);

  const handleExportToGoogleSheet = useCallback(
    async (title: string, sheets: Array<{ name: string; rows: (string | number)[][] }>) => {
      if (!accessToken) {
        pushToast({
          tone: 'info',
          text: 'Sign in with Google to export directly to Sheets. Print, CSV, and Excel exports work anytime.',
        });
        return;
      }
      try {
        const res = await exportReportToNewGoogleSheet(accessToken, title, sheets);
        pushToast({
          tone: 'success',
          text: `Exported report to Google Sheets (${sheets.length} tab${sheets.length > 1 ? 's' : ''}).`,
          link: { label: 'Open Exported Sheet', href: res.spreadsheetUrl },
        });
      } catch (err: unknown) {
        if (err instanceof SheetsAuthError) {
          handleAuthExpired();
          return;
        }
        pushToast({
          tone: 'error',
          text: err instanceof Error ? err.message : 'Export to Google Sheets failed.',
        });
      }
    },
    [accessToken, handleAuthExpired, pushToast]
  );

  const handleConfirmReconcile = async () => {
    if (!db) return;
    setReconciling(true);
    try {
      const res = reconcileAllMismatches({
        mismatches,
        teachers: db.teachers,
        accounts: db.accounts,
        subjects: db.subjects,
        validClasses: db.classes,
        actorRole: previewRole,
      });
      await persistTabs(
        { Teachers: res.teachers, Accounts: res.accounts },
        (prev) => ({ ...prev, teachers: res.teachers, accounts: res.accounts }),
        `Synced ${res.syncedCount} teacher profile(s) & account(s)`
      );
      setReconcileOpen(false);
    } finally {
      setReconciling(false);
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center space-y-2">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-slate-300 border-t-[#7A1D26]" />
          <p className="text-xs text-slate-500">{t.status.checkingSession}</p>
        </div>
      </div>
    );
  }

  const isGoogleSession = Boolean(accessToken && user);
  const isTeacherPhoneSession = Boolean(teacherSession && !isGoogleSession);
  const isStudentPortalSession = Boolean(studentSession && !isGoogleSession);
  const activeEmail =
    user?.email ||
    teacherSession?.email ||
    teacherSession?.username ||
    studentSession?.studentId ||
    '';
  const activeRole: UserRole = isStudentPortalSession
    ? 'STUDENT'
    : isTeacherPhoneSession
      ? teacherSession!.role
      : previewRole;
  const activeTeacherId = isTeacherPhoneSession ? teacherSession!.teacherId : previewTeacherId;

  if (!isGoogleSession && !teacherSession && !studentSession) {
    return (
      <>
        <SignedOutLanding
          onSignIn={handleLogin}
          onTeacherSignIn={handleTeacherSignIn}
          onStudentRegister={handleStudentRegister}
          isSigningIn={isLoggingIn}
          notice={authNotice}
          initialStudentId={pendingQrStudentId ?? undefined}
        />
        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </>
    );
  }

  if (!db) {
    return (
      <>
        {loadingDb ? (
          <div className="min-h-screen flex items-center justify-center bg-slate-50">
            <div className="text-center space-y-2">
              <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-slate-300 border-t-[#7A1D26]" />
              <p className="text-sm text-slate-600">{t.status.loadingSheets}</p>
            </div>
          </div>
        ) : user && accessToken ? (
          <SheetSetupView
            userEmail={user.email || ''}
            userName={user.displayName || ''}
            accessToken={accessToken}
            lastError={setupError}
            onConnectExisting={(id) => connectSpreadsheet(accessToken, id)}
            onCreateNew={handleCreateDatabase}
            onSignOut={handleSignOut}
            onAuthExpired={handleAuthExpired}
          />
        ) : null}
        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </>
    );
  }

  const effectiveMenu: MenuKey =
    isStudentPortalSession && !VIEWER_MENU_KEYS.includes(activeMenu)
      ? 'checking_scores'
      : activeMenu;

  const go = (key: MenuKey) => {
    if (isStudentPortalSession && !VIEWER_MENU_KEYS.includes(key)) {
      setActiveMenu('checking_scores');
      setMobileMenuOpen(false);
      return;
    }
    if (key === 'student_cards' && activeRole !== 'SUPER_ADMIN') {
      setActiveMenu('home');
      setMobileMenuOpen(false);
      return;
    }
    setActiveMenu(key);
    setMobileMenuOpen(false);
  };

  const navBtnClass = (active: boolean) =>
    `flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-[13.5px] transition-colors ${
      active
        ? 'bg-[#7A2D28] text-[#FBE6BE] border border-[#B8895A] font-semibold'
        : 'text-[#F5E6DC] border border-transparent hover:bg-[#6E1A22] font-medium'
    }`;

  const subBtnClass = (active: boolean) =>
    `flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] transition-colors ${
      active
        ? 'bg-[#7A2D28] text-[#FBE6BE] font-semibold'
        : 'text-[#E8CEC2] hover:bg-[#6E1A22] hover:text-white'
    }`;

  const isStudentsActive = ['students_roster', 'student_stats', 'student_cards', 'school_committees'].includes(activeMenu);
  const isExamsActive = [
    'score_input',
    'checking_scores',
    'score_audit',
    'ranking_report',
    'summary_af',
    'score_transcript',
    'exam_attendance',
    'tracking_book',
    'honor_certificates',
    'evaluation_decisions',
  ].includes(activeMenu);
  const isSettingsActive = [
    'settings_locks',
    'settings_curriculum',
    'settings_years',
    'settings_promotion',
    'database_manager',
  ].includes(activeMenu);

  const SidebarContent = (
    <div className="flex h-full flex-col bg-[#59131A] text-[#F8EAE0]">
      {/* Decorative Khmer gold diamond top border strip */}
      <div
        className="h-3 w-full border-b border-[#C89B62]/60 shrink-0"
        style={{
          backgroundImage:
            'repeating-linear-gradient(90deg, #59131A 0 10px, #C89B62 10px 12px, #59131A 12px 22px)',
          opacity: 0.9,
        }}
      />

      {/* School Lockup */}
      <div className="flex items-center gap-3 border-b border-[#7B2830] px-4 py-4 shrink-0">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white p-0.5 shadow-sm ring-1 ring-[#E0B073]/70 overflow-hidden">
          <img
            src={SCHOOL_LOGO_URL}
            alt={schoolName}
            className="h-full w-full rounded-full object-contain"
          />
        </div>
        <div className="min-w-0">
          <p className="truncate text-[14px] font-bold text-white leading-snug">
            {schoolName}
          </p>
          <p className="truncate text-[11px] text-[#E0B073]">
            {t.appSubtitle}
          </p>
        </div>
      </div>

      {/* Navigation Menu Tree */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        {isStudentPortalSession ? (
          <>
            <button
              type="button"
              onClick={() => go('checking_scores')}
              className={navBtnClass(effectiveMenu === 'checking_scores')}
            >
              <span className="flex items-center gap-3 min-w-0">
                <ListChecks className="h-4 w-4 shrink-0 text-[#E0B073]" />
                <span className="truncate">{t.menu.checking_scores}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => go('score_audit')}
              className={navBtnClass(effectiveMenu === 'score_audit')}
            >
              <span className="flex items-center gap-3 min-w-0">
                <ClipboardList className="h-4 w-4 shrink-0 text-[#E0B073]" />
                <span className="truncate">{t.menu.score_audit}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => go('ranking_report')}
              className={navBtnClass(effectiveMenu === 'ranking_report')}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Award className="h-4 w-4 shrink-0 text-[#E0B073]" />
                <span className="truncate">{t.menu.ranking_report}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => go('score_transcript')}
              className={navBtnClass(effectiveMenu === 'score_transcript')}
            >
              <span className="flex items-center gap-3 min-w-0">
                <FileText className="h-4 w-4 shrink-0 text-[#E0B073]" />
                <span className="truncate">{t.menu.score_transcript}</span>
              </span>
            </button>
          </>
        ) : (
        <>
        {/* 1. Home */}
        <button type="button" onClick={() => go('home')} className={navBtnClass(activeMenu === 'home')}>
          <span className="flex items-center gap-3 min-w-0">
            <Home className="h-4 w-4 shrink-0 text-[#E0B073]" />
            <span className="truncate">{t.menu.home}</span>
          </span>
        </button>

        {/* 2. Staff & Teachers (Admin only) */}
        {!isTeacherPhoneSession && (
          <button
            type="button"
            onClick={() => go('teachers_staff')}
            className={navBtnClass(activeMenu === 'teachers_staff')}
          >
            <span className="flex items-center gap-3 min-w-0">
              <UserCheck className="h-4 w-4 shrink-0 text-[#E0B073]" />
              <span className="truncate">{t.menu.teachers_staff}</span>
            </span>
            {mismatches.length > 0 && (
              <span className="rounded bg-amber-300 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#4A0F14] shrink-0">
                {mismatches.length}
              </span>
            )}
          </button>
        )}

        {/* 3. Student Management (Expandable) */}
        <div>
          <button
            type="button"
            onClick={() => setExpandedGroups((g) => ({ ...g, students: !g.students }))}
            className={navBtnClass(isStudentsActive && !expandedGroups.students)}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Users className="h-4 w-4 shrink-0 text-[#E0B073]" />
              <span className="truncate">{t.groups.students}</span>
            </span>
            {expandedGroups.students ? (
              <ChevronDown className="h-4 w-4 shrink-0 text-[#D4A56A]" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0 text-[#D4A56A]" />
            )}
          </button>
          {expandedGroups.students && (
            <div className="ml-5 mt-1 border-l border-[#8D4A48] pl-3 space-y-0.5">
              <button
                type="button"
                onClick={() => go('students_roster')}
                className={subBtnClass(activeMenu === 'students_roster')}
              >
                <Users className="h-3.5 w-3.5 shrink-0 text-[#D4A56A]" />
                <span className="truncate">{t.menu.students_roster}</span>
              </button>
              <button
                type="button"
                onClick={() => go('student_stats')}
                className={subBtnClass(activeMenu === 'student_stats')}
              >
                <BarChart2 className="h-3.5 w-3.5 shrink-0 text-[#D4A56A]" />
                <span className="truncate">{t.menu.student_stats}</span>
              </button>
              {activeRole === 'SUPER_ADMIN' && (
                <button
                  type="button"
                  onClick={() => go('student_cards')}
                  className={subBtnClass(activeMenu === 'student_cards')}
                >
                  <IdCard className="h-3.5 w-3.5 shrink-0 text-[#D4A56A]" />
                  <span className="truncate">{t.menu.student_cards}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => go('school_committees')}
                className={subBtnClass(activeMenu === 'school_committees')}
              >
                <Building2 className="h-3.5 w-3.5 shrink-0 text-[#D4A56A]" />
                <span className="truncate">{t.menu.school_committees}</span>
              </button>
            </div>
          )}
        </div>

        {/* 4. Exams & Scores (Expandable) */}
        <div>
          <button
            type="button"
            onClick={() => setExpandedGroups((g) => ({ ...g, exams: !g.exams }))}
            className={navBtnClass(isExamsActive && !expandedGroups.exams)}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Award className="h-4 w-4 shrink-0 text-[#E0B073]" />
              <span className="truncate">{t.groups.exams}</span>
            </span>
            {expandedGroups.exams ? (
              <ChevronDown className="h-4 w-4 shrink-0 text-[#D4A56A]" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0 text-[#D4A56A]" />
            )}
          </button>
          {expandedGroups.exams && (
            <div className="ml-5 mt-1 border-l border-[#8D4A48] pl-3 space-y-0.5">
              <button type="button" onClick={() => go('score_input')} className={subBtnClass(activeMenu === 'score_input')}>
                <span className="truncate">{t.menu.score_input}</span>
              </button>
              <button type="button" onClick={() => go('checking_scores')} className={subBtnClass(activeMenu === 'checking_scores')}>
                <span className="truncate">{t.menu.checking_scores}</span>
              </button>
              <button type="button" onClick={() => go('score_audit')} className={subBtnClass(activeMenu === 'score_audit')}>
                <span className="truncate">{t.menu.score_audit}</span>
              </button>
              <button type="button" onClick={() => go('ranking_report')} className={subBtnClass(activeMenu === 'ranking_report')}>
                <span className="truncate">{t.menu.ranking_report}</span>
              </button>
              <button type="button" onClick={() => go('summary_af')} className={subBtnClass(activeMenu === 'summary_af')}>
                <span className="truncate">{t.menu.summary_af}</span>
              </button>
              <button type="button" onClick={() => go('score_transcript')} className={subBtnClass(activeMenu === 'score_transcript')}>
                <FileText className="h-3.5 w-3.5 shrink-0 text-[#D4A56A]" />
                <span className="truncate">{t.menu.score_transcript}</span>
              </button>
              <button type="button" onClick={() => go('exam_attendance')} className={subBtnClass(activeMenu === 'exam_attendance')}>
                <ClipboardList className="h-3.5 w-3.5 shrink-0 text-[#D4A56A]" />
                <span className="truncate">{t.menu.exam_attendance}</span>
              </button>
              <button type="button" onClick={() => go('tracking_book')} className={subBtnClass(activeMenu === 'tracking_book')}>
                <BookMarked className="h-3.5 w-3.5 shrink-0 text-[#D4A56A]" />
                <span className="truncate">{t.menu.tracking_book}</span>
              </button>
              <button type="button" onClick={() => go('honor_certificates')} className={subBtnClass(activeMenu === 'honor_certificates')}>
                <Award className="h-3.5 w-3.5 shrink-0 text-[#D4A56A]" />
                <span className="truncate">{t.menu.honor_certificates}</span>
              </button>
              <button type="button" onClick={() => go('evaluation_decisions')} className={subBtnClass(activeMenu === 'evaluation_decisions')}>
                <ListChecks className="h-3.5 w-3.5 shrink-0 text-[#D4A56A]" />
                <span className="truncate">{t.menu.evaluation_decisions}</span>
              </button>
            </div>
          )}
        </div>

        <div className="my-2 border-t border-[#7B2830]" />

        {/* 5. Classes, Curriculum & Accounts (Admin only) */}
        {!isTeacherPhoneSession && (
          <button
            type="button"
            onClick={() => go('classes_curriculum_accounts')}
            className={navBtnClass(activeMenu === 'classes_curriculum_accounts')}
          >
            <span className="flex items-center gap-3 min-w-0">
              <BookOpen className="h-4 w-4 shrink-0 text-[#E0B073]" />
              <span className="truncate">{t.menu.classes_curriculum_accounts}</span>
            </span>
          </button>
        )}

        {/* 6. Daily Attendance */}
        <button
          type="button"
          onClick={() => go('attendance')}
          className={navBtnClass(activeMenu === 'attendance')}
        >
          <span className="flex items-center gap-3 min-w-0">
            <ClipboardCheck className="h-4 w-4 shrink-0 text-[#E0B073]" />
            <span className="truncate">{t.menu.attendance}</span>
          </span>
        </button>

        {/* 7. Academic Timetable */}
        <button
          type="button"
          onClick={() => go('auto_timetable')}
          className={navBtnClass(activeMenu === 'auto_timetable')}
        >
          <span className="flex items-center gap-3 min-w-0">
            <Calendar className="h-4 w-4 shrink-0 text-[#E0B073]" />
            <span className="truncate">{t.menu.auto_timetable}</span>
          </span>
        </button>

        {/* 7b. AI Assistant */}
        <button
          type="button"
          onClick={() => go('ai_assistant')}
          className={navBtnClass(activeMenu === 'ai_assistant')}
        >
          <span className="flex items-center gap-3 min-w-0">
            <Sparkles className="h-4 w-4 shrink-0 text-[#E0B073]" />
            <span className="truncate">{t.menu.ai_assistant}</span>
          </span>
        </button>

        {/* 8. Change Password */}
        <button
          type="button"
          onClick={() => go('change_password')}
          className={navBtnClass(activeMenu === 'change_password')}
        >
          <span className="flex items-center gap-3 min-w-0">
            <KeyRound className="h-4 w-4 shrink-0 text-[#E0B073]" />
            <span className="truncate">{t.menu.change_password}</span>
          </span>
        </button>

        {/* 9. Import/Export CSV (Admin only) */}
        {!isTeacherPhoneSession && (
          <button
            type="button"
            onClick={() => go('import_export')}
            className={navBtnClass(activeMenu === 'import_export')}
          >
            <span className="flex items-center gap-3 min-w-0">
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-[#E0B073]" />
              <span className="truncate">{t.menu.import_export}</span>
            </span>
          </button>
        )}

        {/* 10. Settings (Admin only) */}
        {!isTeacherPhoneSession && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setExpandedGroups((g) => ({ ...g, settings: !g.settings }))}
              className={navBtnClass(isSettingsActive && !expandedGroups.settings)}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Settings className="h-4 w-4 shrink-0 text-[#E0B073]" />
                <span className="truncate">{t.groups.settings}</span>
              </span>
              {expandedGroups.settings ? (
                <ChevronDown className="h-4 w-4 shrink-0 text-[#D4A56A]" />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0 text-[#D4A56A]" />
              )}
            </button>
            {expandedGroups.settings && (
              <div className="ml-5 mt-1 border-l border-[#8D4A48] pl-3 space-y-0.5">
                <button
                  type="button"
                  onClick={() => go('settings_locks')}
                  className={subBtnClass(activeMenu === 'settings_locks')}
                >
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[#D4A56A]" />
                  <span className="truncate">{t.menu.settings_locks}</span>
                </button>
                <button
                  type="button"
                  onClick={() => go('settings_curriculum')}
                  className={subBtnClass(activeMenu === 'settings_curriculum')}
                >
                  <BookOpenCheck className="h-3.5 w-3.5 shrink-0 text-[#D4A56A]" />
                  <span className="truncate">{t.menu.settings_curriculum}</span>
                </button>
                <button
                  type="button"
                  onClick={() => go('settings_years')}
                  className={subBtnClass(activeMenu === 'settings_years')}
                >
                  <CalendarClock className="h-3.5 w-3.5 shrink-0 text-[#D4A56A]" />
                  <span className="truncate">{t.menu.settings_years}</span>
                </button>
                <button
                  type="button"
                  onClick={() => go('settings_promotion')}
                  className={subBtnClass(activeMenu === 'settings_promotion')}
                >
                  <ArrowUpCircle className="h-3.5 w-3.5 shrink-0 text-[#D4A56A]" />
                  <span className="truncate">{t.menu.settings_promotion}</span>
                </button>
                <button
                  type="button"
                  onClick={() => go('database_manager')}
                  className={subBtnClass(activeMenu === 'database_manager')}
                >
                  <Database className="h-3.5 w-3.5 shrink-0 text-[#D4A56A]" />
                  <span className="truncate">{t.menu.database_manager}</span>
                </button>
              </div>
            )}
          </div>
        )}
        </>
        )}
      </nav>

      {/* Bottom Connected Google Sheet Footer */}
      <div className="border-t border-[#7B2830] px-4 py-3 text-xs space-y-2.5 shrink-0 bg-[#4E1016]">
        <button
          type="button"
          onClick={() => setInstallGuideOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#B8895A]/70 bg-[#6A2023] px-3 py-2 text-[12px] font-semibold text-[#FBE6BE] hover:bg-[#7A2D28] transition-colors"
        >
          <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#E0B073]" />
          <span className="truncate">{t.actions.installMobile}</span>
        </button>
        {isGoogleSession && db.spreadsheetId ? (
          <a
            href={`https://docs.google.com/spreadsheets/d/${db.spreadsheetId}/edit`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 font-medium text-[#FBE6BE] hover:underline truncate"
          >
            <span className="truncate">{db.spreadsheetTitle}</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </a>
        ) : (
          <p className="flex items-center gap-1.5 font-medium text-[#FBE6BE] truncate">
            <span className="truncate">{db.spreadsheetTitle || 'SATKHS_School_Database'}</span>
          </p>
        )}
        <div className="flex items-center justify-between gap-2 text-[#D9B8AA]">
          <span className="truncate text-[11px]">
            {isStudentPortalSession
              ? `${studentSession!.khmerName || studentSession!.studentId} (${studentSession!.studentId})`
              : isTeacherPhoneSession
                ? `${teacherSession!.displayName} (${teacherSession!.username})`
                : activeEmail}
          </span>
          <button
            type="button"
            onClick={handleSignOut}
            className="text-[#F5E6DC] hover:text-amber-300 shrink-0"
            title={t.actions.signOut}
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-72 shrink-0 no-print sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-4 z-20 rounded p-1 text-white/80 hover:text-white"
              aria-label={t.actions.closeNav}
            >
              <X className="h-4 w-4" />
            </button>
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#FBF8F3]">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#E8DAC6] bg-white px-4 sm:px-6 py-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg border border-[#E8DAC6] p-1.5 text-[#5A3832] hover:bg-[#FAF5EC] shrink-0"
              aria-label={t.actions.openNav}
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-[#7A6258] truncate">
              <span className="hidden sm:inline font-mono whitespace-nowrap">
                {db.config.activeAcademicYear}
              </span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-[#721821] truncate whitespace-nowrap">
                {t.menu[effectiveMenu]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher variant="light" />
            {isStudentPortalSession ? (
              <>
                <span className="hidden md:inline text-xs font-medium text-[#721821]">
                  {studentSession!.khmerName || studentSession!.studentId} ·{' '}
                  <span className="font-mono">{studentSession!.studentId}</span>
                </span>
                <button
                  type="button"
                  disabled={loadingDb}
                  onClick={async () => {
                    setLoadingDb(true);
                    try {
                      const { snapshot } = await loadLiveOrCachedDatabase();
                      if (snapshot) {
                        setDb(buildStudentViewerDatabase(studentSession!, snapshot));
                        pushToast({ tone: 'success', text: 'Synced latest data from live Google Sheet.' });
                      }
                    } finally {
                      setLoadingDb(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A56A] bg-[#FAF3E8] px-3 py-1.5 text-xs font-semibold text-[#59131A] hover:bg-[#F3E5CF] whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingDb ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">{loadingDb ? t.actions.syncing : t.actions.syncSheet}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  title={t.actions.signOut}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{t.actions.signOut}</span>
                </button>
              </>
            ) : isTeacherPhoneSession ? (
              <>
                <span className="hidden md:inline text-xs font-medium text-[#721821]">
                  {teacherSession!.displayName} · {getRoleLabel(teacherSession!.role, lang)}
                </span>
                <button
                  type="button"
                  disabled={loadingDb}
                  onClick={async () => {
                    setLoadingDb(true);
                    try {
                      const { snapshot } = await loadLiveOrCachedDatabase();
                      if (snapshot) {
                        setDb(buildTeacherPortalDatabase(teacherSession!, snapshot));
                        pushToast({ tone: 'success', text: 'Synced latest data from live Google Sheet.' });
                      }
                    } finally {
                      setLoadingDb(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A56A] bg-[#FAF3E8] px-3 py-1.5 text-xs font-semibold text-[#59131A] hover:bg-[#F3E5CF] whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingDb ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">{loadingDb ? t.actions.syncing : t.actions.syncSheet}</span>
                </button>
              </>
            ) : (
              <>
                <div className="hidden md:flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500">{t.actions.roleView}</span>
                  <select
                    value={previewRole}
                    onChange={(e) => {
                      const nextRole = e.target.value as UserRole;
                      setPreviewRole(nextRole);
                      if (nextRole !== 'SUPER_ADMIN' && activeMenu === 'student_cards') {
                        setActiveMenu('home');
                      }
                    }}
                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800"
                  >
                    {(['SUPER_ADMIN', 'CO_ADMIN', 'PRINCIPAL', 'TEACHER'] as UserRole[]).map((r) => (
                      <option key={r} value={r}>
                        {getRoleLabel(r, lang)}
                      </option>
                    ))}
                  </select>
                  {previewRole === 'TEACHER' && db.teachers.length > 0 && (
                    <select
                      value={previewTeacherId ?? ''}
                      onChange={(e) => setPreviewTeacherId(e.target.value)}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-mono text-slate-800 max-w-[140px]"
                    >
                      {db.teachers.map((tItem) => (
                        <option key={tItem.teacherId} value={tItem.teacherId}>
                          {tItem.teacherId} · {tItem.khmerName}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <button
                  type="button"
                  disabled={loadingDb || !accessToken}
                  onClick={() => accessToken && connectSpreadsheet(accessToken, db.spreadsheetId)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingDb ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">{t.actions.reloadSheets}</span>
                </button>
              </>
            )}
          </div>
        </header>

        <main className="flex-1 mx-auto w-full max-w-[1440px] px-4 sm:px-6 py-6">
          {isTeacherPhoneSession && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 no-print">
              <div className="space-y-0.5">
                <p className="font-semibold">
                  {t.teacherBanner.title} {teacherSession!.username}
                  {teacherSession!.mustChangePassword ? ` ${t.teacherBanner.defaultPwdNote}` : ''}
                </p>
                <p className="text-amber-800">
                  {db.config.appsScriptUrl || getStoredAppsScriptUrl()
                    ? t.teacherBanner.liveActive
                        .replace('{students}', String(db.students.length))
                        .replace('{scores}', db.scores.length.toLocaleString())
                    : db.students.length === 0 && db.scores.length === 0
                      ? t.teacherBanner.noUrl
                      : t.teacherBanner.cachedSnapshot
                          .replace('{students}', String(db.students.length))
                          .replace('{scores}', db.scores.length.toLocaleString())}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {(db.config.appsScriptUrl || getStoredAppsScriptUrl()) && (
                  <button
                    type="button"
                    disabled={loadingDb}
                    onClick={async () => {
                      setLoadingDb(true);
                      try {
                        const { snapshot } = await loadLiveOrCachedDatabase();
                        if (snapshot) {
                          setDb(buildTeacherPortalDatabase(teacherSession!, snapshot));
                          pushToast({ tone: 'success', text: 'Synced latest data from live Google Sheet.' });
                        }
                      } finally {
                        setLoadingDb(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    <RefreshCw className={`h-3 w-3 ${loadingDb ? 'animate-spin' : ''}`} />
                    {t.actions.syncSheet}
                  </button>
                )}
                {teacherSession!.mustChangePassword && (
                  <button
                    type="button"
                    onClick={() => go('change_password')}
                    className="rounded-lg bg-[#721821] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118] whitespace-nowrap"
                  >
                    {t.actions.changePassword}
                  </button>
                )}
              </div>
            </div>
          )}
          {!isStudentPortalSession && (
          <>
          {activeMenu === 'home' && (
            <DashboardHomeView
              db={db}
              mismatches={isTeacherPhoneSession ? [] : mismatches}
              activeRole={activeRole}
              activeTeacherId={activeTeacherId}
              isTeacherPhoneSession={isTeacherPhoneSession}
              onNavigate={(k) => go(k as MenuKey)}
              onOpenReconcile={() => setReconcileOpen(true)}
            />
          )}

          {activeMenu === 'teachers_staff' && (
            <TeachersStaffView
              db={db}
              actorRole={previewRole}
              mismatches={mismatches}
              onOpenReconcile={() => setReconcileOpen(true)}
              onSaveTeachersAndAccounts={async (nextTeachers, nextAccounts, msg) => {
                await persistTabs(
                  { Teachers: nextTeachers, Accounts: nextAccounts },
                  (prev) => ({ ...prev, teachers: nextTeachers, accounts: nextAccounts }),
                  msg
                );
              }}
              onSaveHomeroomSync={async (nextTeachers, nextClasses, msg) => {
                await persistTabs(
                  { Teachers: nextTeachers, Classes: nextClasses },
                  (prev) => ({ ...prev, teachers: nextTeachers, classes: nextClasses }),
                  msg
                );
              }}
            />
          )}

          {activeMenu === 'students_roster' && (
            <StudentsClassesView
              db={
                isTeacherPhoneSession && authorizedClasses.length > 0
                  ? {
                      ...db,
                      classes: authorizedClasses,
                      students: db.students.filter((s) =>
                        authorizedClasses.some((c) => c.classCode === s.classCode)
                      ),
                    }
                  : db
              }
              onSaveStudents={async (nextStudents, msg) => {
                await persistTabs(
                  { Students: nextStudents },
                  (prev) => ({ ...prev, students: nextStudents }),
                  msg
                );
              }}
              onSaveClasses={async (nextClasses, msg) => {
                await persistTabs(
                  { Classes: nextClasses },
                  (prev) => ({ ...prev, classes: nextClasses }),
                  msg
                );
              }}
              onImportStudentsBundle={async (nextStudents, nextClasses, nextTeachers, msg) => {
                await persistTabs(
                  { Students: nextStudents, Classes: nextClasses, Teachers: nextTeachers },
                  (prev) => ({
                    ...prev,
                    students: nextStudents,
                    classes: nextClasses,
                    teachers: nextTeachers,
                  }),
                  msg
                );
              }}
            />
          )}

          {activeMenu === 'student_stats' && (
            <StudentStatsView
              db={
                isTeacherPhoneSession && authorizedClasses.length > 0
                  ? {
                      ...db,
                      classes: authorizedClasses,
                      students: db.students.filter((s) =>
                        authorizedClasses.some((c) => c.classCode === s.classCode)
                      ),
                    }
                  : db
              }
            />
          )}

          {activeMenu === 'school_committees' && (
            <CommitteesView
              db={
                isTeacherPhoneSession && authorizedClasses.length > 0
                  ? {
                      ...db,
                      classes: authorizedClasses,
                      students: db.students.filter((s) =>
                        authorizedClasses.some((c) => c.classCode === s.classCode)
                      ),
                    }
                  : db
              }
              onExportGoogleSheet={handleExportToGoogleSheet}
            />
          )}

          {activeMenu === 'student_cards' && activeRole === 'SUPER_ADMIN' && (
            <StudentIDCardsView
              db={
                isTeacherPhoneSession && authorizedClasses.length > 0
                  ? {
                      ...db,
                      classes: authorizedClasses,
                      students: db.students.filter((s) =>
                        authorizedClasses.some((c) => c.classCode === s.classCode)
                      ),
                    }
                  : db
              }
              onMarkAttendance={async (student, status, date) => {
                const keep = db.attendance.filter(
                  (a) =>
                    !(
                      a.date === date &&
                      a.studentId.toUpperCase() === student.studentId.toUpperCase()
                    )
                );
                const nextAttendance: AttendanceRecord[] = [
                  ...keep,
                  {
                    date,
                    classCode: student.classCode,
                    studentId: student.studentId,
                    status,
                    note: 'QR Verified',
                    updatedBy: activeEmail || 'staff',
                  },
                ];
                await persistTabs(
                  { Attendance: nextAttendance },
                  (prev) => ({ ...prev, attendance: nextAttendance }),
                  `QR Verified ${student.khmerName} (${student.studentId}) as ${status} on ${date}`
                );
              }}
            />
          )}

          {activeMenu === 'score_input' && (
            <ScoreInputView
              db={db}
              activeRole={previewRole}
              activeTeacherId={previewTeacherId}
              userEmail={activeEmail}
              onSaveScores={async (nextScores, msg) => {
                await persistTabs(
                  { Scores: nextScores },
                  (prev) => ({ ...prev, scores: nextScores }),
                  msg
                );
              }}
            />
          )}
          </>
          )}

          {effectiveMenu === 'checking_scores' && analytics && (
            <CheckingScoresView
              db={db}
              authorizedClasses={reportClasses}
              filters={filters}
              onFiltersChange={setFilters}
              analytics={analytics}
              onExportToGoogleSheet={handleExportToGoogleSheet}
            />
          )}

          {effectiveMenu === 'score_audit' && (
            <ScoreAuditView db={db} onExportToGoogleSheet={handleExportToGoogleSheet} />
          )}

          {effectiveMenu === 'ranking_report' && analytics && (
            <RankingReportView
              authorizedClasses={reportClasses}
              filters={filters}
              onFiltersChange={setFilters}
              analytics={analytics}
              onExportToGoogleSheet={handleExportToGoogleSheet}
            />
          )}

          {!isStudentPortalSession && activeMenu === 'summary_af' && analytics && (
            <SummaryAFView
              authorizedClasses={reportClasses}
              filters={filters}
              onFiltersChange={setFilters}
              analytics={analytics}
              onExportToGoogleSheet={handleExportToGoogleSheet}
            />
          )}

          {effectiveMenu === 'score_transcript' && (
            <ScoreTranscriptView
              db={db}
              authorizedClasses={reportClasses}
              onExportToGoogleSheet={handleExportToGoogleSheet}
            />
          )}

          {!isStudentPortalSession && (
          <>
          {activeMenu === 'exam_attendance' && (
            <ExamAttendanceView db={db} authorizedClasses={authorizedClasses} />
          )}

          {activeMenu === 'tracking_book' && (
            <TrackingBookView db={db} authorizedClasses={authorizedClasses} />
          )}

          {activeMenu === 'honor_certificates' && (
            <HonorCertificatesView db={db} authorizedClasses={authorizedClasses} />
          )}

          {activeMenu === 'evaluation_decisions' && (
            <EvaluationDecisionsView db={db} authorizedClasses={authorizedClasses} />
          )}

          {activeMenu === 'classes_curriculum_accounts' && (
            <ClassesCurriculumAccountsView
              db={db}
              actorRole={previewRole}
              mismatches={mismatches}
              onOpenReconcile={() => setReconcileOpen(true)}
              onSaveStudents={async (nextStudents, msg) => {
                await persistTabs(
                  { Students: nextStudents },
                  (prev) => ({ ...prev, students: nextStudents }),
                  msg
                );
              }}
              onSaveClasses={async (nextClasses, msg) => {
                await persistTabs(
                  { Classes: nextClasses },
                  (prev) => ({ ...prev, classes: nextClasses }),
                  msg
                );
              }}
              onSaveTeachersAndAccounts={async (nextTeachers, nextAccounts, msg) => {
                await persistTabs(
                  { Teachers: nextTeachers, Accounts: nextAccounts },
                  (prev) => ({ ...prev, teachers: nextTeachers, accounts: nextAccounts }),
                  msg
                );
              }}
              onSaveCurriculum={async (nextCurriculum, msg) => {
                await persistTabs(
                  { CurriculumProfiles: nextCurriculum },
                  (prev) => ({ ...prev, curriculum: nextCurriculum }),
                  msg
                );
              }}
            />
          )}

          {activeMenu === 'attendance' && (
            <AttendanceView
              db={db}
              userEmail={activeEmail}
              onSaveAttendance={async (nextAttendance: AttendanceRecord[], msg) => {
                await persistTabs(
                  { Attendance: nextAttendance },
                  (prev) => ({ ...prev, attendance: nextAttendance }),
                  msg
                );
              }}
            />
          )}

          {activeMenu === 'auto_timetable' && (
            <AutoTimetableView
              db={db}
              onSaveTimetable={async (nextSlots: TimetableSlot[], msg) => {
                await persistTabs(
                  { Timetable: nextSlots },
                  (prev) => ({ ...prev, timetable: nextSlots }),
                  msg
                );
              }}
              onSaveConfigAndCurriculum={async (nextConfig: SchoolConfig, nextCurriculum: CurriculumProfile[], msg) => {
                await persistTabs(
                  { Config: nextConfig, CurriculumProfiles: nextCurriculum },
                  (prev) => ({ ...prev, config: nextConfig, curriculum: nextCurriculum }),
                  msg
                );
              }}
            />
          )}

          {activeMenu === 'ai_assistant' && <GeminiChatPanel db={db} />}

          {activeMenu === 'change_password' && (
            <SecurityPasswordView
              userEmail={activeEmail}
              teacherUsername={
                teacherSession?.username ||
                (activeTeacherId
                  ? db.accounts.find((a) => a.teacherId === activeTeacherId)?.username
                  : undefined)
              }
              teacherName={
                teacherSession?.displayName ||
                (activeTeacherId
                  ? db.teachers.find((t) => t.teacherId === activeTeacherId)?.khmerName
                  : undefined)
              }
              mustChangePassword={
                teacherSession?.mustChangePassword ??
                (activeTeacherId
                  ? db.accounts.find((a) => a.teacherId === activeTeacherId)?.mustChangePassword
                  : false)
              }
              isGoogleSession={isGoogleSession}
              onChangeTeacherPassword={
                teacherSession || activeTeacherId
                  ? async (newPassword: string) => {
                      const targetId = teacherSession?.teacherId || activeTeacherId || '';
                      if (!targetId) return;
                      const newHash = hashPassword(newPassword);
                      const targetAccount = db.accounts.find((a) => a.teacherId === targetId);
                      const nextAccounts = db.accounts.map((a) =>
                        a.teacherId === targetId
                          ? { ...a, passwordHash: newHash, mustChangePassword: false }
                          : a
                      );
                      const scriptUrl = db.config.appsScriptUrl || getStoredAppsScriptUrl();

                      if (accessToken && db.spreadsheetId) {
                        await persistTabs(
                          { Accounts: nextAccounts },
                          (prev) => ({ ...prev, accounts: nextAccounts }),
                          'Updated teacher password in Google Sheets & login index'
                        );
                      } else if (scriptUrl && targetAccount) {
                        await updatePasswordViaAppsScript(scriptUrl, targetAccount.uid, newHash);
                        setDb((prev) => {
                          if (!prev) return prev;
                          const next = {
                            ...prev,
                            accounts: nextAccounts,
                            lastSyncedAt: new Date().toISOString(),
                          };
                          syncTeacherAuthIndex(next);
                          void saveOfflineSnapshot(next);
                          return next;
                        });
                        pushToast({
                          tone: 'success',
                          text: 'Teacher password saved directly to Google Sheets Accounts tab.',
                        });
                      } else {
                        pushToast({
                          tone: 'error',
                          text: 'Connect Google Account or Apps Script Web App URL to save password to Google Sheets.',
                        });
                        return;
                      }

                      updateCachedTeacherPassword(targetId, newHash);
                      if (teacherSession) {
                        setTeacherSession((prev) =>
                          prev ? { ...prev, mustChangePassword: false } : prev
                        );
                      }
                    }
                  : undefined
              }
              onSignOut={handleSignOut}
            />
          )}

          {activeMenu === 'import_export' && accessToken && (
            <ImportExportHubView
              db={db}
              accessToken={accessToken}
              onImportBundle={async (payload, msg) => {
                const nextTeachers = payload.teachers ?? db.teachers;
                const nextStudents = payload.students ?? db.students;
                let nextAccounts = payload.accounts ?? db.accounts;
                let syncNote = '';
                if (payload.teachers) {
                  const synced = ensureAllTeachersHaveLogins(nextTeachers, nextAccounts, db.subjects);
                  nextAccounts = synced.accounts;
                  if (synced.createdCount > 0 || synced.updatedCount > 0) {
                    syncNote += ` (${synced.createdCount} teacher login(s))`;
                  }
                }
                if (payload.students) {
                  const stSynced = ensureAllStudentsHaveLogins(nextStudents, nextAccounts);
                  nextAccounts = stSynced.accounts;
                  if (stSynced.createdCount > 0 || stSynced.updatedCount > 0) {
                    syncNote += ` (${stSynced.createdCount} student login(s))`;
                  }
                }
                await persistTabs(
                  {
                    ...(payload.classes ? { Classes: payload.classes } : {}),
                    ...(payload.students ? { Students: payload.students } : {}),
                    ...(payload.subjects ? { Subjects: payload.subjects } : {}),
                    ...(payload.curriculum ? { CurriculumProfiles: payload.curriculum } : {}),
                    ...(payload.teachers ? { Teachers: payload.teachers } : {}),
                    ...(payload.accounts || payload.teachers || payload.students
                      ? { Accounts: nextAccounts }
                      : {}),
                    ...(payload.scores ? { Scores: payload.scores } : {}),
                    ...(payload.timetable ? { Timetable: payload.timetable } : {}),
                    ...(payload.attendance ? { Attendance: payload.attendance } : {}),
                    ...(payload.config ? { Config: payload.config } : {}),
                  },
                  (prev) => ({
                    ...prev,
                    classes: payload.classes ?? prev.classes,
                    students: nextStudents,
                    subjects: payload.subjects ?? prev.subjects,
                    curriculum: payload.curriculum ?? prev.curriculum,
                    teachers: nextTeachers,
                    accounts: nextAccounts,
                    scores: payload.scores ?? prev.scores,
                    timetable: payload.timetable ?? prev.timetable,
                    attendance: payload.attendance ?? prev.attendance,
                    config: payload.config ?? prev.config,
                  }),
                  msg + syncNote
                );
              }}
              onOpenDatabaseManager={() => go('database_manager')}
              onToast={(tone, text) => pushToast({ tone, text })}
            />
          )}

          {activeMenu === 'settings_locks' && (
            <LockTermsView
              db={db}
              onSaveConfig={async (nextConfig, msg) => {
                await persistTabs(
                  { Config: nextConfig },
                  (prev) => ({ ...prev, config: nextConfig }),
                  msg
                );
              }}
            />
          )}

          {activeMenu === 'settings_curriculum' && (
            <CurriculumSettingsView
              db={db}
              onSaveClasses={async (nextClasses, msg) => {
                await persistTabs(
                  { Classes: nextClasses },
                  (prev) => ({ ...prev, classes: nextClasses }),
                  msg
                );
              }}
              onSaveCurriculumAndSubjects={async (nextSubjects, nextCurriculum, msg) => {
                await persistTabs(
                  { Subjects: nextSubjects, CurriculumProfiles: nextCurriculum },
                  (prev) => ({ ...prev, subjects: nextSubjects, curriculum: nextCurriculum }),
                  msg
                );
              }}
            />
          )}

          {activeMenu === 'settings_years' && (
            <AcademicYearsView
              db={db}
              onSaveConfig={async (nextConfig, msg) => {
                await persistTabs(
                  { Config: nextConfig },
                  (prev) => ({ ...prev, config: nextConfig }),
                  msg
                );
              }}
            />
          )}

          {activeMenu === 'settings_promotion' && (
            <AnnualPromotionView
              db={db}
              onSaveStudents={async (nextStudents, msg) => {
                await persistTabs(
                  { Students: nextStudents },
                  (prev) => ({ ...prev, students: nextStudents }),
                  msg
                );
              }}
            />
          )}

          {activeMenu === 'database_manager' && accessToken && (
            <DatabaseManagerView
              db={db}
              loadingDb={loadingDb}
              onReload={() => connectSpreadsheet(accessToken, db.spreadsheetId)}
              onSwitchSpreadsheet={(id) => connectSpreadsheet(accessToken, id)}
              onCreateNewSpreadsheet={handleCreateDatabase}
              onSaveAppsScriptUrl={async (url) => {
                const nextConfig: SchoolConfig = { ...db.config, appsScriptUrl: url };
                await persistTabs(
                  { Config: nextConfig },
                  (prev) => ({ ...prev, config: nextConfig }),
                  'Saved Apps Script Web App URL to Google Sheets Config tab'
                );
              }}
              onSyncAllUsersToAccounts={async () => {
                const tRes = ensureAllTeachersHaveLogins(db.teachers, db.accounts, db.subjects);
                const sRes = ensureAllStudentsHaveLogins(db.students, tRes.accounts);
                await persistTabs(
                  { Accounts: sRes.accounts },
                  (prev) => ({ ...prev, accounts: sRes.accounts }),
                  `Synced all users to Google Sheets Accounts (${tRes.createdCount} new teacher, ${sRes.createdCount} new student)`
                );
              }}
              onCleanInvalidClasses={async () => {
                const cleaned = db.classes.filter((c) => isValidClassCode(c.classCode));
                const removed = db.classes.length - cleaned.length;
                await persistTabs(
                  { Classes: cleaned },
                  (prev) => ({ ...prev, classes: cleaned }),
                  `Removed ${removed} invalid class row(s) from Google Sheets`
                );
              }}
              onImportJsonBackup={async (payload, msg) => {
                const nextTeachers = payload.teachers ?? db.teachers;
                const nextStudents = payload.students ?? db.students;
                let nextAccounts = payload.accounts ?? db.accounts;
                if (payload.teachers) {
                  nextAccounts = ensureAllTeachersHaveLogins(
                    nextTeachers,
                    nextAccounts,
                    db.subjects
                  ).accounts;
                }
                if (payload.students) {
                  nextAccounts = ensureAllStudentsHaveLogins(nextStudents, nextAccounts).accounts;
                }
                await persistTabs(
                  {
                    ...(payload.classes ? { Classes: payload.classes } : {}),
                    ...(payload.students ? { Students: payload.students } : {}),
                    ...(payload.subjects ? { Subjects: payload.subjects } : {}),
                    ...(payload.curriculum ? { CurriculumProfiles: payload.curriculum } : {}),
                    ...(payload.teachers ? { Teachers: payload.teachers } : {}),
                    ...(payload.accounts || payload.teachers || payload.students
                      ? { Accounts: nextAccounts }
                      : {}),
                    ...(payload.scores ? { Scores: payload.scores } : {}),
                    ...(payload.timetable ? { Timetable: payload.timetable } : {}),
                    ...(payload.attendance ? { Attendance: payload.attendance } : {}),
                    ...(payload.config ? { Config: payload.config } : {}),
                  },
                  (prev) => ({
                    ...prev,
                    classes: payload.classes ?? prev.classes,
                    students: nextStudents,
                    subjects: payload.subjects ?? prev.subjects,
                    curriculum: payload.curriculum ?? prev.curriculum,
                    teachers: nextTeachers,
                    accounts: nextAccounts,
                    scores: payload.scores ?? prev.scores,
                    timetable: payload.timetable ?? prev.timetable,
                    attendance: payload.attendance ?? prev.attendance,
                    config: payload.config ?? prev.config,
                  }),
                  msg
                );
              }}
              onToast={(tone, text) => pushToast({ tone, text })}
              onLoadStarterData={async () => {
                const bp = buildStarterSchoolBlueprint(activeEmail, user?.displayName || '');
                const curr = buildDefaultCurriculumProfiles();
                await persistTabs(
                  {
                    Classes: bp.classes,
                    Students: bp.students,
                    Subjects: DEFAULT_SUBJECTS,
                    CurriculumProfiles: curr,
                    Teachers: bp.teachers,
                    Accounts: bp.accounts,
                    Scores: bp.scores,
                    Timetable: bp.timetable,
                    Attendance: [],
                    Config: { ...bp.config, appsScriptUrl: db.config.appsScriptUrl || '' },
                  },
                  (prev) => ({
                    ...prev,
                    classes: bp.classes,
                    students: bp.students,
                    subjects: DEFAULT_SUBJECTS,
                    curriculum: curr,
                    teachers: bp.teachers,
                    accounts: bp.accounts,
                    scores: bp.scores,
                    timetable: bp.timetable,
                    attendance: [],
                    config: { ...bp.config, appsScriptUrl: prev.config.appsScriptUrl || '' },
                  }),
                  'Initialized Google Sheet with official 39-section blueprint & starter scores'
                );
              }}
            />
          )}
          </>
          )}
        </main>
      </div>

      <ConfirmModal
        open={reconcileOpen}
        tone="amber"
        title={t.reconcileModal.title.replace('{count}', String(mismatches.length))}
        description={t.reconcileModal.description}
        confirmLabel={t.reconcileModal.confirm.replace('{count}', String(mismatches.length))}
        busy={reconciling}
        onConfirm={handleConfirmReconcile}
        onCancel={() => setReconcileOpen(false)}
      >
        <div className="max-h-56 overflow-y-auto space-y-2 pt-1">
          {mismatches.map((m) => (
            <div
              key={m.key}
              className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs space-y-1"
            >
              <p className="font-semibold text-slate-900">
                {m.teacher?.khmerName ?? m.key} ({m.key}) · {t.reconcileModal.primary}: {m.sourceOfTruth}
              </p>
              <p className="text-slate-600">{m.reasons.join(' · ')}</p>
              <p className="font-mono text-[11px] text-emerald-800">
                {t.reconcileModal.targetClasses}: {m.targetClasses.join(', ') || t.reconcileModal.none}
              </p>
            </div>
          ))}
        </div>
      </ConfirmModal>

      {/* Staff QR Attendance Verification Modal when opening a student QR link while signed in */}
      {pendingQrStudentId && (() => {
        const scanned = db.students.find(
          (s) => s.studentId.toUpperCase() === pendingQrStudentId.toUpperCase()
        );
        const today = new Date().toISOString().slice(0, 10);
        const existingRec = scanned
          ? db.attendance.find(
              (a) =>
                a.date === today &&
                a.studentId.toUpperCase() === scanned.studentId.toUpperCase()
            )
          : undefined;
        const scannedClass = scanned
          ? db.classes.find((c) => c.classCode === scanned.classCode)
          : null;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-md rounded-xl border border-[#E8DAC6] bg-white shadow-xl overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#E8DAC6] bg-[#FAF5EC] px-5 py-3.5">
                <div>
                  <h2 className="text-sm font-bold text-[#2B1512]">
                    {t.qrModal.title}
                  </h2>
                  <p className="text-xs font-mono text-[#721821]">{pendingQrStudentId}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingQrStudentId(null)}
                  className="rounded-md p-1 text-[#7A6258] hover:text-[#2B1512]"
                  aria-label={t.actions.close}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="p-5 space-y-4">
                {!scanned ? (
                  <p className="text-sm text-[#5A423A]">
                    {t.qrModal.notFoundPrefix} <strong className="font-mono">{pendingQrStudentId}</strong> {t.qrModal.notFoundSuffix}
                  </p>
                ) : (
                  <>
                    <StudentIdCard
                      student={scanned}
                      schoolClass={scannedClass}
                      academicYear={db.config.activeAcademicYear}
                      qrSize={64}
                    />
                    <div className="rounded-lg border border-[#E8DAC6] bg-[#FDF9F3] p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#4A2520]">
                          {t.qrModal.attendanceToday} ({today})
                        </span>
                        <span className="font-mono font-bold text-[#721821]">
                          {existingRec?.status ?? t.status.notRecorded}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(['PRESENT', 'LATE', 'EXCUSED', 'ABSENT'] as AttendanceStatus[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={qrModalBusy}
                            onClick={async () => {
                              setQrModalBusy(true);
                              try {
                                const keep = db.attendance.filter(
                                  (a) =>
                                    !(
                                      a.date === today &&
                                      a.studentId.toUpperCase() === scanned.studentId.toUpperCase()
                                    )
                                );
                                const nextAttendance: AttendanceRecord[] = [
                                  ...keep,
                                  {
                                    date: today,
                                    classCode: scanned.classCode,
                                    studentId: scanned.studentId,
                                    status: st,
                                    note: 'QR Verified',
                                    updatedBy: activeEmail || 'staff',
                                  },
                                ];
                                await persistTabs(
                                  { Attendance: nextAttendance },
                                  (prev) => ({ ...prev, attendance: nextAttendance }),
                                  `QR Verified ${scanned.khmerName} (${scanned.studentId}) as ${st} on ${today}`
                                );
                                setPendingQrStudentId(null);
                              } finally {
                                setQrModalBusy(false);
                              }
                            }}
                            className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                              st === 'PRESENT'
                                ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
                                : st === 'LATE'
                                  ? 'border-sky-600 bg-sky-600 text-white hover:bg-sky-700'
                                  : st === 'EXCUSED'
                                    ? 'border-amber-500 bg-amber-500 text-white hover:bg-amber-600'
                                    : 'border-rose-600 bg-rose-600 text-white hover:bg-rose-700'
                            }`}
                          >
                            {st === 'PRESENT'
                              ? t.status.present
                              : st === 'LATE'
                                ? t.status.late
                                : st === 'EXCUSED'
                                  ? t.status.excused
                                  : t.status.absent}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {installGuideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E7DAC6] bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E7DAC6] bg-[#FAF5EC] px-5 py-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#2B1512]">
                <Smartphone className="h-4 w-4 text-[#721821]" />
                {t.installModal.title}
              </h3>
              <button
                type="button"
                onClick={() => setInstallGuideOpen(false)}
                className="text-[#7A6258] hover:text-[#2B1512]"
                aria-label={t.actions.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5 text-xs sm:text-sm text-[#4A322A]">
              <div>
                <p className="font-bold text-[#721821]">{t.installModal.iosTitle}</p>
                <ol className="mt-1 list-decimal list-inside space-y-1 text-[#6A5248]">
                  {t.installModal.iosSteps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>
              <div>
                <p className="font-bold text-[#721821]">{t.installModal.androidTitle}</p>
                <ol className="mt-1 list-decimal list-inside space-y-1 text-[#6A5248]">
                  {t.installModal.androidSteps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>
              <button
                type="button"
                onClick={() => setInstallGuideOpen(false)}
                className="w-full rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118]"
              >
                {t.actions.gotIt}
              </button>
            </div>
          </div>
        </div>
      )}

      {!isStudentPortalSession && activeMenu !== 'ai_assistant' && (
        <div className="fixed bottom-5 right-5 z-40 no-print">
          {chatDrawerOpen ? (
            <div className="w-[360px] sm:w-[410px] max-w-[calc(100vw-2rem)]">
              <GeminiChatPanel
                db={db}
                compact
                onClose={() => setChatDrawerOpen(false)}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setChatDrawerOpen(true)}
              className="inline-flex items-center gap-2 rounded-full border border-[#C89B62] bg-[#59131A] px-4 py-3 text-xs font-semibold text-[#FBE6BE] shadow-lg hover:bg-[#721821] transition-colors"
              aria-label={t.actions.aiAssistant}
            >
              <Sparkles className="h-4 w-4 text-[#E0B073]" />
              <span>{t.actions.aiAssistant}</span>
            </button>
          )}
        </div>
      )}

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
