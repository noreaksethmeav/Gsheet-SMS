import type {
  CmcMember,
  CmcMemberCategory,
  CmcRole,
  CmcSubViceOption,
  CommitteesStore,
  SmcMember,
  SmcMemberCategory,
  SmcRole,
} from '../types/committees';
import type { SchoolClass } from '../types/school';

const STORAGE_PREFIX = 'satkhs_committees_v1';

/** Exact official តួនាទី values for គ.គ.ស */
export const SMC_OFFICIAL_ROLES: SmcRole[] = [
  'HONORARY_CHAIR',
  'CHAIR',
  'VICE_CHAIR_1',
  'VICE_CHAIR_2',
  'SECRETARY',
  'MEMBER',
];

export const SMC_ROLE_LABELS_KM: Record<SmcRole, string> = {
  HONORARY_CHAIR: 'ប្រធានកិត្តិយស',
  CHAIR: 'ប្រធាន គ.គ.ស',
  VICE_CHAIR_1: 'អនុប្រធានទី១',
  VICE_CHAIR_2: 'អនុប្រធានទី២',
  SECRETARY: 'លេខា',
  MEMBER: 'សមាជិក',
};

/** Exact official តំណាង values for គ.គ.ស */
export const SMC_OFFICIAL_CATEGORIES: SmcMemberCategory[] = [
  'DIRECTOR',
  'TEACHER',
  'PARENT',
  'LOCAL_AUTHORITY',
  'COMMUNITY',
  'STUDENT',
];

export const SMC_CATEGORY_LABELS_KM: Record<SmcMemberCategory, string> = {
  DIRECTOR: 'នាយកសាលា / គណៈគ្រប់គ្រង',
  TEACHER: 'គ្រូបង្រៀន',
  PARENT: 'មាតាបិតា / អាណាព្យាបាល',
  LOCAL_AUTHORITY: 'អាជ្ញាធរដែនដី',
  COMMUNITY: 'តំណាងសហគមន៍ / សប្បុរសជន',
  STUDENT: 'តំណាងសិស្ស',
};

/** Exact 8-column header from attached សមាជិក-គគស-2026-2027 CSV template */
export const SMC_TEMPLATE_HEADERS = [
  'ល.រ',
  'ឈ្មោះ',
  'ភេទ',
  'តួនាទី',
  'តំណាង',
  'មុខតំណែង/អង្គភាព',
  'ទូរស័ព្ទ',
  'ភារកិច្ច',
];

const SMC_ROLE_SORT_ORDER: Record<SmcRole, number> = {
  HONORARY_CHAIR: 0,
  CHAIR: 1,
  VICE_CHAIR_1: 2,
  VICE_CHAIR_2: 3,
  SECRETARY: 4,
  MEMBER: 5,
};

/** Exact official តួនាទី values from the ជម្រើស sheet */
export const CMC_OFFICIAL_ROLES: CmcRole[] = [
  'HONORARY_CHAIR',
  'CHAIR',
  'VICE_CHAIR',
  'SECRETARY',
  'MEMBER',
];

export const CMC_ROLE_LABELS_KM: Record<CmcRole, string> = {
  HONORARY_CHAIR: 'ប្រធានកិត្តិយស',
  CHAIR: 'ប្រធាន',
  VICE_CHAIR: 'អនុប្រធាន',
  SECRETARY: 'លេខា',
  MEMBER: 'សមាជិក',
};

/** Exact official ប្រភេទ values from the ជម្រើស sheet */
export const CMC_OFFICIAL_CATEGORIES: CmcMemberCategory[] = [
  'PARENT',
  'COMMUNE_COUNCIL',
  'VILLAGE_CHIEF',
  'COMMUNITY',
  'TEACHER',
  'STUDENT',
  'HEALTH_OFFICER',
  'POLICE',
  'OTHER',
];

export const CMC_CATEGORY_LABELS_KM: Record<CmcMemberCategory, string> = {
  PARENT: 'មាតាបិតា',
  COMMUNE_COUNCIL: 'ក្រុមប្រឹក្សាឃុំ',
  VILLAGE_CHIEF: 'មេភូមិ',
  COMMUNITY: 'សហគមន៍',
  TEACHER: 'គ្រូ',
  STUDENT: 'សិស្ស',
  HEALTH_OFFICER: 'មន្ត្រីសុខាភិបាល',
  POLICE: 'នគរបាល',
  OTHER: 'ផ្សេងៗ',
};

export const CMC_SUB_VICE_OPTIONS: CmcSubViceOption[] = ['ទី1', 'ទី2'];

/** Exact 9-column header from attached សមាជិក គ.គ.ថ CSV template */
export const CMC_TEMPLATE_HEADERS = [
  'ថ្នាក់',
  'ល.រ',
  'ឈ្មោះ',
  'ភេទ',
  'តួនាទី',
  'ប្រភេទ',
  'ក្រោមអនុប្រធាន',
  'ទូរស័ព្ទ',
  'ភារកិច្ច',
];

const ROLE_SORT_ORDER: Record<CmcRole, number> = {
  HONORARY_CHAIR: 0,
  CHAIR: 1,
  VICE_CHAIR: 2,
  SECRETARY: 3,
  MEMBER: 4,
};

const KH_DIGITS = ['០', '១', '២', '៣', '៤', '៥', '៦', '៧', '៨', '៩'];

export function toKhmerDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => KH_DIGITS[Number(d)] ?? d);
}

/**
 * Exact class-name overrides required when importing គ.គ.ថ files into SLP (gsed.fedrupp.org).
 * School database keeps canonical codes (e.g. 10G(CL1), 11F(CL2)) unchanged.
 */
export const SLP_CLASS_CODE_MAP: Record<string, string> = {
  '10G(CL1)': '10GCL1',
  '11F(CL2)': 'ឆ្នាំទី២FCL2',
};

const REVERSE_SLP_CLASS_CODE_MAP: Record<string, string> = {
  '10GCL1': '10G(CL1)',
  'ឆ្នាំទី២FCL2': '11F(CL2)',
  '11FCL2': '11F(CL2)',
};

/** Convert a school database classCode into the exact class name expected by SLP. */
export function toSlpClassCode(classCode: string): string {
  const raw = (classCode || '').trim();
  const upper = raw.toUpperCase();
  if (SLP_CLASS_CODE_MAP[upper]) return SLP_CLASS_CODE_MAP[upper];
  // Fallback: SLP class names omit parentheses (e.g. 12F(CL2) -> 12FCL2)
  return raw.replace(/[()]/g, '');
}

/** Convert an SLP class name back into the matching school database classCode on import. */
export function fromSlpClassCode(rawClass: string, knownClasses?: SchoolClass[]): string {
  const cleaned = (rawClass || '').trim();
  if (!cleaned) return '';
  const upper = cleaned.toUpperCase();
  if (REVERSE_SLP_CLASS_CODE_MAP[cleaned]) return REVERSE_SLP_CLASS_CODE_MAP[cleaned];
  if (REVERSE_SLP_CLASS_CODE_MAP[upper]) return REVERSE_SLP_CLASS_CODE_MAP[upper];
  if (knownClasses && knownClasses.length > 0) {
    const exact = knownClasses.find((c) => c.classCode.trim().toUpperCase() === upper);
    if (exact) return exact.classCode.trim().toUpperCase();
    const stripped = upper.replace(/[()]/g, '');
    const matchStripped = knownClasses.find(
      (c) => c.classCode.trim().toUpperCase().replace(/[()]/g, '') === stripped
    );
    if (matchStripped) return matchStripped.classCode.trim().toUpperCase();
  }
  return upper;
}

export function getCommitteesStorageKey(spreadsheetId: string, academicYear: string): string {
  const sheet = (spreadsheetId || 'default').trim();
  const year = (academicYear || 'default').trim();
  return `${STORAGE_PREFIX}:${sheet}:${year}`;
}

/**
 * All 11 official គ.គ.ស members extracted from the user's Google Sheet screenshots
 * (គណៈកម្មការគ្រប់គ្រងសាលារៀន វិទ្យាល័យ សុខអាន ត្រាំខ្នារ).
 */
export const OFFICIAL_SMC_MEMBERS: SmcMember[] = [
  {
    id: 'smc-off-1',
    role: 'CHAIR',
    fullName: 'សូ ផុន',
    gender: 'M',
    category: 'COMMUNITY',
    positionTitle: 'ចូលនិវត្តន៍ · វិ.សុខអានត្រាំខ្នារ',
    phone: '098977811',
    duties: 'និវត្តន៍ជន · ជីវភាពមធ្យម',
  },
  {
    id: 'smc-off-2',
    role: 'VICE_CHAIR_1',
    fullName: 'ត្រី រដ្ឋ',
    gender: 'M',
    category: 'COMMUNITY',
    positionTitle: 'ចូលនិវត្តន៍ · ប្រជាជន',
    phone: '099735002',
    duties: 'និវត្តន៍ជន · ជីវភាពមធ្យម',
  },
  {
    id: 'smc-off-3',
    role: 'VICE_CHAIR_2',
    fullName: 'អៀត សំហេង',
    gender: 'M',
    category: 'LOCAL_AUTHORITY',
    positionTitle: 'ក្រុមប្រឹក្សាឃុំ · សាលាឃុំសូរភី',
    phone: '012303918',
    duties: 'ក្រុមប្រឹក្សាឃុំ/សង្កាត់ · ជីវភាពមធ្យម',
  },
  {
    id: 'smc-off-4',
    role: 'MEMBER',
    fullName: 'ព្រះតេជគុណ កែម សាម៉េត',
    gender: 'M',
    category: 'COMMUNITY',
    positionTitle: 'ព្រះចៅអធិការ · វត្តត្រពាំងក្រូច',
    phone: '0968918501',
    duties: 'ព្រះសង្ឃ · ជីវភាពមធ្យម',
  },
  {
    id: 'smc-off-5',
    role: 'MEMBER',
    fullName: 'កួង ឡេង',
    gender: 'M',
    category: 'LOCAL_AUTHORITY',
    positionTitle: 'ស្មៀនឃុំ · សាលាឃុំសូរភី',
    phone: '015361522',
    duties: 'ស្មៀនឃុំ/សង្កាត់ · ជីវភាពមធ្យម',
  },
  {
    id: 'smc-off-6',
    role: 'MEMBER',
    fullName: 'ឡាត់ ផល',
    gender: 'M',
    category: 'LOCAL_AUTHORITY',
    positionTitle: 'មេភូមិ · ភូមិសំរោង',
    phone: '092138758',
    duties: 'មេភូមិ · ជីវភាពមធ្យម',
  },
  {
    id: 'smc-off-7',
    role: 'MEMBER',
    fullName: 'ចិន ណាប',
    gender: 'M',
    category: 'COMMUNITY',
    positionTitle: 'ប្រជាពលរដ្ឋភូមិត្រាំខ្នារ',
    phone: '',
    duties: 'និវត្តន៍ជន · ជីវភាពមធ្យម',
  },
  {
    id: 'smc-off-8',
    role: 'MEMBER',
    fullName: 'ស្រ៊ិន ស្រុង',
    gender: 'M',
    category: 'LOCAL_AUTHORITY',
    positionTitle: 'នាយប៉ុស្តិ៍រដ្ឋបាលសូរភី',
    phone: '',
    duties: 'នគរបាល · ជីវភាពមធ្យម',
  },
  {
    id: 'smc-off-9',
    role: 'MEMBER',
    fullName: 'សួង សវណ្ណា',
    gender: 'M',
    category: 'COMMUNITY',
    positionTitle: 'ប្រជាពលរដ្ឋភូមិត្រាំខ្នារ',
    phone: '',
    duties: 'និវត្តន៍ជន · ជីវភាពមធ្យម',
  },
  {
    id: 'smc-off-10',
    role: 'MEMBER',
    fullName: 'នួន វន្នី',
    gender: 'M',
    category: 'LOCAL_AUTHORITY',
    positionTitle: 'សមាជិកក្រុមប្រឹក្សាឃុំសូរភី',
    phone: '',
    duties: 'កសិករ · ជីវភាពមធ្យម',
  },
  {
    id: 'smc-off-11',
    role: 'MEMBER',
    fullName: 'ប្រាក់ សារាយ',
    gender: 'M',
    category: 'LOCAL_AUTHORITY',
    positionTitle: 'ប្រធានភូមិត្រពាំងឫស្សី',
    phone: '',
    duties: 'មេភូមិ · ជីវភាពមធ្យម',
  },
];

export function emptyCommitteesStore(academicYear: string): CommitteesStore {
  return {
    academicYear,
    smcMembers: OFFICIAL_SMC_MEMBERS.map((m) => ({ ...m })),
    smcMeetings: [],
    cmcMembers: [],
    cmcMeetings: [],
    updatedAt: new Date().toISOString(),
  };
}

function normalizeLegacyCmcMember(raw: Partial<CmcMember> & Record<string, unknown>): CmcMember {
  const rawCategory = String(raw.category ?? 'PARENT');
  const category: CmcMemberCategory =
    rawCategory === 'HOMEROOM_TEACHER'
      ? 'TEACHER'
      : CMC_OFFICIAL_CATEGORIES.includes(rawCategory as CmcMemberCategory)
        ? (rawCategory as CmcMemberCategory)
        : 'OTHER';

  const rawRole = String(raw.role ?? 'MEMBER');
  const role: CmcRole = CMC_OFFICIAL_ROLES.includes(rawRole as CmcRole)
    ? (rawRole as CmcRole)
    : 'MEMBER';

  const rawSub = String(raw.subViceChair ?? '').trim();
  const subViceChair: CmcSubViceOption =
    rawSub === 'ទី1' || rawSub === 'ទី១'
      ? 'ទី1'
      : rawSub === 'ទី2' || rawSub === 'ទី២'
        ? 'ទី2'
        : '';

  return {
    id: String(raw.id || `cmc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
    classCode: String(raw.classCode || '').trim().toUpperCase(),
    role,
    fullName: String(raw.fullName || '').trim(),
    gender: raw.gender === 'F' ? 'F' : 'M',
    category,
    subViceChair,
    phone: String(raw.phone || '').trim(),
    duties: String(raw.duties ?? raw.notes ?? '').trim(),
    slotOrder: typeof raw.slotOrder === 'number' ? raw.slotOrder : undefined,
    linkedTeacherId: raw.linkedTeacherId ? String(raw.linkedTeacherId) : undefined,
    linkedStudentId: raw.linkedStudentId ? String(raw.linkedStudentId) : undefined,
    notes: raw.notes ? String(raw.notes) : undefined,
  };
}

export function loadCommitteesStore(spreadsheetId: string, academicYear: string): CommitteesStore {
  try {
    const raw = localStorage.getItem(getCommitteesStorageKey(spreadsheetId, academicYear));
    if (!raw) return emptyCommitteesStore(academicYear);
    const parsed = JSON.parse(raw) as Partial<CommitteesStore>;
    return {
      academicYear: parsed.academicYear || academicYear,
      smcMembers:
        Array.isArray(parsed.smcMembers) && parsed.smcMembers.length > 0
          ? parsed.smcMembers.map((m) => ({
              ...m,
              duties: m.duties ?? m.notes ?? '',
            }))
          : OFFICIAL_SMC_MEMBERS.map((m) => ({ ...m })),
      smcMeetings: Array.isArray(parsed.smcMeetings) ? parsed.smcMeetings : [],
      cmcMembers: Array.isArray(parsed.cmcMembers)
        ? parsed.cmcMembers.map((m) => normalizeLegacyCmcMember(m as unknown as Record<string, unknown>))
        : [],
      cmcMeetings: Array.isArray(parsed.cmcMeetings) ? parsed.cmcMeetings : [],
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return emptyCommitteesStore(academicYear);
  }
}

export function saveCommitteesStore(spreadsheetId: string, store: CommitteesStore): void {
  const next: CommitteesStore = { ...store, updatedAt: new Date().toISOString() };
  try {
    localStorage.setItem(getCommitteesStorageKey(spreadsheetId, store.academicYear), JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export function sortCmcMembers(members: CmcMember[]): CmcMember[] {
  return [...members].sort((a, b) => {
    const clsCmp = a.classCode.localeCompare(b.classCode, undefined, { numeric: true });
    if (clsCmp !== 0) return clsCmp;
    const roleCmp = (ROLE_SORT_ORDER[a.role] ?? 9) - (ROLE_SORT_ORDER[b.role] ?? 9);
    if (roleCmp !== 0) return roleCmp;
    return (a.slotOrder ?? 99) - (b.slotOrder ?? 99);
  });
}

function escapeCsvCell(val: string | number | undefined): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadCsvFile(filename: string, rows: (string | number | undefined)[][]): void {
  const csv = '\uFEFF' + rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function sortSmcMembers(members: SmcMember[]): SmcMember[] {
  return [...members].sort((a, b) => {
    const cmp = (SMC_ROLE_SORT_ORDER[a.role] ?? 9) - (SMC_ROLE_SORT_ORDER[b.role] ?? 9);
    if (cmp !== 0) return cmp;
    return (a.fullName || '').localeCompare(b.fullName || '', 'km');
  });
}

/** Build the official 8-column សមាជិក គ.គ.ស rows matching the attached sample order. */
export function buildSmcDataRows(members: SmcMember[]): (string | number)[][] {
  return sortSmcMembers(members).map((m, i) => [
    i + 1,
    m.fullName,
    m.gender === 'F' ? 'ស្រី' : 'ប្រុស',
    SMC_ROLE_LABELS_KM[m.role] || m.role,
    SMC_CATEGORY_LABELS_KM[m.category] || m.category,
    m.positionTitle || '',
    m.phone || '',
    m.duties || m.notes || '',
  ]);
}

/** Build the 2-sheet workbook structure for គ.គ.ស (សមាជិក គ.គ.ស + ជម្រើស). */
export function buildSmcWorkbookSheets(
  members: SmcMember[]
): Array<{ name: string; rows: (string | number)[][] }> {
  const dataRows = buildSmcDataRows(members);
  const genders = ['ប្រុស', 'ស្រី'];
  const roles = SMC_OFFICIAL_ROLES.map((r) => SMC_ROLE_LABELS_KM[r]);
  const categories = SMC_OFFICIAL_CATEGORIES.map((c) => SMC_CATEGORY_LABELS_KM[c]);

  const maxOptRows = Math.max(genders.length, roles.length, categories.length);
  const optionRows: (string | number)[][] = [['ភេទ', 'តួនាទី', 'តំណាង']];
  for (let i = 0; i < maxOptRows; i++) {
    optionRows.push([genders[i] ?? '', roles[i] ?? '', categories[i] ?? '']);
  }

  return [
    { name: 'សមាជិក គ.គ.ស', rows: [SMC_TEMPLATE_HEADERS, ...dataRows] },
    { name: 'ជម្រើស', rows: optionRows },
  ];
}

export function exportSmcCsv(members: SmcMember[], academicYear: string): void {
  downloadCsvFile(`សមាជិក-គគស-${academicYear}.csv`, [
    SMC_TEMPLATE_HEADERS,
    ...buildSmcDataRows(members),
  ]);
}

/** Build the official 9-column សមាជិក គ.គ.ថ rows (with per-class ល.រ numbering). */
export function buildCmcDataRows(
  members: CmcMember[],
  options?: { slpClassNames?: boolean }
): (string | number)[][] {
  const useSlp = options?.slpClassNames !== false;
  const sorted = sortCmcMembers(members);
  const seqByClass = new Map<string, number>();
  return sorted.map((m) => {
    const key = m.classCode.toUpperCase();
    const seq = (seqByClass.get(key) ?? 0) + 1;
    seqByClass.set(key, seq);
    return [
      useSlp ? toSlpClassCode(m.classCode) : m.classCode,
      seq,
      m.fullName,
      m.gender === 'F' ? 'ស្រី' : 'ប្រុស',
      CMC_ROLE_LABELS_KM[m.role] || m.role,
      CMC_CATEGORY_LABELS_KM[m.category] || m.category,
      m.subViceChair || '',
      m.phone || '',
      m.duties || m.notes || '',
    ];
  });
}

/** Build the 2-sheet workbook structure matching the attached Excel/Google Sheet template. */
export function buildCmcWorkbookSheets(
  members: CmcMember[],
  classes: SchoolClass[]
): Array<{ name: string; rows: (string | number)[][] }> {
  const dataRows = buildCmcDataRows(members, { slpClassNames: true });

  const classCodes = Array.from(
    new Set(
      [...classes]
        .sort((a, b) => a.classCode.localeCompare(b.classCode, undefined, { numeric: true }))
        .map((c) => toSlpClassCode(c.classCode))
    )
  );
  const roleLabels = CMC_OFFICIAL_ROLES.map((r) => CMC_ROLE_LABELS_KM[r]);
  const catLabels = CMC_OFFICIAL_CATEGORIES.map((c) => CMC_CATEGORY_LABELS_KM[c]);
  const subViceLabels = [...CMC_SUB_VICE_OPTIONS];

  const maxOptRows = Math.max(
    classCodes.length,
    roleLabels.length,
    catLabels.length,
    subViceLabels.length
  );
  const optionRows: (string | number)[][] = [['ថ្នាក់', 'តួនាទី', 'ប្រភេទ', 'ក្រោមអនុប្រធាន']];
  for (let i = 0; i < maxOptRows; i++) {
    optionRows.push([
      classCodes[i] ?? '',
      roleLabels[i] ?? '',
      catLabels[i] ?? '',
      subViceLabels[i] ?? '',
    ]);
  }

  return [
    { name: 'សមាជិក គ.គ.ថ', rows: [CMC_TEMPLATE_HEADERS, ...dataRows] },
    { name: 'ជម្រើស', rows: optionRows },
  ];
}

export function exportCmcCsv(members: CmcMember[], academicYear: string): void {
  downloadCsvFile(`សមាជិក-គគថ-${academicYear}.csv`, [
    CMC_TEMPLATE_HEADERS,
    ...buildCmcDataRows(members, { slpClassNames: true }),
  ]);
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function resolveSmcRoleFromLabel(raw: string): SmcRole {
  const s = (raw || '').trim();
  if (s.includes('កិត្តិយស')) return 'HONORARY_CHAIR';
  if (s.includes('អនុប្រធានទី២') || s.includes('អនុប្រធានទី2') || s === 'VICE_CHAIR_2') return 'VICE_CHAIR_2';
  if (s.includes('អនុប្រធាន') || s === 'VICE_CHAIR_1') return 'VICE_CHAIR_1';
  if (s.includes('ប្រធាន') || s === 'CHAIR') return 'CHAIR';
  if (s.includes('លេខា') || s === 'SECRETARY') return 'SECRETARY';
  return 'MEMBER';
}

function resolveSmcCategoryFromLabel(raw: string): SmcMemberCategory {
  const s = (raw || '').trim();
  if (s.includes('នាយក') || s.includes('គណៈគ្រប់គ្រង')) return 'DIRECTOR';
  if (s.includes('គ្រូ')) return 'TEACHER';
  if (s.includes('អាជ្ញាធរ')) return 'LOCAL_AUTHORITY';
  if (s.includes('សហគមន៍')) return 'COMMUNITY';
  if (s.includes('សិស្ស')) return 'STUDENT';
  return 'PARENT';
}

function resolveCmcRoleFromLabel(raw: string): CmcRole {
  const s = (raw || '').trim();
  if (s.includes('កិត្តិយស') || s === 'HONORARY_CHAIR') return 'HONORARY_CHAIR';
  if (s.includes('អនុប្រធាន') || s === 'VICE_CHAIR') return 'VICE_CHAIR';
  if (s.includes('ប្រធាន') || s === 'CHAIR') return 'CHAIR';
  if (s.includes('លេខា') || s === 'SECRETARY') return 'SECRETARY';
  return 'MEMBER';
}

function resolveCmcCategoryFromLabel(raw: string): CmcMemberCategory {
  const s = (raw || '').trim();
  if (s.includes('មាតាបិតា') || s === 'PARENT') return 'PARENT';
  if (s.includes('ក្រុមប្រឹក្សាឃុំ') || s === 'COMMUNE_COUNCIL') return 'COMMUNE_COUNCIL';
  if (s.includes('មេភូមិ') || s === 'VILLAGE_CHIEF') return 'VILLAGE_CHIEF';
  if (s.includes('សហគមន៍') || s === 'COMMUNITY') return 'COMMUNITY';
  if (s.includes('គ្រូ') || s === 'TEACHER' || s === 'HOMEROOM_TEACHER') return 'TEACHER';
  if (s.includes('សិស្ស') || s === 'STUDENT') return 'STUDENT';
  if (s.includes('សុខាភិបាល') || s === 'HEALTH_OFFICER') return 'HEALTH_OFFICER';
  if (s.includes('នគរបាល') || s === 'POLICE') return 'POLICE';
  return 'OTHER';
}

function resolveSubViceFromLabel(raw: string): CmcSubViceOption {
  const s = (raw || '').trim();
  if (s === 'ទី1' || s === 'ទី១' || s === '1' || s === '១') return 'ទី1';
  if (s === 'ទី2' || s === 'ទី២' || s === '2' || s === '២') return 'ទី2';
  return '';
}

/** Supports the official 8-col template (ល.រ,ឈ្មោះ,ភេទ,តួនាទី,តំណាង,មុខតំណែង/អង្គភាព,ទូរស័ព្ទ,ភារកិច្ច) + legacy order */
export function parseSmcCsv(text: string): SmcMember[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const header = parseCsvLine(lines[0]);
  const isOfficial8Col =
    (header[1]?.includes('ឈ្មោះ') && header[3]?.includes('តួនាទី')) ||
    header[4]?.includes('តំណាង') ||
    header[7]?.includes('ភារកិច្ច');

  const members: SmcMember[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (isOfficial8Col) {
      const fullName = (cols[1] || '').trim();
      if (!fullName) continue;
      const gRaw = (cols[2] || '').trim().toLowerCase();
      const gender: 'M' | 'F' = gRaw.includes('ស្រី') || gRaw === 'f' || gRaw === 'female' ? 'F' : 'M';
      members.push({
        id: `smc-imp-${Date.now()}-${i}`,
        fullName,
        gender,
        role: resolveSmcRoleFromLabel(cols[3] || ''),
        category: resolveSmcCategoryFromLabel(cols[4] || ''),
        positionTitle: cols[5] || '',
        phone: cols[6] || '',
        duties: cols[7] || '',
      });
    } else {
      const fullName = (cols[2] || cols[1] || '').trim();
      if (!fullName) continue;
      const gRaw = (cols[3] || '').trim().toLowerCase();
      const gender: 'M' | 'F' = gRaw.includes('ស្រី') || gRaw === 'f' || gRaw === 'female' ? 'F' : 'M';
      members.push({
        id: `smc-imp-${Date.now()}-${i}`,
        role: resolveSmcRoleFromLabel(cols[1] || ''),
        fullName,
        gender,
        category: resolveSmcCategoryFromLabel(cols[4] || ''),
        positionTitle: cols[5] || '',
        phone: cols[6] || '',
        duties: cols[7] || '',
      });
    }
  }
  return members;
}

/** Supports the exact 9-col official template (ថ្នាក់,ល.រ,ឈ្មោះ,ភេទ,តួនាទី,ប្រភេទ,ក្រោមអនុប្រធាន,ទូរស័ព្ទ,ភារកិច្ច) */
export function parseCmcCsv(text: string, knownClasses?: SchoolClass[]): CmcMember[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const header = parseCsvLine(lines[0]);
  const isOfficial9Col = header[0]?.includes('ថ្នាក់') && header[2]?.includes('ឈ្មោះ');

  const members: CmcMember[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (isOfficial9Col) {
      const classCode = fromSlpClassCode(cols[0] || '', knownClasses);
      const fullName = (cols[2] || '').trim();
      if (!classCode || !fullName) continue;
      const gRaw = (cols[3] || '').trim().toLowerCase();
      const gender: 'M' | 'F' = gRaw.includes('ស្រី') || gRaw === 'f' || gRaw === 'female' ? 'F' : 'M';
      members.push({
        id: `cmc-imp-${Date.now()}-${i}`,
        classCode,
        fullName,
        gender,
        role: resolveCmcRoleFromLabel(cols[4] || ''),
        category: resolveCmcCategoryFromLabel(cols[5] || ''),
        subViceChair: resolveSubViceFromLabel(cols[6] || ''),
        phone: cols[7] || '',
        duties: cols[8] || '',
      });
    } else {
      // Legacy 8-column fallback
      const classCode = fromSlpClassCode(cols[1] || '', knownClasses);
      const fullName = (cols[3] || '').trim();
      if (!classCode || !fullName) continue;
      const gRaw = (cols[4] || '').trim().toLowerCase();
      const gender: 'M' | 'F' = gRaw.includes('ស្រី') || gRaw === 'f' || gRaw === 'female' ? 'F' : 'M';
      members.push({
        id: `cmc-imp-${Date.now()}-${i}`,
        classCode,
        role: resolveCmcRoleFromLabel(cols[2] || ''),
        fullName,
        gender,
        category: resolveCmcCategoryFromLabel(cols[5] || ''),
        phone: cols[6] || '',
        duties: cols[7] || '',
      });
    }
  }
  return members;
}
