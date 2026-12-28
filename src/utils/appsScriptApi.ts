import { SHEET_TABS } from '../constants/moeys';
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
import { parseSchoolDatabaseTabs, toRows } from './sheetsApi';

const APPS_SCRIPT_URL_KEY = 'satkhs_apps_script_url_v1';

/** School's deployed Google Apps Script Web App URL for live multi-user Google Sheets sync */
export const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbz6sGWctSqrdd_s4-hk1uYht036BBiVAVfKOtIikFUOeJ2_T6crl0BFsu8WcUDqVwgn/exec';

export function getStoredAppsScriptUrl(): string {
  try {
    const saved = (localStorage.getItem(APPS_SCRIPT_URL_KEY) ?? '').trim();
    return saved || DEFAULT_APPS_SCRIPT_URL;
  } catch {
    return DEFAULT_APPS_SCRIPT_URL;
  }
}

export function setStoredAppsScriptUrl(url: string): void {
  try {
    const clean = url.trim();
    if (clean) {
      localStorage.setItem(APPS_SCRIPT_URL_KEY, clean);
    } else {
      localStorage.removeItem(APPS_SCRIPT_URL_KEY);
    }
  } catch {
    // Ignore storage error
  }
}

export function isValidAppsScriptUrl(raw: string): boolean {
  const clean = raw.trim();
  return /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec(\?.*)?$/i.test(clean);
}

/**
 * Copy-pasteable Google Apps Script (Extensions -> Apps Script -> Code.gs)
 * Deploy as Web App: Execute as "Me", Who has access "Anyone".
 * Allows ALL users (Admin, Teachers, Students) on ANY device to read/write directly to this Google Sheet.
 */
export const APPS_SCRIPT_CODE = `// SATKHS School Database — Multi-User Google Sheets Sync Web App
// 1. Open your Google Sheet -> Extensions -> Apps Script
// 2. Paste this entire file into Code.gs and Save
// 3. Click Deploy -> New deployment -> Web app
//    - Execute as: Me
//    - Who has access: Anyone
// 4. Copy the Web App URL (https://script.google.com/macros/s/.../exec) and paste it in the app!

const TABS = ['Classes','Students','Subjects','CurriculumProfiles','Teachers','Accounts','Scores','Timetable','Attendance','Config'];

function getSheetOrCreate_(ss, name) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  return sh;
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const action = (e && e.parameter && e.parameter.action) || 'load';
    if (action === 'ping') {
      return jsonOut_({ ok: true, spreadsheetId: ss.getId(), title: ss.getName() });
    }
    const tabs = {};
    TABS.forEach(function(name) {
      const sh = ss.getSheetByName(name);
      if (!sh) { tabs[name] = []; return; }
      const values = sh.getDataRange().getDisplayValues();
      tabs[name] = values;
    });
    return jsonOut_({
      ok: true,
      spreadsheetId: ss.getId(),
      title: ss.getName(),
      tabs: tabs,
      syncedAt: new Date().toISOString()
    });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const action = body.action || '';

    if (action === 'saveTabs' && body.tabs) {
      Object.keys(body.tabs).forEach(function(name) {
        if (TABS.indexOf(name) === -1) return;
        const rows = body.tabs[name];
        if (!Array.isArray(rows) || rows.length === 0) return;
        const sh = getSheetOrCreate_(ss, name);
        sh.clearContents();
        sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
      });
      return jsonOut_({ ok: true, syncedAt: new Date().toISOString() });
    }

    if (action === 'changePassword' && body.uid && body.passwordHash) {
      const sh = getSheetOrCreate_(ss, 'Accounts');
      const values = sh.getDataRange().getValues();
      if (values.length < 2) return jsonOut_({ ok: false, error: 'Accounts tab is empty' });
      const header = values[0].map(function(h) { return String(h).trim(); });
      const uidIdx = header.indexOf('uid');
      const pwIdx = header.indexOf('passwordHash');
      const mcpIdx = header.indexOf('mustChangePassword');
      if (uidIdx < 0 || pwIdx < 0) return jsonOut_({ ok: false, error: 'Missing passwordHash column in Accounts tab' });
      for (var i = 1; i < values.length; i++) {
        if (String(values[i][uidIdx]).trim() === String(body.uid).trim()) {
          sh.getRange(i + 1, pwIdx + 1).setValue(body.passwordHash);
          if (mcpIdx >= 0) sh.getRange(i + 1, mcpIdx + 1).setValue('false');
          return jsonOut_({ ok: true, updated: true });
        }
      }
      return jsonOut_({ ok: false, error: 'Account not found in Google Sheet' });
    }

    if (action === 'registerStudent' && body.row) {
      const sh = getSheetOrCreate_(ss, 'Accounts');
      const values = sh.getDataRange().getValues();
      if (values.length === 0) return jsonOut_({ ok: false, error: 'Accounts tab missing headers' });
      const uid = String(body.row[0] || '');
      for (var j = 1; j < values.length; j++) {
        if (String(values[j][0]).trim() === uid) {
          sh.getRange(j + 1, 1, 1, body.row.length).setValues([body.row]);
          return jsonOut_({ ok: true, mode: 'updated' });
        }
      }
      sh.appendRow(body.row);
      return jsonOut_({ ok: true, mode: 'created' });
    }

    return jsonOut_({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}`;

export async function pingAppsScript(url: string): Promise<{ ok: boolean; title?: string; spreadsheetId?: string; error?: string }> {
  const clean = url.trim();
  if (!isValidAppsScriptUrl(clean)) {
    return { ok: false, error: 'Invalid Apps Script Web App URL (must end with /exec).' };
  }
  const sep = clean.includes('?') ? '&' : '?';
  const resp = await fetch(`${clean}${sep}action=ping`, { method: 'GET' });
  const data = (await resp.json()) as { ok: boolean; title?: string; spreadsheetId?: string; error?: string };
  return data;
}

/** Pull ALL 10 tabs live from Google Sheets via the Apps Script Web App URL */
export async function loadDatabaseViaAppsScript(url: string): Promise<SchoolDatabase> {
  const clean = url.trim();
  const sep = clean.includes('?') ? '&' : '?';
  const resp = await fetch(`${clean}${sep}action=load`, { method: 'GET' });
  if (!resp.ok) {
    throw new Error(`Google Sheets Web App HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    ok: boolean;
    spreadsheetId?: string;
    title?: string;
    tabs?: Record<string, string[][]>;
    error?: string;
  };
  if (!data.ok || !data.tabs) {
    throw new Error(data.error || 'Failed to load database from Google Sheet Web App.');
  }
  const byTab: Record<string, string[][]> = {};
  for (const t of SHEET_TABS) {
    byTab[t] = data.tabs[t] ?? [];
  }
  const parsed = parseSchoolDatabaseTabs(
    data.spreadsheetId || '',
    data.title || 'SATKHS_School_Database',
    byTab
  );
  // Ensure active appsScriptUrl is preserved inside config
  return {
    ...parsed,
    config: { ...parsed.config, appsScriptUrl: clean },
  };
}

/** Save one or more tabs directly into the live Google Sheet via Apps Script Web App */
export async function saveTabsViaAppsScript(
  url: string,
  updates: Partial<{
    Classes: SchoolClass[];
    Students: Student[];
    Subjects: SubjectDef[];
    CurriculumProfiles: CurriculumProfile[];
    Teachers: TeacherProfile[];
    Accounts: UserAccountRecord[];
    Scores: ScoreRecord[];
    Timetable: TimetableSlot[];
    Attendance: AttendanceRecord[];
    Config: SchoolConfig;
  }>
): Promise<void> {
  const tabs: Record<string, string[][]> = {};
  if (updates.Classes) tabs.Classes = toRows.Classes(updates.Classes);
  if (updates.Students) tabs.Students = toRows.Students(updates.Students);
  if (updates.Subjects) tabs.Subjects = toRows.Subjects(updates.Subjects);
  if (updates.CurriculumProfiles) tabs.CurriculumProfiles = toRows.CurriculumProfiles(updates.CurriculumProfiles);
  if (updates.Teachers) tabs.Teachers = toRows.Teachers(updates.Teachers);
  if (updates.Accounts) tabs.Accounts = toRows.Accounts(updates.Accounts);
  if (updates.Scores) tabs.Scores = toRows.Scores(updates.Scores);
  if (updates.Timetable) tabs.Timetable = toRows.Timetable(updates.Timetable);
  if (updates.Attendance) tabs.Attendance = toRows.Attendance(updates.Attendance);
  if (updates.Config) tabs.Config = toRows.Config(updates.Config);

  const resp = await fetch(url.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // avoids CORS preflight
    body: JSON.stringify({ action: 'saveTabs', tabs }),
  });
  const data = (await resp.json()) as { ok: boolean; error?: string };
  if (!data.ok) {
    throw new Error(data.error || 'Failed to save records to Google Sheet.');
  }
}

/** Persist a single user's updated salted SHA-256 passwordHash directly into Google Sheets Accounts tab */
export async function updatePasswordViaAppsScript(
  url: string,
  uid: string,
  passwordHash: string
): Promise<void> {
  const resp = await fetch(url.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'changePassword', uid, passwordHash }),
  });
  const data = (await resp.json()) as { ok: boolean; error?: string };
  if (!data.ok) {
    throw new Error(data.error || 'Failed to update password in Google Sheet.');
  }
}

/** Save or update a student account row directly into the live Google Sheets Accounts tab */
export async function registerStudentViaAppsScript(
  url: string,
  account: UserAccountRecord
): Promise<void> {
  const row = toRows.Accounts([account])[1];
  const resp = await fetch(url.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'registerStudent', row }),
  });
  const data = (await resp.json()) as { ok: boolean; error?: string };
  if (!data.ok) {
    throw new Error(data.error || 'Failed to save student account to Google Sheet.');
  }
}
