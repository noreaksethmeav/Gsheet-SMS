import type {
  CurriculumProfile,
  DayOfWeek,
  MentionGrade,
  PeriodCode,
  SchoolConfig,
  SubjectDef,
  TrackType,
} from '../types/school';

export const SCHOOL_NAME_KM = 'វិទ្យាល័យ សុខអាន ត្រាំខ្នារ';
export const SCHOOL_NAME_EN = 'Sok An Tram Knar High School';
export const SCHOOL_LOGO_URL = `${import.meta.env.BASE_URL}assets/aistudio/image_83da4406.png`;

export const DATABASE_SPREADSHEET_TITLE = 'SATKHS_School_Database';

export const SHEET_TABS = [
  'Classes',
  'Students',
  'Subjects',
  'CurriculumProfiles',
  'Teachers',
  'Accounts',
  'Scores',
  'Timetable',
  'Attendance',
  'Config',
] as const;

export const DAYS_OF_WEEK: DayOfWeek[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const PERIOD_META: Record<
  PeriodCode,
  { label: string; shift: 'AM' | 'PM'; time: string; order: number }
> = {
  M1: { label: 'M1', shift: 'AM', time: '07:00–08:00', order: 1 },
  M2: { label: 'M2', shift: 'AM', time: '08:00–09:00', order: 2 },
  M3: { label: 'M3', shift: 'AM', time: '09:00–10:00', order: 3 },
  M4: { label: 'M4', shift: 'AM', time: '10:00–11:00', order: 4 },
  M5: { label: 'M5', shift: 'AM', time: '11:00–11:50', order: 5 },
  A1: { label: 'A1', shift: 'PM', time: '14:00–15:00', order: 6 },
  A2: { label: 'A2', shift: 'PM', time: '15:00–16:00', order: 7 },
};

export const TRACK_LABELS: Record<TrackType, { en: string; km: string }> = {
  general: { en: 'General', km: 'ទូទៅ' },
  science: { en: 'Science', km: 'វិទ្យាសាស្ត្រ' },
  social: { en: 'Social', km: 'វិទ្យាសាស្ត្រសង្គម' },
};

export const ROLE_LABELS = {
  SUPER_ADMIN: { en: 'Super Admin', km: 'អ្នកគ្រប់គ្រងជាន់ខ្ពស់' },
  CO_ADMIN: { en: 'Co-Admin', km: 'អ្នកគ្រប់គ្រងរង' },
  PRINCIPAL: { en: 'Principal', km: 'នាយកសាលា' },
  TEACHER: { en: 'Teacher', km: 'គ្រូបង្រៀន' },
  STUDENT: { en: 'Student', km: 'សិស្ស' },
} as const;

export interface ExamTermDef {
  id: string;
  labelEn: string;
  labelKm: string;
  semester: 1 | 2 | 'ANNUAL';
  isAggregate: boolean;
  constituentTerms?: string[];
}

export const EXAM_TERMS: ExamTermDef[] = [
  { id: 'nov', labelEn: 'November', labelKm: 'ខែវិច្ឆិកា', semester: 1, isAggregate: false },
  { id: 'dec', labelEn: 'December', labelKm: 'ខែធ្នូ', semester: 1, isAggregate: false },
  { id: 'jan', labelEn: 'January', labelKm: 'ខែមករា', semester: 1, isAggregate: false },
  { id: 'feb', labelEn: 'February', labelKm: 'ខែកុម្ភៈ', semester: 1, isAggregate: false },
  { id: 's1_exam', labelEn: 'Sem 1 Exam', labelKm: 'ប្រឡងឆមាសទី១', semester: 1, isAggregate: false },
  {
    id: 's1_result',
    labelEn: 'Sem 1 Result',
    labelKm: 'ប្រចាំឆមាសទី១',
    semester: 1,
    isAggregate: true,
    constituentTerms: ['nov', 'dec', 'jan', 'feb', 's1_exam'],
  },
  { id: 'apr', labelEn: 'April', labelKm: 'ខែមេសា', semester: 2, isAggregate: false },
  { id: 'may', labelEn: 'May', labelKm: 'ខែឧសភា', semester: 2, isAggregate: false },
  { id: 'jun', labelEn: 'June', labelKm: 'ខែមិថុនា', semester: 2, isAggregate: false },
  { id: 'jul', labelEn: 'July', labelKm: 'ខែកក្កដា', semester: 2, isAggregate: false },
  { id: 's2_exam', labelEn: 'Sem 2 Exam', labelKm: 'ប្រឡងឆមាសទី២', semester: 2, isAggregate: false },
  {
    id: 's2_result',
    labelEn: 'Sem 2 Result',
    labelKm: 'ប្រចាំឆមាសទី២',
    semester: 2,
    isAggregate: true,
    constituentTerms: ['apr', 'may', 'jun', 'jul', 's2_exam'],
  },
  {
    id: 'annual',
    labelEn: 'Annual Result',
    labelKm: 'ប្រចាំឆ្នាំ',
    semester: 'ANNUAL',
    isAggregate: true,
    constituentTerms: ['s1_result', 's2_result'],
  },
];

export const DEFAULT_SUBJECTS: SubjectDef[] = [
  { code: 'khmer', khmerName: 'ភាសាខ្មែរ', englishName: 'Khmer', maxScore: 75, requiresLab: false, group: 'core', isActive: true },
  { code: 'math', khmerName: 'គណិតវិទ្យា', englishName: 'Mathematics', maxScore: 100, requiresLab: false, group: 'core', isActive: true },
  { code: 'physics', khmerName: 'រូបវិទ្យា', englishName: 'Physics', maxScore: 75, requiresLab: false, group: 'science', isActive: true },
  { code: 'chemistry', khmerName: 'គីមីវិទ្យា', englishName: 'Chemistry', maxScore: 75, requiresLab: false, group: 'science', isActive: true },
  { code: 'biology', khmerName: 'ជីវវិទ្យា', englishName: 'Biology', maxScore: 75, requiresLab: false, group: 'science', isActive: true },
  { code: 'earth', khmerName: 'ផែនដីវិទ្យា', englishName: 'Earth Science', maxScore: 50, requiresLab: false, group: 'science', isActive: true },
  { code: 'history', khmerName: 'ប្រវត្តិវិទ្យា', englishName: 'History', maxScore: 50, requiresLab: false, group: 'social', isActive: true },
  { code: 'geography', khmerName: 'ភូមិវិទ្យា', englishName: 'Geography', maxScore: 50, requiresLab: false, group: 'social', isActive: true },
  { code: 'morals', khmerName: 'សីលធម៌-ពលរដ្ឋ', englishName: 'Morals & Civics', maxScore: 50, requiresLab: false, group: 'social', isActive: true },
  { code: 'economics', khmerName: 'សេដ្ឋកិច្ចវិទ្យា', englishName: 'Economics', maxScore: 50, requiresLab: false, group: 'social', isActive: true },
  { code: 'english', khmerName: 'ភាសាអង់គ្លេស', englishName: 'English', maxScore: 50, requiresLab: false, group: 'language', isActive: true },
  { code: 'ict', khmerName: 'ព័ត៌មានវិទ្យា', englishName: 'ICT / Computer', maxScore: 50, requiresLab: true, group: 'elective', isActive: true },
  { code: 'pe', khmerName: 'អប់រំកាយ', englishName: 'Physical Ed', maxScore: 50, requiresLab: false, group: 'elective', isActive: true },
  { code: 'agriculture', khmerName: 'កសិកម្ម/សិល្បៈ', englishName: 'Agriculture / Art', maxScore: 50, requiresLab: false, group: 'elective', isActive: true },
];

export const SUBJECT_ALIAS_MAP: Record<string, string> = {
  khmer: 'khmer',
  'ខ្មែរ': 'khmer',
  'ភាសាខ្មែរ': 'khmer',
  'អក្សរសាស្ត្រខ្មែរ': 'khmer',
  'សរសេរតាមអាន': 'khmer',
  km: 'khmer',
  math: 'math',
  mathematics: 'math',
  'គណិត': 'math',
  'គណិតវិទ្យា': 'math',
  physics: 'physics',
  physic: 'physics',
  'រូបវិទ្យា': 'physics',
  chemistry: 'chemistry',
  'គីមីវិទ្យា': 'chemistry',
  biology: 'biology',
  'ជីវវិទ្យា': 'biology',
  earth: 'earth',
  'earth science': 'earth',
  'ផែនដីវិទ្យា': 'earth',
  'ផែនដីបរិស្ថានវិទ្យា': 'earth',
  history: 'history',
  'ប្រវត្តិវិទ្យា': 'history',
  geography: 'geography',
  'ភូមិវិទ្យា': 'geography',
  morals: 'morals',
  civics: 'morals',
  'សីលធម៌-ពលរដ្ឋ': 'morals',
  'សីលធម៌-ពលរដ្ឋវិជ្ជា': 'morals',
  'សីលធម៏ពលរដ្ឋវិជ្ជា': 'morals',
  'សីលធម៌': 'morals',
  economics: 'economics',
  'សេដ្ឋកិច្ចវិទ្យា': 'economics',
  'សេដ្ឋកិច្ច': 'economics',
  english: 'english',
  'ភាសាអង់គ្លេស': 'english',
  ict: 'ict',
  it: 'ict',
  computer: 'ict',
  'ព័ត៌មានវិទ្យា': 'ict',
  pe: 'pe',
  sports: 'pe',
  'អប់រំកាយ': 'pe',
  'អប់រំកាយនិងកីឡា': 'pe',
  'កីឡា': 'pe',
  agriculture: 'agriculture',
  art: 'agriculture',
  'កសិកម្ម': 'agriculture',
  'សិល្បៈ': 'agriculture',
  'គេហវិទ្យា': 'agriculture',
  'គេហកិច្ច': 'agriculture',
  'កសិកម្ម/សិល្បៈ': 'agriculture',
};

export const DEFAULT_CONFIG: SchoolConfig = {
  activeAcademicYear: '2026-2027',
  academicYears: ['2024-2025', '2025-2026', '2026-2027'],
  activeSemester: 1,
  lockedTerms: [],
  morningPeriods: 5, // Updated to 5 periods/day (30h/wk) to avoid Gap A deficit; toggleable back to 4 to inspect audit!
  labRooms: ['LAB_1', 'LAB_2'],
  allowSplit2h: true,
  restrictIctToHighSchool: true,
  allowIctTheoryInHomeroom: false,
  schoolNameKm: SCHOOL_NAME_KM,
  schoolNameEn: SCHOOL_NAME_EN,
};

export const MENTION_ORDER: MentionGrade[] = ['A', 'B', 'C', 'D', 'E', 'F'];

export const MENTION_META: Record<
  MentionGrade,
  { labelKm: string; labelEn: string; textClass: string; bgClass: string; barColor: string }
> = {
  A: { labelKm: 'ល្អប្រសើរ', labelEn: 'Excellent', textClass: 'text-emerald-700', bgClass: 'bg-emerald-50', barColor: '#059669' },
  B: { labelKm: 'ល្អណាស់', labelEn: 'Very Good', textClass: 'text-teal-700', bgClass: 'bg-teal-50', barColor: '#0D9488' },
  C: { labelKm: 'ល្អ', labelEn: 'Good', textClass: 'text-sky-700', bgClass: 'bg-sky-50', barColor: '#0284C7' },
  D: { labelKm: 'ល្អបង្គួរ', labelEn: 'Fairly Good', textClass: 'text-amber-700', bgClass: 'bg-amber-50', barColor: '#D97706' },
  E: { labelKm: 'មធ្យម', labelEn: 'Average', textClass: 'text-orange-700', bgClass: 'bg-orange-50', barColor: '#EA580C' },
  F: { labelKm: 'ធ្លាក់', labelEn: 'Fail', textClass: 'text-rose-700', bgClass: 'bg-rose-50', barColor: '#DC2626' },
};

/** Official MoEYS 50-point scale mention evaluation */
export function getMoeysMentionFrom50(avg50: number): MentionGrade {
  if (avg50 >= 45) return 'A';
  if (avg50 >= 40) return 'B';
  if (avg50 >= 35) return 'C';
  if (avg50 >= 30) return 'D';
  if (avg50 >= 25) return 'E';
  return 'F';
}

export function getSubjectMention(score: number, maxScore: number): MentionGrade {
  if (maxScore <= 0) return 'F';
  const scaled50 = (score / maxScore) * 50;
  return getMoeysMentionFrom50(scaled50);
}

/** Generate default MoEYS stream-specific Curriculum Profiles (Grades 7-12) */
export function buildDefaultCurriculumProfiles(): CurriculumProfile[] {
  const rows: CurriculumProfile[] = [];
  const pushProfile = (
    grade: number,
    track: TrackType,
    hoursMap: Record<string, { h: number; max: number; enabled?: boolean }>
  ) => {
    for (const sub of DEFAULT_SUBJECTS) {
      const cfg = hoursMap[sub.code] ?? { h: 0, max: sub.maxScore, enabled: false };
      rows.push({
        grade,
        track,
        subjectCode: sub.code,
        weeklyHours: cfg.h,
        maxScore: cfg.max,
        isEnabled: cfg.enabled ?? cfg.h > 0,
      });
    }
  };

  // Grades 7-9 General (AM 5 periods/day = 30h/wk max, balanced to 28h)
  for (const g of [7, 8, 9]) {
    pushProfile(g, 'general', {
      khmer: { h: 6, max: 100 },
      math: { h: 6, max: 100 },
      physics: { h: 2, max: 50 },
      chemistry: { h: 2, max: 50 },
      biology: { h: 2, max: 50 },
      earth: { h: 1, max: 50 },
      history: { h: 2, max: 50 },
      geography: { h: 2, max: 50 },
      morals: { h: 2, max: 50 },
      economics: { h: 0, max: 50, enabled: false },
      english: { h: 2, max: 50 },
      ict: { h: 0, max: 50, enabled: false }, // Restricted to G10-12 by default to avoid Lab bottleneck
      pe: { h: 1, max: 50 },
      agriculture: { h: 0, max: 50, enabled: false },
    });
  }

  // Grade 10 General (30h/wk)
  pushProfile(10, 'general', {
    khmer: { h: 5, max: 100 },
    math: { h: 5, max: 100 },
    physics: { h: 2, max: 50 },
    chemistry: { h: 2, max: 50 },
    biology: { h: 2, max: 50 },
    earth: { h: 1, max: 50 },
    history: { h: 2, max: 50 },
    geography: { h: 2, max: 50 },
    morals: { h: 2, max: 50 },
    economics: { h: 1, max: 50 },
    english: { h: 3, max: 50 },
    ict: { h: 2, max: 50 },
    pe: { h: 1, max: 50 },
    agriculture: { h: 0, max: 50, enabled: false },
  });

  // Grades 11-12 Science (heavy Math/Physics/Chemistry/Biology, max 125 for Math)
  for (const g of [11, 12]) {
    pushProfile(g, 'science', {
      khmer: { h: 4, max: 75 },
      math: { h: 6, max: 125 },
      physics: { h: 4, max: 75 },
      chemistry: { h: 4, max: 75 },
      biology: { h: 3, max: 75 },
      earth: { h: 1, max: 50 },
      history: { h: 2, max: 50 },
      geography: { h: 1, max: 50 },
      morals: { h: 1, max: 50 },
      economics: { h: 0, max: 50, enabled: false },
      english: { h: 2, max: 50 },
      ict: { h: 2, max: 50 },
      pe: { h: 1, max: 50 },
      agriculture: { h: 0, max: 50, enabled: false },
    });

    // Grades 11-12 Social (heavy Khmer/History/Geography/Morals, max 125 for Khmer)
    pushProfile(g, 'social', {
      khmer: { h: 6, max: 125 },
      math: { h: 4, max: 75 },
      physics: { h: 1, max: 50 },
      chemistry: { h: 1, max: 50 },
      biology: { h: 1, max: 50 },
      earth: { h: 2, max: 50 },
      history: { h: 4, max: 75 },
      geography: { h: 4, max: 75 },
      morals: { h: 3, max: 75 },
      economics: { h: 2, max: 50 },
      english: { h: 2, max: 50 },
      ict: { h: 2, max: 50 },
      pe: { h: 1, max: 50 },
      agriculture: { h: 0, max: 50, enabled: false },
    });
  }

  return rows;
}
