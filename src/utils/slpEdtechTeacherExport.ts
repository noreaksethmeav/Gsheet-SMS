import type { TeacherProfile } from '../types/school';
import { formatDobForSlp, splitStudentNameForSlp } from './slpEdtechExport';

/**
 * Exact header row from the MoEYS SLP EdTech teacher import CSV template
 * (`គំរូបញ្ចូលទិន្នន័យគ្រូ.csv`). Columns match byte-for-byte including required (*) markers.
 */
export const SLP_TEACHER_HEADERS: readonly string[] = [
  'អត្តលេខមន្ត្រីរាជការ (Teacher ID)',
  'នាមត្រកូល (Last name) *',
  'នាមខ្លួន (First name) *',
  'ភេទ (Gender) *',
  'ថ្ងៃ/ខែ/ឆ្នាំ កំណើត (Date of birth)',
  'លេខទូរស័ព្ទ (Phone number)',
  'មុខតំណែង (Role)',
  'ក្របខ័ណ្ឌ (Staff framework) *',
  'ឯកទេសទី១ (Specialty 1)',
];

/** Exact official dropdown lists from the «បញ្ជីជម្រើស» sheet of the MoEYS SLP EdTech template */
export const SLP_TEACHER_GENDERS: readonly string[] = ['ប្រុស', 'ស្រី'];

export const SLP_TEACHER_ROLES: readonly string[] = [
  'នាយក',
  'នាយករង',
  'បង្រៀនសុទ្ធសាធ',
  'លេខាធិការ',
  'បណ្ណារក្ស',
  'បេឡា',
  'គណនេយ្យ',
  'ទទួលបន្ទុកយុវជន',
  'បរិវច្ឆការី',
  'ឆ្មាំ',
  'គ្រូទទួលបន្ទុក បន្ទប់កុំព្យូទ័រ',
];

export const SLP_STAFF_FRAMEWORKS: readonly string[] = [
  'គ្រូកម្រិតមូលដ្ឋាន',
  'គ្រូកម្រិតឧត្ដម',
  'គ្រូកម្រិតបឋមសិក្សា',
  'គ្រូកិច្ចព្រមព្រៀង',
  'គ្រូកិច្ចសន្យា',
  'មិនមានក្របខ័ណ្ឌ',
  'ស្ម័គ្រចិត្ត',
];

export const SLP_SPECIALTIES_1: readonly string[] = [
  // Col D
  'ភាសាខ្មែរ',
  'តែងសេចក្តី',
  'ស.តាមអាន',
  'ល្បឿនអំណាន',
  'គណិតវិទ្យា',
  'រូបវិទ្យា',
  'គីមីវិទ្យា',
  'ជីវវិទ្យា',
  'ផែនដី និងបរិស្ថានវិទ្យា',
  'ប្រវត្តិវិទ្យា',
  'ភូមិវិទ្យា',
  'សីលធម៌ពលរដ្ឋ',
  'ដូរ្យតន្ត្រី',
  'តន្ត្រី',
  'នាដសាស្ត្រ',
  'ជាងដេរ',
  'ហត្ថបាស',
  'គ្រប់គ្រងទូទៅ',
  'គ្រប់គ្រងអប់រំ',
  'អេឡិចត្រូនិក',
  'អគ្គិសនី',
  'ភាសាកូរ៉េ',
  'បរិញ្ញាបត្រអប់រំ',
  'សំណង់គ្រោងដែក',
  'ជំនាញ អឹម អ៊ី ភី',
  // Col E
  'ព័ត៌មានវិទ្យា',
  'គេហវិទ្យា',
  'អង់គ្លេស',
  'ភាសាបារាំង',
  'ភាសាចិន',
  'សិល្បៈ',
  'អប់រំកាយ',
  'កសិកម្ម',
  'សេដ្ឋកិច្ច',
  'បណ្ណាល័យ',
  'អប់រំសុខភាព',
  'បំណិនជីវិតតាមមូលដ្ឋាន',
  'ចិត្តវិទ្យា',
  'មិនមាន',
  'វិស្វករ',
  'គ្រប់គ្រងបណ្តាញផ្គត់ផ្គង់ និងចលនូប្បត្ថម្ភ',
  'រដ្ឋបាលសាធារណៈ',
  'គណនេយ្យ',
  'ធនាគារ និង ហិរញ្ញវត្ថុ',
  'ច្បាប់',
  'គ្រប់គ្រងធនធានមនុស្ស',
  'នីតិសាស្ត្រ',
  'ស្ថិតិ',
  'សិល្បៈសម្តែង',
  'មុខវិជ្ជាវិជ្ជាជីវៈតាមតំបន់',
  // Col F
  'រៀបចំដែនដី និងរដ្ឋបាលដីធ្លី',
  'វេជ្ជសាស្ត្រសត្វ',
  'ទីផ្សារ',
  'គីមីជីវៈ',
  'សង្គមកិច្ចវិទ្យា',
  'សង្គមវិទ្យា',
  'ភាសាបរទេស',
  'វិស្វកម្មសំណង់ស៊ីវិល',
  'គ្រប់គ្រងទេសចរណ៍',
  'ខ្មែរ-សីលធម៌-ពលរដ្ឋ',
  'វិទ្យាសាស្ត្រនយោបាយ',
  'អភិវឌ្ឍកសិកម្ម',
  'ក្សេត្រសាស្ត្រ',
  'បសុវប្បកម្ម',
  'បច្ចេកវិទ្យាកុំព្យូទ័រ',
  'កែច្នៃអាហារ',
  // Col G
  'ការិយាល័យជួរមុខ',
  'បដិសណ្ឋារកិច្ច',
  'មេកាត្រូនិក',
  'មេកានិក',
  'កសិកម្មវៃឆ្លាត',
  'រដ្ឋបាលធុរកិច្ច',
  'លក់រាយ',
  'ដំឡើង និងថែទាំប្រព័ន្ធបណ្តាញកុំព្យូទ័រ',
  'រចនាគេហទំព័រ',
  'សរសេរកម្មវិធីកុំព្យូទ័រ',
  'ដំឡើង និងថែទាំបណ្តាញអគ្គិសនី',
  'អគ្គិសនីថាមពលពន្លឺព្រះអាទិត្យ',
  'ស្វ័យប្រវត្តិកម្ម និងរូបូត',
  'ដំឡើង និងថែទាំបរិក្ខារទូរគមនាគមន៍',
  'សេវាកម្មដំឡើង និងផ្តល់ផលិតផលអេឡិចត្រូនិក',
  'បច្ចេកវិទ្យាបណ្តាញព័ត៌មាន',
  'ការបន្ស៊ីលោហៈ',
  'ផ្សារលោហៈ',
  'ដំឡើង និងជួសជុលយានយន្ត',
  'កែច្នៃអាហារ និងភេសជ្ជៈ',
  'ស្ថាបត្យកម្ម',
  'ការងារវាស់វែង',
  'សំណង់អាគារ',
  'សិល្បៈសូនរូប',
  'សិល្បៈតន្ត្រី',
];

const SPECIALTY_SET = new Set(SLP_SPECIALTIES_1);
const ROLE_SET = new Set(SLP_TEACHER_ROLES);

export type SlpTeacherStatusFilter = 'ALL' | 'ACTIVE';

export interface SlpTeacherExportOptions {
  statusFilter?: SlpTeacherStatusFilter;
}

export interface SlpTeacherBuildResult {
  rows: string[][];
  dataRows: string[][];
  totalTeachers: number;
  activeCount: number;
  inactiveCount: number;
  missingCivilIdCount: number;
  missingGenderCount: number;
  missingDobCount: number;
  missingRoleCount: number;
  missingFrameworkCount: number;
  missingSpecialtyCount: number;
  singleWordNameCount: number;
}

/**
 * Per MoEYS SLP EdTech instruction: 10-digit civil servant ID (អត្តលេខមន្ត្រីរាជការ).
 * Leave blank if not yet known — can be filled later.
 */
export function resolveSlpTeacherId(t: TeacherProfile): string {
  const explicit = (t.civilServantId ?? '').replace(/\s+/g, '').trim();
  if (explicit) return explicit;
  const fallback = (t.teacherId ?? '').replace(/\s+/g, '').trim();
  if (/^\d{10}$/.test(fallback)) return fallback;
  return '';
}

/** Preserve leading 0 on Cambodian phone numbers (e.g. 012345678). */
export function normalizePhoneForSlp(raw: string): string {
  const cleaned = (raw ?? '').replace(/[\s\-().]/g, '').trim();
  if (!cleaned) return '';
  if (/^\d{8,9}$/.test(cleaned) && !cleaned.startsWith('0')) {
    return `0${cleaned}`;
  }
  return cleaned;
}

/** Map internal position / explicit slpRole into exact official បញ្ជីជម្រើស value. */
export function resolveSlpRole(t: TeacherProfile): string {
  const explicit = (t.slpRole ?? '').trim();
  if (explicit) return explicit;
  const pos = (t.position ?? '').trim();
  if (!pos) return '';
  if (ROLE_SET.has(pos)) return pos;
  if (pos.includes('នាយករង') || pos.includes('នាយិការង')) return 'នាយករង';
  if (pos.includes('នាយក') || pos.includes('នាយិកា')) return 'នាយក';
  if (pos.includes('លេខា')) return 'លេខាធិការ';
  if (pos.includes('បណ្ណារក្ស')) return 'បណ្ណារក្ស';
  if (pos.includes('បេឡា')) return 'បេឡា';
  if (pos.includes('គណនេយ្យ')) return 'គណនេយ្យ';
  if (pos.includes('យុវជន')) return 'ទទួលបន្ទុកយុវជន';
  if (pos.includes('បរិវច្ឆការី')) return 'បរិវច្ឆការី';
  if (pos.includes('ឆ្មាំ')) return 'ឆ្មាំ';
  if (pos.includes('កុំព្យូទ័រ')) return 'គ្រូទទួលបន្ទុក បន្ទប់កុំព្យូទ័រ';
  if (pos.includes('បង្រៀន')) return 'បង្រៀនសុទ្ធសាធ';
  return '';
}

/** Map subject / specialization / explicit specialty1 to exact official បញ្ជីជម្រើស value. */
export function resolveSlpSpecialty1(t: TeacherProfile): string {
  const explicit = (t.specialty1 ?? '').trim();
  if (explicit) return explicit;

  const candidates = [t.specialization ?? '', t.subject ?? '']
    .map((s) => s.trim())
    .filter(Boolean);

  for (const raw of candidates) {
    if (SPECIALTY_SET.has(raw)) return raw;
    const low = raw.toLowerCase();

    if (low === 'khmer' || raw.includes('ភាសាខ្មែរ') || raw.includes('អក្សរសាស្ត្រខ្មែរ')) {
      return 'ភាសាខ្មែរ';
    }
    if (raw.includes('តែងសេចក្តី')) return 'តែងសេចក្តី';
    if (low === 'math' || low === 'mathematics' || raw.includes('គណិត')) return 'គណិតវិទ្យា';
    if (low === 'physics' || low === 'physic' || raw.includes('រូបវិទ្យា')) return 'រូបវិទ្យា';
    if (low === 'chemistry' || raw.includes('គីមី')) return 'គីមីវិទ្យា';
    if (low === 'biology' || raw.includes('ជីវ')) return 'ជីវវិទ្យា';
    if (low === 'earth' || raw.includes('ផែនដី')) return 'ផែនដី និងបរិស្ថានវិទ្យា';
    if (low === 'history' || raw.includes('ប្រវត្តិ')) return 'ប្រវត្តិវិទ្យា';
    if (low === 'geography' || raw.includes('ភូមិ')) return 'ភូមិវិទ្យា';
    if (low === 'morals' || low === 'civics' || raw.includes('សីលធម៌') || raw.includes('ពលរដ្ឋ')) {
      return 'សីលធម៌ពលរដ្ឋ';
    }
    if (low === 'ict' || low === 'it' || low.includes('computer') || raw.includes('ព័ត៌មានវិទ្យា')) {
      return 'ព័ត៌មានវិទ្យា';
    }
    if (low === 'home_ec' || raw.includes('គេហ')) return 'គេហវិទ្យា';
    if (low === 'english' || raw.includes('អង់គ្លេស')) return 'អង់គ្លេស';
    if (low === 'french' || raw.includes('បារាំង')) return 'ភាសាបារាំង';
    if (low === 'chinese' || raw.includes('ចិន')) return 'ភាសាចិន';
    if (low === 'art' || raw.includes('សិល្បៈ')) return 'សិល្បៈ';
    if (low === 'pe' || low === 'sports' || raw.includes('កីឡា') || raw.includes('អប់រំកាយ')) {
      return 'អប់រំកាយ';
    }
    if (low === 'agriculture' || raw.includes('កសិកម្ម')) return 'កសិកម្ម';
    if (low === 'economics' || low === 'economy' || raw.includes('សេដ្ឋកិច្ច')) return 'សេដ្ឋកិច្ច';
  }
  return '';
}

function resolveLastAndFirstName(t: TeacherProfile): {
  lastName: string;
  firstName: string;
  isSingleWord: boolean;
} {
  const fam = (t.familyName ?? '').trim();
  const giv = (t.givenName ?? '').trim();
  if (fam && giv) {
    return { lastName: fam, firstName: giv, isSingleWord: false };
  }
  return splitStudentNameForSlp(t.fullName || t.khmerName, t.englishName);
}

/**
 * Build exact 9-column rows conforming strictly to the MoEYS SLP EdTech teacher CSV template.
 * No sample rows ("ឧទាហរណ៍ ១/២") are included in the output.
 */
export function buildSlpEdtechTeacherExport(
  teachers: TeacherProfile[],
  options: SlpTeacherExportOptions = {}
): SlpTeacherBuildResult {
  const { statusFilter = 'ACTIVE' } = options;

  let activeCount = 0;
  let inactiveCount = 0;
  const scoped: TeacherProfile[] = [];

  for (const t of teachers) {
    if (t.status === 'inactive') inactiveCount++;
    else activeCount++;

    if (statusFilter === 'ACTIVE' && t.status === 'inactive') continue;
    scoped.push(t);
  }

  scoped.sort((a, b) => {
    const nCmp = (a.fullName || a.khmerName).localeCompare(b.fullName || b.khmerName, 'km');
    if (nCmp !== 0) return nCmp;
    return a.teacherId.localeCompare(b.teacherId, undefined, { numeric: true });
  });

  let missingCivilIdCount = 0;
  let missingGenderCount = 0;
  let missingDobCount = 0;
  let missingRoleCount = 0;
  let missingFrameworkCount = 0;
  let missingSpecialtyCount = 0;
  let singleWordNameCount = 0;

  const dataRows: string[][] = scoped.map((t) => {
    const civilId = resolveSlpTeacherId(t);
    if (!civilId) missingCivilIdCount++;

    const { lastName, firstName, isSingleWord } = resolveLastAndFirstName(t);
    if (isSingleWord || !firstName) singleWordNameCount++;

    const genderKm = t.gender === 'M' ? 'ប្រុស' : t.gender === 'F' ? 'ស្រី' : '';
    if (!genderKm) missingGenderCount++;

    const dob = formatDobForSlp(t.dob);
    if (!dob) missingDobCount++;

    const phone = normalizePhoneForSlp(t.phone);

    const role = resolveSlpRole(t);
    if (!role) missingRoleCount++;

    const framework = (t.staffFramework ?? '').trim();
    if (!framework) missingFrameworkCount++;

    const specialty1 = resolveSlpSpecialty1(t);
    if (!specialty1) missingSpecialtyCount++;

    return [civilId, lastName, firstName, genderKm, dob, phone, role, framework, specialty1];
  });

  return {
    rows: [[...SLP_TEACHER_HEADERS], ...dataRows],
    dataRows,
    totalTeachers: teachers.length,
    activeCount,
    inactiveCount,
    missingCivilIdCount,
    missingGenderCount,
    missingDobCount,
    missingRoleCount,
    missingFrameworkCount,
    missingSpecialtyCount,
    singleWordNameCount,
  };
}

/**
 * Build a 3-sheet Excel workbook mirroring the official MoEYS SLP EdTech teacher template:
 *   1. គំរូទិន្នន័យគ្រូ (ready-to-upload 9-column header + rows)
 *   2. បញ្ជីជម្រើស (official dropdown option lists for Gender, Role, Staff framework, Specialty 1)
 *   3. សេចក្ដីណែនាំ (concise Khmer instructions)
 */
export function buildSlpTeacherWorkbookSheets(
  result: SlpTeacherBuildResult
): Array<{ name: string; rows: string[][] }> {
  const maxOptRows = Math.max(
    SLP_TEACHER_GENDERS.length,
    SLP_TEACHER_ROLES.length,
    SLP_STAFF_FRAMEWORKS.length,
    SLP_SPECIALTIES_1.length
  );
  const optionsRows: string[][] = [['ភេទ', 'មុខតំណែង', 'ក្របខ័ណ្ឌ', 'ឯកទេសទី១']];
  for (let i = 0; i < maxOptRows; i++) {
    optionsRows.push([
      SLP_TEACHER_GENDERS[i] ?? '',
      SLP_TEACHER_ROLES[i] ?? '',
      SLP_STAFF_FRAMEWORKS[i] ?? '',
      SLP_SPECIALTIES_1[i] ?? '',
    ]);
  }

  const instructionsRows: string[][] = [
    ['សេចក្ដីណែនាំអំពីការបំពេញទិន្នន័យគ្រូ (MoEYS SLP EdTech)'],
    [''],
    ['១. ម្នាក់មួយជួរ។ ជួរឧទាហរណ៍ត្រូវបានដកចេញរួចហើយ។'],
    ['២. ជួរឈរ * ត្រូវបំពេញ៖ នាមត្រកូល · នាមខ្លួន · ភេទ · ក្របខ័ណ្ឌ។'],
    ['៣. ថ្ងៃខែឆ្នាំ៖ ថ្ងៃ/ខែ/ឆ្នាំ (12/05/1985)។ ជម្រើស៖ ចម្លងពីសន្លឹក «បញ្ជីជម្រើស»។'],
    ['៤. អត្តលេខមន្ត្រីរាជការ៖ លេខ ១០ ខ្ទង់។ មិនទាន់ដឹង? ទុកទទេ — បញ្ចូលពេលក្រោយបាន។'],
    [''],
    ['ជួរឈរ', 'ចាំបាច់', 'របៀបសរសេរ', 'ឧទាហរណ៍'],
    ['អត្តលេខមន្ត្រីរាជការ (Teacher ID)', 'ស្រេចចិត្ត', 'លេខ ១០ ខ្ទង់', '1680800609'],
    ['នាមត្រកូល (Last name) *', 'ចាំបាច់', '', 'សុខ'],
    ['នាមខ្លួន (First name) *', 'ចាំបាច់', '', 'វណ្ណា'],
    ['ភេទ (Gender) *', 'ចាំបាច់', 'មួយក្នុងចំណោម៖ ប្រុស · ស្រី', 'ប្រុស'],
    ['ថ្ងៃ/ខែ/ឆ្នាំ កំណើត (Date of birth)', 'ស្រេចចិត្ត', 'ថ្ងៃ/ខែ/ឆ្នាំ ឧ. 15/03/2012', '12/05/1985'],
    ['លេខទូរស័ព្ទ (Phone number)', 'ស្រេចចិត្ត', 'រក្សាលេខ 0 ខាងមុខ', '012345678'],
    ['មុខតំណែង (Role)', 'ស្រេចចិត្ត', 'ជ្រើសពីសន្លឹក «បញ្ជីជម្រើស»', 'បង្រៀនសុទ្ធសាធ'],
    ['ក្របខ័ណ្ឌ (Staff framework) *', 'ចាំបាច់', 'ជ្រើសពីសន្លឹក «បញ្ជីជម្រើស»', 'គ្រូកម្រិតមូលដ្ឋាន'],
    ['ឯកទេសទី១ (Specialty 1)', 'ស្រេចចិត្ត', 'ជ្រើសពីសន្លឹក «បញ្ជីជម្រើស»', 'ភាសាខ្មែរ'],
  ];

  return [
    { name: 'គំរូទិន្នន័យគ្រូ', rows: result.rows },
    { name: 'បញ្ជីជម្រើស', rows: optionsRows },
    { name: 'សេចក្ដីណែនាំ', rows: instructionsRows },
  ];
}
