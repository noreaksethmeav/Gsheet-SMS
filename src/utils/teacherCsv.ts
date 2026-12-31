import type { GenderType, TeacherProfile, TeacherStatus } from '../types/school';

export const TEACHER_CSV_HEADERS = [
  'TeacherID',
  'FamilyName',
  'GivenName',
  'FullName',
  'Gender',
  'DOB',
  'Phone',
  'Specialization',
  'Subject',
  'Position',
  'Department',
  'AcademicYear',
  'TeachingClasses',
  'Status',
  'CivilServantId',
  'SlpRole',
  'StaffFramework',
  'Specialty1',
  'EnglishName',
  'JoinDate',
  'SalaryRank',
  'Degree',
  'Notes',
] as const;

/** Parse RFC-4180 CSV text safely handling quoted fields, escaped quotes, and BOM */
export function parseCsvRows(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && cleaned[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

/** Convert Excel serial date numbers (e.g. 34160) to M/D/YYYY; keep normal strings as-is */
export function formatDobValue(raw: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (/^\d{4,6}$/.test(trimmed)) {
    const serial = Number(trimmed);
    if (serial > 15000 && serial < 60000) {
      // Excel epoch 1899-12-30 UTC
      const ms = Math.round((serial - 25569) * 86400 * 1000);
      const d = new Date(ms);
      if (!Number.isNaN(d.getTime())) {
        return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()}`;
      }
    }
  }
  return trimmed;
}

export function normalizeTeacherGender(raw: string): GenderType | '' {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'ប្រុស' || s === 'm' || s === 'male') return 'M';
  if (s === 'ស្រី' || s === 'f' || s === 'female') return 'F';
  return '';
}

export function formatTeacherGenderKm(gender: GenderType | ''): string {
  if (gender === 'M') return 'ប្រុស';
  if (gender === 'F') return 'ស្រី';
  return '';
}

export function normalizeTeacherStatus(raw: string): TeacherStatus {
  const s = (raw ?? '').trim().toLowerCase();
  if (s === 'inactive' || s === 'disabled' || s === 'ឈប់បង្រៀន') return 'inactive';
  return 'active';
}

export function formatTeacherStatusKm(status: TeacherStatus): string {
  return status === 'active' ? 'កំពុងបង្រៀន' : 'ផ្អាក/ឈប់';
}

/** Split semicolon- or comma-separated TeachingClasses preserving room parentheses like 10G(CL1) */
export function parseTeachingClassesString(raw: string): string[] {
  if (!raw) return [];
  const sep = raw.includes(';') ? ';' : ',';
  return Array.from(
    new Set(
      raw
        .split(sep)
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean)
    )
  );
}

/** Parse teachers CSV matching the official 14-column export OR legacy format */
export function parseTeachersCsv(csvText: string, defaultAcademicYear = '2026-2027'): TeacherProfile[] {
  const rows = parseCsvRows(csvText);
  if (rows.length <= 1) return [];

  const header = rows[0].map((h) => h.trim().toLowerCase());
  const isOfficial14 = header.includes('familyname') || header.includes('specialization') || header.includes('position');

  const teachers: TeacherProfile[] = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (isOfficial14) {
      const idx = (name: string) => header.indexOf(name.toLowerCase());
      const val = (name: string, fallbackIdx: number) => {
        const j = idx(name);
        return (j >= 0 ? r[j] : r[fallbackIdx]) ?? '';
      };

      const teacherId = val('TeacherID', 0).trim();
      const familyName = val('FamilyName', 1).trim();
      const givenName = val('GivenName', 2).trim();
      const fullName = val('FullName', 3).trim() || `${familyName} ${givenName}`.trim();
      if (!teacherId && !fullName) continue;

      const teachingClasses = parseTeachingClassesString(val('TeachingClasses', 12));
      const primaryGrade =
        teachingClasses.length > 0
          ? Number(teachingClasses[0].match(/^(\d+)/)?.[1]) || 10
          : 10;

      teachers.push({
        teacherId: teacherId || `T${String(i).padStart(3, '0')}`,
        familyName,
        givenName,
        fullName,
        khmerName: fullName,
        englishName: val('EnglishName', 18).trim(),
        gender: normalizeTeacherGender(val('Gender', 4)),
        dob: formatDobValue(val('DOB', 5)),
        phone: val('Phone', 6).trim(),
        specialization: val('Specialization', 7).trim(),
        subject: val('Subject', 8).trim(),
        position: val('Position', 9).trim() || 'បង្រៀន',
        department: val('Department', 10).trim() || 'បង្រៀន',
        academicYear: val('AcademicYear', 11).trim() || defaultAcademicYear,
        teachingClasses,
        status: normalizeTeacherStatus(val('Status', 13)),
        email: '',
        homeroomClass: '',
        grade: primaryGrade,
        workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        shift: 'BOTH',
        maxWeeklyHours: 18,
        manualLock: false,
        role: 'TEACHER',
        civilServantId: val('CivilServantId', 14).trim(),
        slpRole: val('SlpRole', 15).trim(),
        staffFramework: val('StaffFramework', 16).trim(),
        specialty1: val('Specialty1', 17).trim(),
        joinDate: formatDobValue(val('JoinDate', 19)),
        salaryRank: val('SalaryRank', 20).trim(),
        degree: val('Degree', 21).trim(),
        notes: val('Notes', 22).trim(),
      });
    } else {
      // Legacy fallback: teacherId, khmerName, englishName, gender, email, subject, teachingClasses, phone
      const teacherId = (r[0] ?? '').trim();
      const khmerName = (r[1] ?? '').trim();
      if (!teacherId || !khmerName) continue;
      const parts = khmerName.split(/\s+/);
      const teachingClasses = parseTeachingClassesString(r[6] ?? r[5] ?? '');
      teachers.push({
        teacherId,
        familyName: parts[0] ?? '',
        givenName: parts.slice(1).join(' '),
        fullName: khmerName,
        khmerName,
        englishName: (r[2] ?? '').trim(),
        gender: normalizeTeacherGender(r[3] ?? ''),
        dob: '',
        phone: (r[7] ?? '').trim(),
        specialization: (r[5] ?? '').trim(),
        subject: (r[5] ?? '').trim(),
        position: 'បង្រៀន',
        department: 'បង្រៀន',
        academicYear: defaultAcademicYear,
        teachingClasses,
        status: 'active',
        email: (r[4] ?? '').trim(),
        homeroomClass: '',
        grade: Number(teachingClasses[0]?.match(/^(\d+)/)?.[1]) || 10,
        workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        shift: 'BOTH',
        maxWeeklyHours: 18,
        manualLock: false,
        role: 'TEACHER',
      });
    }
  }

  return teachers;
}

/** Build exact 14-column CSV string matching teachers_export__2__a6aa071d.csv */
export function buildTeachersCsvRows(teachers: TeacherProfile[]): string[][] {
  return [
    [...TEACHER_CSV_HEADERS],
    ...teachers.map((t) => [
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
      t.academicYear || '2026-2027',
      t.teachingClasses.join(';'),
      t.status || 'active',
      t.civilServantId ?? '',
      t.slpRole ?? '',
      t.staffFramework ?? '',
      t.specialty1 ?? '',
      t.englishName ?? '',
      t.joinDate ?? '',
      t.salaryRank ?? '',
      t.degree ?? '',
      t.notes ?? '',
    ]),
  ];
}

export function downloadTeachersCsv(teachers: TeacherProfile[], filename = 'teachers_export.csv'): void {
  const rows = buildTeachersCsvRows(teachers);
  const escape = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csvBody =
    rows[0].join(',') +
    '\n' +
    rows
      .slice(1)
      .map((r) => r.map(escape).join(','))
      .join('\n');
  const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
