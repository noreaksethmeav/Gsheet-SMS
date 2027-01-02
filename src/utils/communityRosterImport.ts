import type { SchoolClass, SchoolDatabase, Student, TeacherProfile } from '../types/school';
import {
  OFFICIAL_HOMEROOM_ASSIGNMENTS,
  enforceOneToOneHomeroom,
  normalizeKhmerTeacherName,
  syncClassesHomeroomFromTeachers,
} from './homeroomAssignments';
import { extractGradeFromClassCode } from './sheetsApi';

export interface CommunityRosterParseResult {
  classCode: string;
  grade: number;
  homeroomTeacherNameKm: string;
  footerHomeroomTeacherNote?: string;
  students: Student[];
  maleCount: number;
  femaleCount: number;
}

export interface StudentCodeSequence {
  prefix: string;
  padLength: number;
  lastNumber: number;
}

const TEMP_CLASS_CODE_ID_RE = /^(7|8|9|10|11|12)[A-Z](?:\(CL\d+\))?-\d{1,4}$/i;
const DEFAULT_STUDENT_PREFIX = 'CTCTK';
const DEFAULT_STUDENT_PAD = 6;

export function isTempClassCodeId(studentId: string): boolean {
  const clean = String(studentId ?? '').trim().toUpperCase();
  return TEMP_CLASS_CODE_ID_RE.test(clean) || /^CLS-\d+$/i.test(clean);
}

/**
 * Detects the dominant StudentCode pattern (e.g. CTCTK001632 -> prefix='CTCTK', pad=6, last=1632)
 * while ignoring temporary class-prefixed codes like 7A-001 / 8A-001 / 9A-001.
 */
export function detectStudentCodeSequence(students: Student[]): StudentCodeSequence {
  const buckets = new Map<string, { prefix: string; padLength: number; count: number; maxNum: number }>();

  for (const st of students) {
    const id = String(st.studentId ?? '').trim().toUpperCase();
    if (!id || isTempClassCodeId(id)) continue;
    const match = id.match(/^([A-Z_-]*[A-Z])(\d+)$/);
    if (!match) continue;
    const prefix = match[1];
    const numStr = match[2];
    const num = Number(numStr);
    if (!Number.isFinite(num) || num <= 0) continue;

    const key = `${prefix}|${numStr.length}`;
    const prev = buckets.get(key);
    if (prev) {
      prev.count++;
      if (num > prev.maxNum) prev.maxNum = num;
    } else {
      buckets.set(key, { prefix, padLength: numStr.length, count: 1, maxNum: num });
    }
  }

  let best: { prefix: string; padLength: number; count: number; maxNum: number } | null = null;
  for (const b of buckets.values()) {
    if (
      !best ||
      b.count > best.count ||
      (b.count === best.count && b.prefix === DEFAULT_STUDENT_PREFIX)
    ) {
      best = b;
    }
  }

  if (!best) {
    return { prefix: DEFAULT_STUDENT_PREFIX, padLength: DEFAULT_STUDENT_PAD, lastNumber: 0 };
  }

  return {
    prefix: best.prefix,
    padLength: Math.max(best.padLength, DEFAULT_STUDENT_PAD),
    lastNumber: best.maxNum,
  };
}

export function formatSequentialStudentCode(seq: StudentCodeSequence, num: number): string {
  return `${seq.prefix}${String(num).padStart(seq.padLength, '0')}`;
}

const KHMER_DIGITS: Record<string, string> = {
  '០': '0',
  '១': '1',
  '២': '2',
  '៣': '3',
  '៤': '4',
  '៥': '5',
  '៦': '6',
  '៧': '7',
  '៨': '8',
  '៩': '9',
};

function khmerToAsciiDigits(raw: string): string {
  return String(raw ?? '').replace(/[០-៩]/g, (ch) => KHMER_DIGITS[ch] ?? ch);
}

function cleanText(raw: string | undefined): string {
  return String(raw ?? '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanPhone(raw: string | undefined): string {
  const digits = cleanText(raw).replace(/[^\d]/g, '');
  if (digits.length >= 8 && digits.startsWith('0')) return digits;
  return '';
}

function extractClassCodeFromText(raw: string): string {
  const ascii = khmerToAsciiDigits(cleanText(raw)).toUpperCase();
  const match = ascii.match(/(?:ទី|ថ្នាក់|CLASS)?\s*(7|8|9|10|11|12)\s*([A-Z](?:\(CL\d+\))?)/);
  if (!match) return '';
  return `${match[1]}${match[2]}`;
}

function normalizeGender(raw: string | undefined): 'M' | 'F' {
  const g = cleanText(raw).toUpperCase();
  if (g === 'ស' || g === 'ស្រី' || g === 'F' || g === 'FEMALE') return 'F';
  return 'M';
}

function extractHomeroomTeacherFromFooter(rows: string[][]): string {
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r) continue;
    const hrColIdx = r.findIndex((cell) => cleanText(cell).includes('គ្រូបន្ទុកថ្នាក់'));
    if (hrColIdx < 0) continue;
    for (let j = i + 1; j < Math.min(rows.length, i + 6); j++) {
      const candidate = cleanText(rows[j]?.[hrColIdx]);
      if (
        candidate &&
        !candidate.includes('នាយក') &&
        !candidate.includes('ត្រាំខ្នារ') &&
        !candidate.includes('ថ្ងៃទី')
      ) {
        return candidate;
      }
    }
  }
  return '';
}

/**
 * Detects whether parsed CSV rows match the MoEYS community class roster layout
 * (e.g. "បញ្ជីរានាមសិស្សថ្នាក់សហគមន៍ ទី៧A" + "ល.រ, គោត្តនាម និងនាម, ភេទ, ...").
 */
export function isCommunityRosterCsv(rows: string[][]): boolean {
  const topSample = rows
    .slice(0, 10)
    .map((r) => (r ?? []).map(cleanText).join(' '))
    .join(' ');
  return (
    topSample.includes('គោត្តនាម និងនាម') ||
    topSample.includes('បញ្ជីរានាមសិស្ស') ||
    topSample.includes('បញ្ជីរាយនាមសិស្ស')
  );
}

/**
 * Parses a MoEYS community class roster CSV (7A, 8A, 9A, etc.) into Student records
 * plus the extracted classCode and footer homeroom teacher name.
 */
export function parseCommunityRosterCsv(
  rows: string[][],
  fallbackClassCode = ''
): CommunityRosterParseResult | null {
  if (!isCommunityRosterCsv(rows)) return null;

  let detectedClassCode = '';
  let headerRowIdx = -1;

  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const rowText = (rows[i] ?? []).map(cleanText).join(' ');
    if (!detectedClassCode) {
      const cc = extractClassCodeFromText(rowText);
      if (cc) detectedClassCode = cc;
    }
    if (rowText.includes('គោត្តនាម និងនាម') || (rowText.includes('ល.រ') && rowText.includes('ភេទ'))) {
      headerRowIdx = i;
      break;
    }
  }

  if (headerRowIdx < 0) return null;

  const classCode = (detectedClassCode || fallbackClassCode || '').trim().toUpperCase();
  const grade = extractGradeFromClassCode(classCode) || 7;
  const header = (rows[headerRowIdx] ?? []).map(cleanText);

  const findCol = (predicate: (h: string) => boolean, fallback: number): number => {
    const idx = header.findIndex(predicate);
    return idx >= 0 ? idx : fallback;
  };

  const colNo = findCol((h) => h.includes('ល.រ'), 0);
  const colName = findCol((h) => h.includes('គោត្តនាម') || h.includes('ឈ្មោះសិស្ស'), 1);
  const colGender = findCol((h) => h.includes('ភេទ'), 2);
  const colLatin = findCol((h) => h.includes('ឡាតាំង'), 3);
  const colDob = findCol((h) => h.includes('ថ្ងៃខែឆ្នាំកំណើត'), 4);
  const colStudentPhone = findCol((h) => h.includes('លេខតេឡេក្រាម') || h.includes('លេខទូរស័ព្ទ'), 6);
  const colFather = findCol((h) => h.includes('ឈ្មោះឪពុក'), 9);
  const colFatherPhone = colFather + 1;
  const colMother = findCol((h) => h.includes('ឈ្មោះម្តាយ') || h.includes('ឈ្មោះម្ដាយ'), 11);
  const colMotherPhone = colMother + 1;

  const students: Student[] = [];
  let seq = 0;
  let maleCount = 0;
  let femaleCount = 0;

  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r) continue;
    const rawNo = khmerToAsciiDigits(cleanText(r[colNo]));
    if (!/^\d+$/.test(rawNo)) continue;

    const khmerName = cleanText(r[colName]);
    if (!khmerName) continue;

    seq++;
    const num = Number(rawNo) || seq;
    const gender = normalizeGender(r[colGender]);
    if (gender === 'F') femaleCount++;
    else maleCount++;

    const englishName = cleanText(r[colLatin]);
    const dob = cleanText(r[colDob]);
    const fatherName = cleanText(r[colFather]);
    const motherName = cleanText(r[colMother]);
    const fatherPhone = cleanPhone(r[colFatherPhone]);
    const motherPhone = cleanPhone(r[colMotherPhone]);
    const studentPhone = cleanPhone(r[colStudentPhone]);

    const guardianName = fatherName || motherName;
    const guardianPhone = fatherPhone || motherPhone || studentPhone;

    students.push({
      studentId: `${classCode || 'CLS'}-${String(num).padStart(3, '0')}`,
      khmerName,
      englishName,
      gender,
      dob,
      grade,
      classCode: classCode || '7A',
      guardianName,
      guardianPhone,
      status: 'ACTIVE',
      phone: guardianPhone,
    });
  }

  if (students.length === 0) return null;

  const officialHr = OFFICIAL_HOMEROOM_ASSIGNMENTS.find(
    (a) => a.classCode.toUpperCase() === classCode
  )?.teacherNameKm;
  const footerTeacher = extractHomeroomTeacherFromFooter(rows);

  return {
    classCode: classCode || '7A',
    grade,
    homeroomTeacherNameKm: footerTeacher || officialHr || '',
    students,
    maleCount,
    femaleCount,
  };
}

/**
 * Exact 45 students from the attached Class 7A community roster CSV (2026-2027).
 * Tuple: [studentId, khmerName, englishName, gender, dob, guardianName, guardianPhone]
 * Note: The CSV footer text says "៤៤ នាក់ (ស្រី ២៦)", but there are 45 numbered rows
 * (18 Male, 27 Female). All 45 rows have a valid numeric contact phone number.
 */
const CLASS_7A_ROWS: Array<
  [string, string, string, 'M' | 'F', string, string, string]
> = [
  ['7A-001', 'គង់ ប្រាក់ថាន់ណា', '', 'M', '10/9/2014', 'គង់ វិចិត្រ', '0976880009'],
  ['7A-002', 'គីមថននាង ឧត្តម', '', 'M', '5/16/2014', 'សួន ចាន់ថន', '015995366'],
  ['7A-003', 'គួន ម៉ីអ៊ី', '', 'F', '1/9/2016', 'ចេង វុទ្ធី', '012390009'],
  ['7A-004', 'ង៉ែត លីហាក់', '', 'M', '10/28/2014', 'ស៊ិន ហ៊ុល', '085944400'],
  ['7A-005', 'ជា តុលា', '', 'M', '10/1/2015', 'ឡៅ សុខជា', '016982026'],
  ['7A-006', 'ជឿន ឈៀវអ៊ី', '', 'F', '12/25/2015', 'វ៉ែន វណ្ណៈ', '0976696005'],
  ['7A-007', 'ជឿន ម៉ីអ៊ី', '', 'F', '2/6/2015', 'វ៉ែន សុផល', '077609306'],
  ['7A-008', 'ញឿន លាងសេង', '', 'M', '3/2/2015', 'ភួង ភត្រ្តា', '095373747'],
  ['7A-009', 'ឌឿន សៀវលី', '', 'F', '7/25/2014', 'សុខ រ័ត្ន', '010898001'],
  ['7A-010', 'ណុប ច័ន្ទជីវ៉ា', '', 'M', '1/11/2016', 'ចិន សារ៉េម', '016654944'],
  ['7A-011', 'តារា សុជាតា', '', 'F', '5/30/2015', 'ឃុំ តារា', '012541371'],
  ['7A-012', 'តាំង ម៉េងធី', '', 'M', '4/25/2013', 'ហ៊ុយ សូយទ្រី', '081669000'],
  ['7A-013', 'ទឹម មេសា', '', 'M', '4/15/2015', 'ទិត ទូច', '092858405'],
  ['7A-014', 'ធួក ស្រីនីត', '', 'F', '6/29/2014', 'ធុយ ទិតធិន', '0966300206'],
  ['7A-015', 'ប៉េង ហេងលាភ', '', 'M', '4/1/2015', 'យ៉ាង ប៊ី', '081383008'],
  ['7A-016', 'បូរ យូប៊ី', '', 'F', '1/30/2015', 'បូរ បុង', '010615126'],
  ['7A-017', 'ប្រាក់ សៀកមី', '', 'F', '5/7/2015', 'ប្រាក់ សុខធី', '010494705'],
  ['7A-018', 'ផន សិរីបញ្ញាសុជាតា', '', 'F', '12/23/2014', 'ទេព សិលា', '098528885'],
  ['7A-019', 'ផន ស្រីល័ក្ខ', '', 'F', '3/10/2015', 'ទេព ភក្តី', '093425599'],
  ['7A-020', 'ផៃ ប៊ុនណា', '', 'M', '8/16/2014', 'ស៊ិន ទូច', '098906499'],
  ['7A-021', 'ពិសិដ្ឋ ណូរី', '', 'M', '4/9/2014', 'គុំ ពិសិដ្ឋ', '086516181'],
  ['7A-022', 'ពុំថៃ ចំរុង', '', 'M', '7/20/2015', 'តាង ចំរើន', '0319999354'],
  ['7A-023', 'ម៉ៃ ដេម៉ា', '', 'F', '12/25/2014', 'ម៉ន ភិរុណ', '069274849'],
  ['7A-024', 'ម៉ៅ មុនិរត្ត', '', 'F', '6/11/2015', 'ម៉ៅ មាន', '086617748'],
  ['7A-025', 'រ៉ូន លីហ្សា', '', 'F', '5/6/2014', 'សែម ធី', '015474773'],
  ['7A-026', 'លី ម៉ីអ៊ី', '', 'F', '12/30/2014', 'ប្រាក់ ប៊ុនថេង', '012654442'],
  ['7A-027', 'លីវ យី', '', 'F', '12/8/2014', 'លីវ វណ្ឌូ', '015900784'],
  ['7A-028', 'លឹម ម៉ីអ៊ី', '', 'F', '1/3/2015', 'លឹម ម៉ារិទ្ធ', '015202061'],
  ['7A-029', 'លេង ឈូរ៉ាឈីត', '', 'M', '2/15/2015', 'អៀម វុទ្ធី', '010230444'],
  ['7A-030', 'វឿន សុម៉ារី', '', 'F', '4/2/2015', 'សិត វ៉េត', '0967300015'],
  ['7A-031', 'សម្បត្តិ សិរីរមនា', '', 'F', '2/12/2015', 'ភួង សម្បត្តិ', '0972922168'],
  ['7A-032', 'ស៊ីម គីមឆៃលីហួរ', '', 'M', '10/16/2015', 'សុត សុភា', '0968827676'],
  ['7A-033', 'សាត សូនីកា', '', 'F', '6/13/2016', 'សាត ណាង', '093365506'],
  ['7A-034', 'សាយ ច័ន្ទសុជាតា', '', 'F', '5/24/2015', 'សា សុខចែម', '0973644498'],
  ['7A-035', 'សាំង ម៉េងឈៀង', '', 'M', '6/13/2014', 'សាំង ណារិទ្ធ', '081680009'],
  ['7A-036', 'សុខ ម៉ីអ៊ី', '', 'F', '9/7/2014', 'ហៀង សុភ័ក្រ', '0963334912'],
  ['7A-037', 'សុភា គីមឡេង', '', 'F', '5/1/2014', 'ង៉ែត សុភា', '0979650333'],
  ['7A-038', 'សឿងចាន់ សៀវជីង', '', 'F', '1/16/2015', 'សឿង ចាន់ត្រា', '0888650651'],
  ['7A-039', 'សេង គីំមយាន', '', 'M', '12/15/2014', 'សេង តុលា', '081684097'],
  ['7A-040', 'សោភ័ណ្ឌ រ័ត្ននីកា', '', 'F', '11/24/2014', 'ឆែ សុធារ័ត្ន', '081642511'],
  ['7A-041', 'សៅ សុចិត្រា', '', 'M', '6/13/2015', 'កូយ វាសនា', '016665115'],
  ['7A-042', 'ស្រេង សៀកឡេង', '', 'M', '1/17/2014', 'សុខ ស្រស់', '012855541'],
  ['7A-043', 'ហេឡែន គីមជីង', '', 'F', '2/29/2016', 'ឡាត់ ហេឡែន', '086235759'],
  ['7A-044', 'អាំង វួចនី', '', 'F', '11/24/2014', 'បួយ ចក់', '010498739'],
  ['7A-045', 'អួក ឡៃហៀង', '', 'F', '1/27/2015', 'ឃុត សំបូរ', '012727462'],
];

export const OFFICIAL_CLASS_7A_ROSTER: CommunityRosterParseResult = {
  classCode: '7A',
  grade: 7,
  homeroomTeacherNameKm: 'មួង ថៃ',
  maleCount: CLASS_7A_ROWS.filter((r) => r[3] === 'M').length,
  femaleCount: CLASS_7A_ROWS.filter((r) => r[3] === 'F').length,
  students: CLASS_7A_ROWS.map(
    ([, khmerName, englishName, gender, dob, guardianName, guardianPhone], idx) => ({
      studentId: `CTCTK${String(1633 + idx).padStart(6, '0')}`,
      khmerName,
      englishName,
      gender,
      dob,
      grade: 7,
      classCode: '7A',
      guardianName,
      guardianPhone,
      status: 'ACTIVE',
      phone: guardianPhone,
    })
  ),
};

/**
 * Exact 40 students from the attached Class 8A Google Sheets HTML export (2026-2027).
 * Note: The HTML footer lists "យូ ស្រីនិច្ច", who is assigned 7E in the official 1-to-1
 * teaching-duty CSV; OFFICIAL_HOMEROOM_ASSIGNMENTS assigns 8A to "បូ សម្បត្តិ".
 */
const CLASS_8A_ROWS: Array<
  [string, string, string, 'M' | 'F', string, string, string]
> = [
  ['8A-001', 'ខុន សក្កដា', '', 'M', '9/30/2013', 'អាំ រ៉ាដូ', '092779089'],
  ['8A-002', 'គីម ពធ្ធិរុង', '', 'M', '8/14/2013', 'កឹម ចំរើន', '060243333'],
  ['8A-003', 'ឃុត ម៉ីលឹ', '', 'F', '2/15/2014', 'ឃុត ដា', '017511194'],
  ['8A-004', 'ងួន ម៉េងហួត', '', 'M', '7/22/2012', 'ប្រាក់ សូផាត', '086868211'],
  ['8A-005', 'ជា សុធារី', '', 'F', '11/1/2012', 'ជា សុគន្ធ', '012841718'],
  ['8A-006', 'ជាម៉ៅ សុភក្តិកណ្ណិកា', '', 'F', '11/11/2013', 'អ៊ឹម សុភក្តី', '093939597'],
  ['8A-007', 'ជីវ ម៉េងសួង', '', 'M', '4/9/2012', 'ឆែ សុខអាន', '092912126'],
  ['8A-008', 'ជុន ជូអ៊ី', '', 'F', '10/21/2013', 'ជុន សុខលីន', '0962003113'],
  ['8A-009', 'ឈិន ម៉េងហុង', '', 'F', '3/15/2012', 'ជឿង សំអុល', '0972657765'],
  ['8A-010', 'ណាត ម៉ារីន', '', 'F', '4/17/2013', 'ណាត សៀងអូន', '093332007'],
  ['8A-011', 'តែ ប៉េងឈាង', '', 'M', '12/15/2014', 'តែ សារីម', '012494174'],
  ['8A-012', 'ថុន សិរីវឌ្ឍនៈ', '', 'M', '8/16/2013', 'សូ ផាន់ណា', '015292961'],
  ['8A-013', 'ថូ មុន្នីនាថ', '', 'F', '4/14/2013', 'ពេជ្រ ថូ', '010381333'],
  ['8A-014', 'ទាវ អាជ្ញា', '', 'F', '1/1/2014', 'ទាវ ច័ន្ទរិទ្ធី', '085221296'],
  ['8A-015', 'ទ្រី ម៉េងហុង', '', 'M', '2/19/2014', 'ឈឹម ទ្រី', '016446914'],
  ['8A-016', 'នាង ជាលីកា', '', 'F', '4/7/2014', 'ហ៊ុន សុខុន្នី', '0318888831'],
  ['8A-017', 'នាង ហ្គិចហ័រ', '', 'F', '1/29/2013', 'ហ៊ុន កុម្ភៈ', '086666605'],
  ['8A-018', 'ប៉ិច គឹមលី', '', 'F', '1/9/2013', 'ទូច រិទ្ធី', '016294936'],
  ['8A-019', 'ផេង ច័ន្ទរិទ្ធស័ក្ត', '', 'M', '4/15/2013', 'ផេង ណុប', '016576525'],
  ['8A-020', 'ភុន ថានីន', '', 'F', '6/7/2014', 'ភួង ភុន', '0887462451'],
  ['8A-021', 'ភឿង ឧត្តមបញ្ញា', '', 'M', '10/28/2013', 'យិន សេងដុង', '081891035'],
  ['8A-022', 'ម៉ាង សុមាលីសា', '', 'F', '1/10/2013', 'ម៉ាង ចយ', '070284500'],
  ['8A-023', 'ម៉ារ៉ា ប៊ុណ្ណា', '', 'M', '4/6/2014', 'ទូច បូរ៉ែន', '0886735112'],
  ['8A-024', 'រិទ្ធី លីហួ', '', 'M', '7/13/2014', 'ញឹម រិទ្ធី', '070494645'],
  ['8A-025', 'រិន សុថារ៉ាក់', '', 'M', '3/17/2013', 'ឈឿម ណារិន', '092492302'],
  ['8A-026', 'លី សុនីកា', '', 'F', '4/22/2014', 'ទូច សុខហេង', '012221312'],
  ['8A-027', 'វាសនា ច័ន្ទត្រា', '', 'M', '12/16/2013', 'បាន វាសនា', '086283080'],
  ['8A-028', 'សន ចន្ទសោភ័ណ', '', 'M', '7/13/2012', 'នុត សន', '070867698'],
  ['8A-029', 'សម្បត្តិ លីណាដារានី', '', 'F', '2/24/2013', 'អ៊ុំ សម្បត្តិ', '077648388'],
  ['8A-030', 'ស៊ីណាត លក្ម្ស៊ីន', '', 'F', '1/8/2013', 'ឆឹងសាន ចិត្តឬទ្ធិពល', '070708985'],
  ['8A-031', 'សុងសាន គីមហេង', '', 'M', '5/21/2014', 'នាក់ សំអាត', '070918291'],
  ['8A-032', 'សុខ ដារ៉ូ', '', 'M', '10/29/2013', 'ហៀន ចំរើន', '0965522021'],
  ['8A-033', 'សុខឃី រតនមុនី', '', 'M', '6/9/2013', 'ខេង សុខឃី', '0888383389'],
  ['8A-034', 'ស្រ៊ លីយ៉ា', '', 'F', '6/8/2013', 'ស្រ៊ ថុល', '0966856464'],
  ['8A-035', 'ហាន សារាំងហេ', '', 'M', '12/31/2014', 'អ៊ូ រីម', '0715858333'],
  ['8A-036', 'ហេង ម៉ារ៉ា', '', 'F', '3/6/2013', 'ហេង ហុក', '0965999985'],
  ['8A-037', 'ហេង លីជីង', '', 'F', '9/6/2013', 'កេង សុខហេង', '010353412'],
  ['8A-038', 'ឡៃ សុឈុនលី', '', 'M', '11/23/2013', 'ឡៃ ស៊ុនស៊ីរ៉ា', '0713353438'],
  ['8A-039', 'អាន ប៊ុនហេង', '', 'M', '3/3/2013', 'អូន សុវណ្ណថា', '0979422211'],
  ['8A-040', 'អាន សុវត្ថិយា', '', 'F', '12/14/2013', 'ម៉ិច ឆៃហេង', '012725675'],
];

export const OFFICIAL_CLASS_8A_ROSTER: CommunityRosterParseResult = {
  classCode: '8A',
  grade: 8,
  homeroomTeacherNameKm: 'បូ សម្បត្តិ',
  footerHomeroomTeacherNote: 'HTML footer lists យូ ស្រីនិច្ច (currently 7E in 1-to-1 registry)',
  maleCount: CLASS_8A_ROWS.filter((r) => r[3] === 'M').length,
  femaleCount: CLASS_8A_ROWS.filter((r) => r[3] === 'F').length,
  students: CLASS_8A_ROWS.map(
    ([, khmerName, englishName, gender, dob, guardianName, guardianPhone], idx) => ({
      studentId: `CTCTK${String(1678 + idx).padStart(6, '0')}`,
      khmerName,
      englishName,
      gender,
      dob,
      grade: 8,
      classCode: '8A',
      guardianName,
      guardianPhone,
      status: 'ACTIVE',
      phone: guardianPhone,
    })
  ),
};

/**
 * Exact 39 students from the attached Class 9A Google Sheets HTML export (2026-2027).
 * Note: The HTML footer lists "លុយ សុភា", who is assigned 7C in the official 1-to-1
 * teaching-duty CSV; OFFICIAL_HOMEROOM_ASSIGNMENTS assigns 9A to "តាង ចន្នី".
 */
const CLASS_9A_ROWS: Array<
  [string, string, string, 'M' | 'F', string, string, string]
> = [
  ['9A-001', 'កែវ ដាលីន', '', 'F', '9/12/2013', 'សួង ដារ៉ាត់', '069754267'],
  ['9A-002', 'គឹម វត្ថា', '', 'M', '8/17/2011', 'ងៅ តឿន', '088677587'],
  ['9A-003', 'គួន ទេពី', '', 'F', '5/1/2013', 'ចេង សុខគា', '012676773'],
  ['9A-004', 'គួន ម៉ីលីង', '', 'F', '3/28/2014', 'ចេង វុទ្ធី', '012390009'],
  ['9A-005', 'ឆុំ ម៉ាណា', '', 'F', '2/11/2013', 'សួស ប៉េង', '070795964'],
  ['9A-006', 'ឆែម សុនីតា', '', 'F', '3/28/2012', 'សែម ពិសិត', '0978725126'],
  ['9A-007', 'ឆៃ ប៊ុនរីម', '', 'M', '9/30/2011', 'កង សុខន', '0965000815'],
  ['9A-008', 'ញិន កែវធីតា', '', 'F', '5/29/2013', 'ញន ភឿក', '0962445480'],
  ['9A-009', 'ណន គីមឡុង', '', 'M', '11/7/2012', 'នឹម ចិត្ត', '0966321007'],
  ['9A-010', 'តូម៉ា នាថមុន្នី', '', 'F', '7/2/2011', 'ហៃ តូម៉ា', '067500007'],
  ['9A-011', 'ថេង រ៉ូហ្សា', '', 'F', '5/10/2009', 'ធីន ថេង', '016989628'],
  ['9A-012', 'ធី ឈីងអ៊ីង', '', 'F', '4/11/2012', 'ធឿន វុទ្ធី', '0973414809'],
  ['9A-013', 'ធី ស្រីពេជ្រ', '', 'F', '7/9/2012', 'ធូ សុខុម', '0962861657'],
  ['9A-014', 'នាង កនិកា', '', 'F', '3/21/2012', 'នាង មករា', '012983491'],
  ['9A-015', 'និនងឹម បញ្ញា', '', 'M', '4/19/2013', 'និន បូរ៉ា', '015222204'],
  ['9A-016', 'នី លីហៀង', '', 'M', '10/29/2012', 'សឿង ណាត', '010223679'],
  ['9A-017', 'នឿន រតនៈវិសាល', '', 'M', '1/14/2013', 'ឃួន ណេន', '081644435'],
  ['9A-018', 'បូ សុវណ្ណា', '', 'F', '5/19/2012', 'ស៊ែម ច័ន្ទស៊ុន', '0969498222'],
  ['9A-019', 'ផន សុខរក្សាសុម៉ាលីយ៉ា', '', 'F', '12/11/2012', 'ទេព សិលា', '098528885'],
  ['9A-020', 'ម៉ុន ម៉ាលីណា', '', 'F', '29/02/2013', 'ម៉ៃ សុភារិទ្ធ', '081654002'],
  ['9A-021', 'មឿនប៉ាង យ៉េស៊ីង', '', 'M', '1/11/2012', 'ផៃ សុងហៀហ', '0966633114'],
  ['9A-022', 'រិន ឋារ័ត្ថ', '', 'M', '4/20/2009', 'ឈឿម ណារិន', '092492302'],
  ['9A-023', 'លី សុខអាន', '', 'M', '10/25/2012', 'លី សុខ', '077909768'],
  ['9A-024', 'លៀង ម៉េងហុង', '', 'M', '11/13/2012', 'លៀង ឈុនឡេង', '0967245463'],
  ['9A-025', 'វណ្ណា រ៉ានុ', '', 'M', '2/1/2012', 'អ៊ុម វណ្ណា', '069933698'],
  ['9A-026', 'វិន ច័ន្ទបុប្ផា', '', 'F', '6/24/2013', 'អ៊ុត ច័ន្ទតារា', '012941972'],
  ['9A-027', 'ស៊ីម សិរីវឌ្ឍនៈ', '', 'M', '4/11/2012', 'សំ សុខាន់', '081682658'],
  ['9A-028', 'សាយ គីមហ័រ', '', 'M', '12/6/2012', 'សា សុខចែម', '0973644498'],
  ['9A-029', 'សុង សិទ្ធិរចនាថ្ថ', '', 'F', '8/8/2012', 'មាស សិទ្ធ', '015600241'],
  ['9A-030', 'សូរចាន់នី ស៊ូស្សាយ', '', 'F', '5/30/2013', 'សូរ វណ្ណៈ', '010902279'],
  ['9A-031', 'សឿ សកល', '', 'M', '12/6/2012', 'អ៊ុក បុល', '010351573'],
  ['9A-032', 'សេង លីសា', '', 'F', '10/16/2012', 'សែម វាសនា', '015707332'],
  ['9A-033', 'សេងពៅ ដារាមង្គល', '', 'M', '3/20/2012', 'ប៉ូច លាងពៅ', '011466492'],
  ['9A-034', 'ហុង ឈាងឡុង', '', 'M', '6/25/2013', 'ហុង ឡាថេង', '016590029'],
  ['9A-035', 'ហួត ជីហ៊័ង', '', 'F', '12/13/2012', 'ឈន ហួត', '011669601'],
  ['9A-036', 'ហេង នាគ', '', 'M', '4/29/2012', 'ហេង ស៊ីណា', '081556661'],
  ['9A-037', 'ឡាត សុខណាល់', '', 'M', '11/15/2013', 'ស៊ឹង ណេត', '092766447'],
  ['9A-038', 'ឡុង ចាន់ទេវី', '', 'F', '12/3/2012', 'ម៉ើក ម៉ៅ', '093394047'],
  ['9A-039', 'ឡេង សុផាឡែន', '', 'F', '10/25/2013', 'ឡេង ប៊ុនឡាយ', '087581781'],
];

export const OFFICIAL_CLASS_9A_ROSTER: CommunityRosterParseResult = {
  classCode: '9A',
  grade: 9,
  homeroomTeacherNameKm: 'តាង ចន្នី',
  footerHomeroomTeacherNote: 'HTML footer lists លុយ សុភា (currently 7C in 1-to-1 registry)',
  maleCount: CLASS_9A_ROWS.filter((r) => r[3] === 'M').length,
  femaleCount: CLASS_9A_ROWS.filter((r) => r[3] === 'F').length,
  students: CLASS_9A_ROWS.map(
    ([, khmerName, englishName, gender, dob, guardianName, guardianPhone], idx) => ({
      studentId: `CTCTK${String(1718 + idx).padStart(6, '0')}`,
      khmerName,
      englishName,
      gender,
      dob,
      grade: 9,
      classCode: '9A',
      guardianName,
      guardianPhone,
      status: 'ACTIVE',
      phone: guardianPhone,
    })
  ),
};

export const OFFICIAL_COMMUNITY_ROSTERS: CommunityRosterParseResult[] = [
  OFFICIAL_CLASS_7A_ROSTER,
  OFFICIAL_CLASS_8A_ROSTER,
  OFFICIAL_CLASS_9A_ROSTER,
];

function findTeacherByNameKm(nameKm: string, teachers: TeacherProfile[]): TeacherProfile | null {
  const target = normalizeKhmerTeacherName(nameKm);
  if (!target) return null;
  const exact = teachers.find((t) =>
    [t.fullName, t.khmerName, `${t.familyName ?? ''} ${t.givenName ?? ''}`]
      .map(normalizeKhmerTeacherName)
      .includes(target)
  );
  if (exact) return exact;
  const compact = target.replace(/\s+/g, '');
  return (
    teachers.find((t) =>
      [t.fullName, t.khmerName, `${t.familyName ?? ''} ${t.givenName ?? ''}`]
        .map((c) => normalizeKhmerTeacherName(c).replace(/\s+/g, ''))
        .includes(compact)
    ) ?? null
  );
}

export interface CommunityRosterApplyResult {
  nextStudents: Student[];
  nextClasses: SchoolClass[];
  nextTeachers: TeacherProfile[];
  classCode: string;
  addedCount: number;
  updatedCount: number;
  renumberedCount: number;
  firstAssignedCode: string;
  lastAssignedCode: string;
  totalInRoster: number;
  maleCount: number;
  femaleCount: number;
  matchedTeacherName: string;
  matchedTeacherId: string;
  createdClass: boolean;
}

/**
 * Merges a parsed community class roster into db.students using sequential StudentCodes
 * continuing from the last real StudentCode in db.students (e.g. CTCTK001632 -> CTCTK001633).
 * Any existing temporary codes (7A-001, 8A-001, 9A-001) matched by class+name are upgraded automatically.
 */
export function applyCommunityRosterImport(
  db: SchoolDatabase,
  roster: CommunityRosterParseResult,
  sharedSeq?: StudentCodeSequence
): CommunityRosterApplyResult {
  const classCode = roster.classCode.trim().toUpperCase();
  const grade = roster.grade || extractGradeFromClassCode(classCode) || 7;
  const section = classCode.replace(/^\d+/, '') || 'A';

  const seq = sharedSeq ?? detectStudentCodeSequence(db.students);

  // 1. Merge students idempotently by (classCode + normalized Khmer name) OR non-temp studentId
  const nextStudents = [...db.students];
  const byId = new Map<string, number>();
  const byClassAndName = new Map<string, number>();
  nextStudents.forEach((st, idx) => {
    const idKey = st.studentId.trim().toUpperCase();
    byId.set(idKey, idx);
    byClassAndName.set(
      `${st.classCode.trim().toUpperCase()}|${normalizeKhmerTeacherName(st.khmerName)}`,
      idx
    );
  });

  const allocateNextCode = (): string => {
    let candidate = '';
    do {
      seq.lastNumber += 1;
      candidate = formatSequentialStudentCode(seq, seq.lastNumber);
    } while (byId.has(candidate));
    return candidate;
  };

  let addedCount = 0;
  let updatedCount = 0;
  let renumberedCount = 0;
  let firstAssignedCode = '';
  let lastAssignedCode = '';

  for (const incoming of roster.students) {
    const nameKey = `${classCode}|${normalizeKhmerTeacherName(incoming.khmerName)}`;
    const existingIdx = byClassAndName.get(nameKey);

    if (existingIdx !== undefined) {
      const prev = nextStudents[existingIdx];
      const prevId = prev.studentId.trim().toUpperCase();
      let resolvedId = prevId;

      if (!prevId || isTempClassCodeId(prevId)) {
        resolvedId = allocateNextCode();
        renumberedCount++;
        byId.delete(prevId);
        byId.set(resolvedId, existingIdx);
      }

      if (!firstAssignedCode) firstAssignedCode = resolvedId;
      lastAssignedCode = resolvedId;

      nextStudents[existingIdx] = {
        ...prev,
        ...incoming,
        studentId: resolvedId,
        englishName: incoming.englishName || prev.englishName,
        classCode,
        grade,
      };
      updatedCount++;
    } else {
      const assignedId = allocateNextCode();
      if (!firstAssignedCode) firstAssignedCode = assignedId;
      lastAssignedCode = assignedId;

      const created: Student = { ...incoming, studentId: assignedId, classCode, grade };
      const newIdx = nextStudents.length;
      nextStudents.push(created);
      byId.set(assignedId, newIdx);
      byClassAndName.set(nameKey, newIdx);
      addedCount++;
    }
  }

  // 2. Ensure class exists and is ACTIVE with capacity for the full roster
  let createdClass = false;
  const existingClassIdx = db.classes.findIndex(
    (c) => c.classCode.trim().toUpperCase() === classCode
  );
  const workingClasses = [...db.classes];
  if (existingClassIdx >= 0) {
    const existing = workingClasses[existingClassIdx];
    workingClasses[existingClassIdx] = {
      ...existing,
      status: 'ACTIVE',
      maxStudents: Math.max(existing.maxStudents || 45, roster.students.length),
    };
  } else {
    createdClass = true;
    workingClasses.push({
      classCode,
      grade,
      section,
      track: grade >= 11 && ['A', 'B', 'C', 'D'].includes(section) ? 'science' : 'general',
      shift: grade <= 9 ? 'AM' : 'BOTH',
      status: 'ACTIVE',
      homeroomTeacherId: '',
      maxStudents: Math.max(45, roster.students.length),
      academicYear: db.config.activeAcademicYear,
      roomName: `RM-${classCode}`,
    });
  }

  // 3. Match homeroom teacher strictly 1-to-1 (footer name first, then official 1-to-1 table)
  const targetTeacherName =
    roster.homeroomTeacherNameKm ||
    OFFICIAL_HOMEROOM_ASSIGNMENTS.find((a) => a.classCode.toUpperCase() === classCode)
      ?.teacherNameKm ||
    '';

  const matchedTeacher = targetTeacherName
    ? findTeacherByNameKm(targetTeacherName, db.teachers)
    : null;

  let nextTeachers = db.teachers;
  if (matchedTeacher) {
    const claimed = db.teachers.map((t) =>
      t.teacherId === matchedTeacher.teacherId ? { ...t, homeroomClass: classCode } : t
    );
    nextTeachers = enforceOneToOneHomeroom(claimed, matchedTeacher.teacherId).nextTeachers;
  }

  // 4. Sync Classes.homeroomTeacherId strictly 1-to-1 from Teachers
  const { nextClasses } = syncClassesHomeroomFromTeachers(nextTeachers, workingClasses);

  return {
    nextStudents,
    nextClasses,
    nextTeachers,
    classCode,
    addedCount,
    updatedCount,
    renumberedCount,
    firstAssignedCode,
    lastAssignedCode,
    totalInRoster: roster.students.length,
    maleCount: roster.maleCount,
    femaleCount: roster.femaleCount,
    matchedTeacherName: matchedTeacher
      ? matchedTeacher.fullName || matchedTeacher.khmerName
      : targetTeacherName,
    matchedTeacherId: matchedTeacher?.teacherId ?? '',
    createdClass,
  };
}

export interface CommunityRosterBatchResult {
  nextStudents: Student[];
  nextClasses: SchoolClass[];
  nextTeachers: TeacherProfile[];
  totalAdded: number;
  totalUpdated: number;
  totalRenumbered: number;
  totalStudents: number;
  totalMale: number;
  totalFemale: number;
  firstAssignedCode: string;
  lastAssignedCode: string;
  perClass: CommunityRosterApplyResult[];
}

/**
 * Merges multiple community class rosters (e.g. 7A, 8A, 9A) in one atomic pass,
 * continuing StudentCodes sequentially from the last real StudentCode in db.students
 * while maintaining strict 1-to-1 homeroom teacher assignments across Teachers & Classes.
 */
export function applyCommunityRostersBatch(
  db: SchoolDatabase,
  rosters: CommunityRosterParseResult[]
): CommunityRosterBatchResult {
  const sharedSeq = detectStudentCodeSequence(db.students);
  let workingDb: SchoolDatabase = db;
  const perClass: CommunityRosterApplyResult[] = [];
  let totalAdded = 0;
  let totalUpdated = 0;
  let totalRenumbered = 0;
  let totalStudents = 0;
  let totalMale = 0;
  let totalFemale = 0;
  let firstAssignedCode = '';
  let lastAssignedCode = '';

  for (const roster of rosters) {
    const res = applyCommunityRosterImport(workingDb, roster, sharedSeq);
    perClass.push(res);
    totalAdded += res.addedCount;
    totalUpdated += res.updatedCount;
    totalRenumbered += res.renumberedCount;
    totalStudents += res.totalInRoster;
    totalMale += res.maleCount;
    totalFemale += res.femaleCount;
    if (!firstAssignedCode && res.firstAssignedCode) firstAssignedCode = res.firstAssignedCode;
    if (res.lastAssignedCode) lastAssignedCode = res.lastAssignedCode;
    workingDb = {
      ...workingDb,
      students: res.nextStudents,
      classes: res.nextClasses,
      teachers: res.nextTeachers,
    };
  }

  return {
    nextStudents: workingDb.students,
    nextClasses: workingDb.classes,
    nextTeachers: workingDb.teachers,
    totalAdded,
    totalUpdated,
    totalRenumbered,
    totalStudents,
    totalMale,
    totalFemale,
    firstAssignedCode,
    lastAssignedCode,
    perClass,
  };
}
