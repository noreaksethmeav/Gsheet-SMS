import type { GenderType, TeacherProfile } from '../types/school';
import { formatDobValue, normalizeTeacherGender, parseCsvRows } from './teacherCsv';
import { SLP_TEACHER_ROLES } from './slpEdtechTeacherExport';

export interface HrStaffRecord {
  civilServantId: string;
  khmerName: string;
  englishName: string;
  gender: GenderType | '';
  dob: string;
  joinDate: string;
  role: string;
  salaryRank: string;
  degree: string;
  notes: string;
}

export interface HrMergeResult {
  mergedTeachers: TeacherProfile[];
  updatedCount: number;
  addedCount: number;
  unchangedCount: number;
  fixedDobCount: number;
  preservedOnlyInAppCount: number;
  addedNames: string[];
  updatedNames: string[];
}

const SLP_ROLE_SET = new Set(SLP_TEACHER_ROLES);

/**
 * Exact 72-row HR staff CSV provided by the user (`បញ្ជីឈ្មោះបុគ្គលិកតាមអង្គភាពសម្រាប់ឆ្នាំសិក្សា២០២៤-២០២៥(សម្រាប់ខែកញ្ញា)`).
 * Preserved verbatim from `/public/assets/aistudio/_________6bd8f75c`.
 */
const OFFICIAL_HR_STAFF_CSV = `បញ្ជីឈ្មោះបុគ្គលិកតាមអង្គភាពសម្រាប់ឆ្នាំសិក្សា២០២៤-២០២៥(សម្រាប់ខែកញ្ញា),,,,,,,,,,
ល.រ,អត្តលេខមន្ត្រីរាជការ (Teacher ID),គោត្តនាម.នាម,ឈ្មោះអក្សរឡាំតាំង,ភេទ,ថ្ងៃខែឆ្នាំកំណើត,ថ្ងៃខែឆ្នាំចូលបម្រើការងារ,តួនាទី,កាំប្រាក់,សញ្ញាប័ត្រ,ផ្សេងៗ
1,1730500317,សាត ណាង,SAT NANG,ប្រុស,12/12/1973,10/1/1996,នាយក,ក.១.៣,បរិញ្ញាបត្រជាន់ខ្ពស់,
2,1702200073,បុល ម៉ាច,BOL MACH,ប្រុស,3/25/1972,10/1/1996,នាយករង,ក.១.៣,បរិញ្ញាបត្រជាន់ខ្ពស់,
3,1802100047,ចក់ ពេជ្រសង្ហា,CHAK PICHSANGHA,ប្រុស,11/13/1980,9/19/2000,នាយករង,ក.១.៥,បរិញ្ញាបត្រជាន់ខ្ពស់,
4,1830500197,និន បូរ៉ា,NIN BORA,ប្រុស,9/25/1983,10/1/2006,នាយករង,ក.១.៥,បរិញ្ញាបត្រជាន់ខ្ពស់,
5,1942100204,មៀវ នរៈសិទ្ធិ,MEAV NOREASETH,ប្រុស,8/3/1994,10/1/2019,លេខាធិការ,ក.៣.២,បរិញ្ញាបត្រ,
6,1802100365,សាំង ណារិទ្ធ,SAING NARITH,ប្រុស,11/10/1980,10/1/2004,គណនេយ្យ,ក.១.៦,បរិញ្ញាបត្រ,
7,1832100190,ប្រាក់ រក្សា,PRAK RAKSA,ប្រុស,10/10/1982,10/1/2004,បន្ទប់ពិសោធន៍,ក.៣.១,មធ្យម ទុតិយភូមិ,
8,2870500097,និន ស្រីណូន,NIN SREYNON,ស្រី,9/8/1987,10/1/2011,បន្ទប់ពិសោធន៍,ក.២.៣,បរិញ្ញាបត្រ,
9,1782100150,ង៉ែត ផាន,NGETH PHAN,ប្រុស,6/1/1978,9/19/2000,លេខាធិការ,ខ.២.៣,មធ្យម ទុតិយភូមិ,
10,2690100208,ប្រាក់ សុខគៀង,PRAK SOKEANG,ស្រី,5/14/1969,10/1/1987,បណ្ណារក្ស,ខ.១.៦,មធ្យម បឋមភូមិ,
11,1720500047,វ៉ាន់ យ៉ាន,VANN YAN,ប្រុស,6/6/1972,10/1/1995,ទទួលបន្ទុកយុវជន,ខ.១.៥,បរិញ្ញាបត្រ,
12,1710500234,សុខ គីម,SOK KIM,ប្រុស,1/2/1971,11/1/1997,បង្រៀន,ក.១.៤,បរិញ្ញាបត្រ,
13,1820500196,ម៉ី ស៊ីនឿន,MEY SYNOEURN,ប្រុស,11/20/1982,10/1/2006,បង្រៀន,ក.១.៥,បរិញ្ញាបត្រជាន់ខ្ពស់,
14,1802100511,ចិន សារ៉េម,CHEN SAREM,ប្រុស,8/10/1980,10/1/2010,បង្រៀន,ក.២.២,បរិញ្ញាបត្រ,
15,2840500053,ភួង ស្រីតូច,PHUONG SREYTOUCH,ស្រី,4/10/1984,10/1/2004,បង្រៀន,ក.៣.២,បរិញ្ញាបត្រ,
16,1882100251,មូង ថៃ,MUONG THAI,ប្រុស,8/3/1988,10/1/2011,បង្រៀន,ក.៣.១,បរិញ្ញាបត្រជាន់ខ្ពស់,
17,2920500159,រឿង សុភាព,ROEURNG SOPHEAP,ស្រី,4/5/1992,10/1/2017,បង្រៀន,ក.៣.១,បរិញ្ញាបត្រ,
18,1822100335,ម៉ៅ មាន,MAO MEAN,ប្រុស,4/20/1982,9/2/2003,បង្រៀន,ក.២.២,បរិញ្ញាបត្រជាន់ខ្ពស់,
19,1850500166,ធី ចិត្រ,THY CHET,ប្រុស,5/1/1985,10/1/2005,បង្រៀន,ក.២.២,បរិញ្ញាបត្រជាន់ខ្ពស់,
20,1842100329,ម៉ាក ច័ន្ទវាសនា,MAK CHANVEASNA,ប្រុស,1/30/1984,10/1/2007,បង្រៀន,ក.២.១,បរិញ្ញាបត្រ,
21,1852100065,សុខ សុខុម,SOK SOKHOM,ប្រុស,4/24/1985,10/1/2006,បង្រៀន,ក.៣.១,បរិញ្ញាបត្រជាន់ខ្ពស់,
22,1912100240,ប៊ុត បុញ្ញាឫទ្ធិ,BUT PUNNARETH,ប្រុស,2/17/1992,10/1/2016,បង្រៀន,ក.៣.១,បរិញ្ញាបត្រ,
23,1932100009,នូ ផានី,NOU PHANY,ប្រុស,4/17/1993,10/1/2013,បង្រៀន,ក.៣.១,បរិញ្ញាបត្រ,
24,1822100332,ឌុច សុផល,DUCH SOPHAL,ប្រុស,10/15/1982,9/2/2003,បង្រៀន,ក.២.៣,បរិញ្ញាបត្រ,
25,1812100243,ឌឹម សុទ្ធា,DIM SOTHEA,ប្រុស,4/4/1981,10/1/2004,បង្រៀន,ក.២.១,បរិញ្ញាបត្រ,
26,1692100641,អៀ ថាច,EAR THACH,ប្រុស,6/13/1969,11/1/1997,បង្រៀន,ក.១.៤,បរិញ្ញាបត្រ,
27,1840500228,សឿង សម្បត្តិ,SOEURNG SAMBATH,ប្រុស,4/18/1984,10/1/2011,បង្រៀន,ក.២.២,បរិញ្ញាបត្រ,
28,1890800096,ពិន ប៊ុនថង,PIN BUNTHORNG,ប្រុស,3/10/1989,10/1/2012,បង្រៀន,ក.២.២,បរិញ្ញាបត្រជាន់ខ្ពស់,
29,2970700091,ញឹម សុខហន,NHOEM SOKHORN,ស្រី,7/10/1997,10/1/2020,បង្រៀន,ក.៣.៣,បរិញ្ញាបត្រ,
30,1830500021,នួន រិនដា,NUON RINDA,ប្រុស,7/19/1983,10/1/2002,បង្រៀន,ក.២.៣,បរិញ្ញាបត្រជាន់ខ្ពស់,
31,2952100273,ណេង ចាន់សុភារី,NENG CHANSOPHEARY,ស្រី,9/9/1995,10/1/2022,បង្រៀន,ក.៣.៤,បរិញ្ញាបត្រ,
32,1812100404,គង់ ទិត្យប៊ុនលី,KUNG TITBUNLY,ប្រុស,8/21/1981,10/1/2011,បង្រៀន,ក.២.២,បរិញ្ញាបត្រជាន់ខ្ពស់,
33,1902100046,ស៊ឹម វណ្ណារ៉ា,SOEM VANNARA,ប្រុស,12/3/1990,10/1/2011,បង្រៀន,ក.៣.១,បរិញ្ញាបត្រជាន់ខ្ពស់,រៀនបន្តរ
34,2930500012,គិត វួចគីម,KITH VUOCHKIM,ស្រី,7/10/1993,10/1/2013,បង្រៀន,ក.៣.១,បរិញ្ញាបត្រ,
35,2952100265,លុយ សុភា,LUY SOPHEA,ស្រី,4/16/1995,10/1/2022,បង្រៀន,ក.៣.៤,បរិញ្ញាបត្រ,
36,1870500127,ថាប់ សីហា,THAP SEYHA,ប្រុស,7/6/1987,10/1/2012,បង្រៀន,ក.២.៣,បរិញ្ញាបត្រ,
37,1942100293,ជុំ ភក្តី,CHUM PHEAKDEY,ប្រុស,2/10/1994,10/1/2022,បង្រៀន,ក.៣.៤,បរិញ្ញាបត្រ,
38,1710500045,អ៊ិត សុផាន់ណា,ITH SOPPHANNA,ប្រុស,3/18/1971,10/1/1997,បង្រៀន,ក.១.៤,បរិញ្ញាបត្រ,
39,1822100379,ផែន ភឿន,PHEN PHOEUN,ប្រុស,4/15/1982,10/1/2005,បង្រៀន,ក.៣.១,មធ្យម ទុតិយភូមិ,
40,2992100115,យូ ស្រីនិច្ច,YOU SREYNICH,ស្រី,6/15/1999,10/1/2022,បង្រៀន,ក.៣.៤,បរិញ្ញាបត្រ,
41,2892100062,ឡូង ចិន្តា,LOUNG CHENDA,ស្រី,4/30/1989,10/1/2010,បង្រៀន,ក.៣.១,បរិញ្ញាបត្រ,
42,1741500018,យន អេង,YORN ENG,ប្រុស,10/30/1974,9/28/1998,បង្រៀន,ក.១.៦,បរិញ្ញាបត្រជាន់ខ្ពស់,
43,1861200369,អ៊ឹម ចំណាន,IM CHAMNAN,ប្រុស,12/8/1986,10/1/2015,បង្រៀន,ក.៣.១,បរិញ្ញាបត្រ,
44,1832100488,សូន ចាន់ថន,suon chanthorn,ប្រុស,4/2/1983,10/1/2009,បង្រៀន,ក ២ ២,បរិញ្ញាបត្រ,
45,1842100430,ឡៃ ចេវ ,LAY CHEV,ប្រុស,12/15/1984,10/1/2010,បង្រៀន,ក ២ ២,បរិញ្ញាបត្រ,
46,2852100125,សាំង វល័ក្ខ,SAING VORLEAK,ស្រី,12/3/1985,10/1/2009,បង្រៀន,ក.២.៣,បរិញ្ញាបត្រ,
47,1851200243,ជឿន សុជាតិ,CHOEUN SOCHEAT,ប្រុស,4/8/1985,10/1/2011,បង្រៀន,ក.៣.១,បរិញ្ញាបត្រ,
48,1811400271,ម៉ាន់ វីទូរៈ,MANN VITOURAK,ប្រុស,4/12/1981,10/1/2008,បង្រៀន,ក.២.២,បរិញ្ញាបត្រ,
49,1810500213,ម៉ី ស៊ីណាត,MEY SINATH,ប្រុស,12/24/1981,10/1/2010,បង្រៀន,ក.២.៣,បរិញ្ញាបត្រ,
50,1682100443,ព្រីង សាវឿន,PRING SAVOEUN,ប្រុស,3/10/1968,10/1/1987,បង្រៀន,ខ.១.៤,បរិញ្ញាបត្រ,
51,1760500035,ជឹម សុខណា,CHIM SOKNA,ប្រុស,11/1/1976,10/1/1998,បង្រៀន,ខ.២.៣,បរិញ្ញាបត្រ,
52,2912100009,កែវ លុយម៉ារ៉ាឌី,KEO LUYMARADY,ស្រី,9/1/1991,10/1/2011,បង្រៀន,ខ.២.២,បរិញ្ញាបត្រ,
53,1822100266,សួន វិសាល,SOUN VISAL,ប្រុស,3/2/1982,10/1/2006,បង្រៀន,ខ.២.៣,មធ្យម ទុតិយភូមិ,
54,1860500107,តាង ចន្នី,TANG CHANNY,ប្រុស,2/1/1986,10/1/2007,បង្រៀន,ខ.២.១,បរិញ្ញាបត្រជាន់ខ្ពស់,
55,1850500009,វ៉ន ប្រុស,VORN BROS,ប្រុស,12/9/1985,10/1/2009,បង្រៀន,ខ.២.១,បរិញ្ញាបត្រជាន់ខ្ពស់,
56,1880500081,សឿង ប៊ុនធឿន,SOEURNG BUNTHOEURN,ប្រុស,10/9/1988,10/1/2011,បង្រៀន,ខ.២.១,បរិញ្ញាបត្រជាន់ខ្ពស់,
57,1802100314,ប្រាក់ ប៊ុនធឿន,PRAK BUNTHOEUN,ប្រុស,12/12/1980,10/1/2004,បង្រៀន,ខ.២.៣,បរិញ្ញាបត្រ,
58,1880500015,បូ សម្បត្តិ,BO SAMBAT,ប្រុស,10/14/1988,10/1/2009,បង្រៀន,ខ.២.២,បរិញ្ញាបត្រ,
59,1790500061,ហ៊ុន ឆុន,HUN CHHON,ប្រុស,5/4/1979,10/1/2000,បង្រៀន,ខ.២.១,មធ្យម ទុតិយភូមិ,
60,1810500063,ស៊ិន ហ៊ុល,SIN HUL,ប្រុស,3/2/1981,10/1/2002,បង្រៀន,ខ.២.២,ថ្នាក់ទី ១២,
61,1902100061,ឡុង ឆាតឆៃ,LONG CHHATCHHAY,ប្រុស,4/12/1990,10/1/2011,បង្រៀន,ខ.២.៣,មធ្យម ទុតិយភូមិ,
62,1872100282,ឃឹម ពិសិដ្ឋ,KHOEM PISET,ប្រុស,7/24/1987,10/1/2011,បង្រៀន,ខ.២.៣,មធ្យម ទុតិយភូមិ,
63,1662100309,ស្រី សុខុន,SREY SOKNON,ប្រុស,4/5/1966,12/1/1986,បង្រៀន,ខ.១.៣,បរិញ្ញាបត្រ,
64,1852100180,ភោគ សំណាង,PHORK SAMNANG,ប្រុស,11/10/1985,10/1/2007,បង្រៀន,ខ.២.២,បរិញ្ញាបត្រ,
65,1702100581,តុត សួ,TOT SOUR,ប្រុស,2/25/1970,10/4/1989,បង្រៀន,ខ.១.៤,បរិញ្ញាបត្រ,
66,1862100073,ប៉ោ ប៉ុណ្ណា,POR PONNA,ប្រុស,3/20/1986,10/10/2007,បង្រៀន,ខ.២.២,បរិញ្ញាបត្រ,
67,1902100169,ម៉ក់ វាសនា,MORK VEASNA,ប្រុស,5/26/1990,10/1/2013,បង្រៀន,ខ.២.៣,មធ្យម ទុតិយភូមិ,
68,1832100193,អ៊ួ ស៊ុយ,OU SUY,ប្រុស,8/21/1983,10/10/2005,បង្រៀន,ខ.២.២,មធ្យម ទុតិយភូមិ,
69,1880700075,កែវ ផល្លី,KEO PHALLY,ប្រុស,5/18/1988,10/1/2009,បង្រៀន,ខ.២.៣,បរិញ្ញាបត្រ,
70,2882100077,ស៊ឹង ចន្ធូ,SOENG CHANTHOU,ស្រី,3/4/1988,10/1/2009,បង្រៀន,ខ.២.៣,បរិញ្ញាបត្រ,
71,1731200487,ម៉ែន ចាន់ថុល,MEN CHANTHOL,ប្រុស,5/7/1973,10/1/1998,បង្រៀន,ខ.២.២,បរិញ្ញាបត្រជាន់ខ្ពស់,
72,2802100125,នឹម លក្ខិណា,NIM LEAKHENA,ស្រី,8/18/1980,10/1/2001,បង្រៀន,ខ.២.២,មធ្យម ទុតិយភូមិ,`;

/** Normalize civil servant salary rank (e.g. "ក ២ ២" -> "ក.២.២"). */
export function normalizeSalaryRank(raw: string): string {
  const cleaned = (raw ?? '').replace(/\u200b/g, '').trim();
  if (!cleaned) return '';
  return cleaned.replace(/\s+/g, '.').replace(/\.+/g, '.');
}

/** Derive official MoEYS SLP EdTech Staff framework from civil servant salary rank prefix. */
export function staffFrameworkFromSalaryRank(rank: string): string {
  const first = normalizeSalaryRank(rank).charAt(0);
  if (first === 'ក') return 'គ្រូកម្រិតឧត្ដម';
  if (first === 'ខ') return 'គ្រូកម្រិតមូលដ្ឋាន';
  if (first === 'គ') return 'គ្រូកម្រិតបឋមសិក្សា';
  return '';
}

/** Map HR role label to official SLP EdTech បញ្ជីជម្រើស role value (empty if no exact match, e.g. បន្ទប់ពិសោធន៍). */
export function mapHrRoleToSlpRole(rawRole: string): string {
  const role = (rawRole ?? '').replace(/\u200b/g, '').trim();
  if (!role) return '';
  if (SLP_ROLE_SET.has(role)) return role;
  if (role.includes('នាយករង') || role.includes('នាយិការង')) return 'នាយករង';
  if (role.includes('នាយក') || role.includes('នាយិកា')) return 'នាយក';
  if (role.includes('លេខា')) return 'លេខាធិការ';
  if (role.includes('បណ្ណារក្ស')) return 'បណ្ណារក្ស';
  if (role.includes('បេឡា')) return 'បេឡា';
  if (role.includes('គណនេយ្យ')) return 'គណនេយ្យ';
  if (role.includes('យុវជន')) return 'ទទួលបន្ទុកយុវជន';
  if (role.includes('បរិវច្ឆការី')) return 'បរិវច្ឆការី';
  if (role.includes('ឆ្មាំ')) return 'ឆ្មាំ';
  if (role.includes('កុំព្យូទ័រ')) return 'គ្រូទទួលបន្ទុក បន្ទប់កុំព្យូទ័រ';
  if (role.includes('បង្រៀន')) return 'បង្រៀនសុទ្ធសាធ';
  return '';
}

/** Normalize Khmer name for fuzzy spelling variant matching (e.g. មួង/មូង, ផាន្នី/ផានី, ច័ន្ទ/ចាន់, អ៊ូ/អ៊ួ, សួន/សូន). */
function normalizeKhmerNameLoose(raw: string): string {
  return (raw ?? '')
    .replace(/[\u200b\s.]/g, '')
    .replace(/័ន្ទ/g, 'ាន់')
    .replace(/ូ/g, 'ុ')
    .replace(/ួ/g, 'ុ')
    .replace(/៊/g, '')
    .replace(/៉/g, '')
    .replace(/ន្ន/g, 'ន')
    .replace(/មួង/g, 'មូង')
    .replace(/សួន/g, 'សូន')
    .replace(/អ៊ួ|អ៊ូ/g, 'អុ')
    .replace(/័/g, 'ា');
}

function normalizeKhmerNameExact(raw: string): string {
  return (raw ?? '').replace(/[\u200b\s.]/g, '');
}

/** Detect if a CSV matches the MoEYS HR civil-servant roster format. */
export function isHrStaffCsv(csvText: string): boolean {
  const sample = (csvText ?? '').slice(0, 1500);
  return (
    sample.includes('អត្តលេខមន្ត្រីរាជការ') ||
    sample.includes('កាំប្រាក់') ||
    sample.includes('ថ្ងៃខែឆ្នាំចូលបម្រើការងារ') ||
    sample.includes('សញ្ញាប័ត្រ')
  );
}

/** Parse HR civil-servant staff CSV (supports optional title row on line 1). */
export function parseHrStaffCsv(csvText: string): HrStaffRecord[] {
  const rows = parseCsvRows(csvText);
  if (rows.length === 0) return [];

  // Find header row (usually row 0 or row 1 after title banner)
  let headerIdx = -1;
  for (let i = 0; i < Math.min(5, rows.length); i++) {
    const joined = rows[i].join('|');
    if (joined.includes('អត្តលេខ') || joined.includes('គោត្តនាម') || joined.includes('កាំប្រាក់')) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx < 0) return [];

  const header = rows[headerIdx].map((h) => h.replace(/\u200b/g, '').trim().toLowerCase());
  const col = (matchers: string[], fallbackIdx: number): number => {
    const found = header.findIndex((h) => matchers.some((m) => h.includes(m.toLowerCase())));
    return found >= 0 ? found : fallbackIdx;
  };

  const cId = col(['អត្តលេខ', 'teacher id', 'civil'], 1);
  const cKhName = col(['គោត្តនាម', 'full name'], 2);
  const cEnName = col(['ឡាំតាំង', 'ឡាតាំង', 'english', 'latin'], 3);
  const cGender = col(['ភេទ', 'gender'], 4);
  const cDob = col(['កំណើត', 'dob', 'birth'], 5);
  const cJoin = col(['ចូលបម្រើ', 'join'], 6);
  const cRole = col(['តួនាទី', 'មុខតំណែង', 'role', 'position'], 7);
  const cRank = col(['កាំប្រាក់', 'rank'], 8);
  const cDegree = col(['សញ្ញាប័ត្រ', 'degree'], 9);
  const cNote = col(['ផ្សេង', 'note'], 10);

  const records: HrStaffRecord[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    const civilServantId = (r[cId] ?? '').replace(/[^\d]/g, '').trim();
    const khmerName = (r[cKhName] ?? '').replace(/\u200b/g, '').trim();
    if (!khmerName && !civilServantId) continue;

    records.push({
      civilServantId,
      khmerName,
      englishName: (r[cEnName] ?? '').replace(/\u200b/g, '').trim(),
      gender: normalizeTeacherGender(r[cGender] ?? ''),
      dob: formatDobValue(r[cDob] ?? ''),
      joinDate: formatDobValue(r[cJoin] ?? ''),
      role: (r[cRole] ?? '').replace(/\u200b/g, '').trim(),
      salaryRank: normalizeSalaryRank(r[cRank] ?? ''),
      degree: (r[cDegree] ?? '').replace(/\u200b/g, '').trim(),
      notes: (r[cNote] ?? '').replace(/\u200b/g, '').trim(),
    });
  }
  return records;
}

export function getOfficialHrStaffRecords(): HrStaffRecord[] {
  return parseHrStaffCsv(OFFICIAL_HR_STAFF_CSV);
}

/** Detect whether an existing DOB is empty, an unformatted Excel serial number, or a corrupted future/recent date. */
function needsDobRepair(dob: string): boolean {
  const trimmed = (dob ?? '').trim();
  if (!trimmed) return true;
  if (/^\d{4,6}$/.test(trimmed)) return true; // Excel serial e.g. 34160, 46222
  const yearMatch = trimmed.match(/\b(19|20)\d{2}\b/);
  if (yearMatch) {
    const year = Number(yearMatch[0]);
    if (year > 2012 || year < 1940) return true; // Corrupted e.g. 11/14/2026
  }
  return false;
}

/**
 * Non-destructively merge HR staff records into existing teachers:
 *  - Existing matched teachers KEEP ALL old data (ID, name, phone, specialization, subject,
 *    position, department, classes, subjectClassMap, timetable settings, email, role, etc.).
 *    Only empty HR/SLP fields are populated and missing/serial/corrupted DOBs are repaired.
 *  - Existing teachers NOT in the HR file are preserved 100% untouched.
 *  - HR staff with NO matching record in the database are appended as new TeacherProfiles.
 */
export function mergeHrStaffIntoTeachers(
  existingTeachers: TeacherProfile[],
  hrRecords: HrStaffRecord[],
  academicYear = '2026-2027'
): HrMergeResult {
  const nextTeachers = existingTeachers.map((t) => ({ ...t }));
  const matchedExistingIdx = new Set<number>();

  let maxNumericId = nextTeachers.reduce((acc, t) => {
    const n = Number(t.teacherId);
    return Number.isFinite(n) && n > acc ? n : acc;
  }, 2400000);

  let updatedCount = 0;
  let addedCount = 0;
  let unchangedCount = 0;
  let fixedDobCount = 0;
  const addedNames: string[] = [];
  const updatedNames: string[] = [];

  for (const hr of hrRecords) {
    // 1. Match by Civil Servant ID
    let idx = hr.civilServantId
      ? nextTeachers.findIndex(
          (t) =>
            (t.civilServantId ?? '').replace(/\s+/g, '') === hr.civilServantId ||
            t.teacherId === hr.civilServantId
        )
      : -1;

    // 2. Match by exact Khmer name
    if (idx < 0 && hr.khmerName) {
      const targetExact = normalizeKhmerNameExact(hr.khmerName);
      idx = nextTeachers.findIndex(
        (t) =>
          normalizeKhmerNameExact(t.fullName || t.khmerName) === targetExact ||
          normalizeKhmerNameExact(`${t.familyName} ${t.givenName}`) === targetExact
      );
    }

    // 3. Match by fuzzy Khmer spelling variant
    if (idx < 0 && hr.khmerName) {
      const targetLoose = normalizeKhmerNameLoose(hr.khmerName);
      idx = nextTeachers.findIndex(
        (t) =>
          normalizeKhmerNameLoose(t.fullName || t.khmerName) === targetLoose ||
          normalizeKhmerNameLoose(`${t.familyName} ${t.givenName}`) === targetLoose
      );
    }

    if (idx >= 0) {
      matchedExistingIdx.add(idx);
      const t = nextTeachers[idx];
      let changed = false;

      const patch: Partial<TeacherProfile> = {};

      if (!t.civilServantId?.trim() && hr.civilServantId) {
        patch.civilServantId = hr.civilServantId;
        changed = true;
      }
      if (!t.englishName?.trim() && hr.englishName) {
        patch.englishName = hr.englishName;
        changed = true;
      }
      if (!t.gender && hr.gender) {
        patch.gender = hr.gender;
        changed = true;
      }
      if (hr.dob && needsDobRepair(t.dob)) {
        patch.dob = hr.dob;
        fixedDobCount++;
        changed = true;
      }
      if (!t.joinDate?.trim() && hr.joinDate) {
        patch.joinDate = hr.joinDate;
        changed = true;
      }
      if (!t.salaryRank?.trim() && hr.salaryRank) {
        patch.salaryRank = hr.salaryRank;
        changed = true;
      }
      const derivedFramework = staffFrameworkFromSalaryRank(hr.salaryRank);
      if (!t.staffFramework?.trim() && derivedFramework) {
        patch.staffFramework = derivedFramework;
        changed = true;
      }
      const derivedSlpRole = mapHrRoleToSlpRole(hr.role);
      if (!t.slpRole?.trim() && derivedSlpRole) {
        patch.slpRole = derivedSlpRole;
        changed = true;
      }
      if (!t.degree?.trim() && hr.degree) {
        patch.degree = hr.degree;
        changed = true;
      }
      if (!t.notes?.trim() && hr.notes) {
        patch.notes = hr.notes;
        changed = true;
      }

      if (changed) {
        nextTeachers[idx] = { ...t, ...patch };
        updatedCount++;
        updatedNames.push(t.fullName || t.khmerName);
      } else {
        unchangedCount++;
      }
    } else {
      // New staff member from HR — append safely without touching any existing records
      maxNumericId += 1;
      const parts = hr.khmerName.split(/\s+/).filter(Boolean);
      const familyName = parts[0] ?? '';
      const givenName = parts.slice(1).join(' ');
      const isTeaching = hr.role === 'បង្រៀន' || !hr.role;

      nextTeachers.push({
        teacherId: String(maxNumericId),
        familyName,
        givenName,
        fullName: hr.khmerName,
        khmerName: hr.khmerName,
        englishName: hr.englishName,
        gender: hr.gender,
        dob: hr.dob,
        phone: '',
        specialization: '',
        subject: '',
        position: hr.role || 'បង្រៀន',
        department: isTeaching ? 'បង្រៀន' : 'រដ្ឋបាល',
        academicYear,
        teachingClasses: [],
        subjectClassMap: {},
        status: 'active',
        email: '',
        homeroomClass: '',
        grade: 10,
        workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        shift: 'BOTH',
        maxWeeklyHours: isTeaching ? 18 : 0,
        manualLock: false,
        role: 'TEACHER',
        civilServantId: hr.civilServantId,
        slpRole: mapHrRoleToSlpRole(hr.role),
        staffFramework: staffFrameworkFromSalaryRank(hr.salaryRank),
        specialty1: '',
        joinDate: hr.joinDate,
        salaryRank: hr.salaryRank,
        degree: hr.degree,
        notes: hr.notes,
      });
      addedCount++;
      addedNames.push(hr.khmerName);
    }
  }

  const preservedOnlyInAppCount = existingTeachers.filter((_, i) => !matchedExistingIdx.has(i)).length;

  return {
    mergedTeachers: nextTeachers,
    updatedCount,
    addedCount,
    unchangedCount,
    fixedDobCount,
    preservedOnlyInAppCount,
    addedNames,
    updatedNames,
  };
}
