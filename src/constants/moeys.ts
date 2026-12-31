import type {
  ClassLevelType,
  CurriculumProfile,
  DayOfWeek,
  MentionGrade,
  PeriodCode,
  SchoolClass,
  SchoolConfig,
  SubjectDef,
  TrackType,
} from '../types/school';

export const CLASS_LEVEL_TYPES: Array<'CL1' | 'CL2' | 'CL3'> = ['CL1', 'CL2', 'CL3'];

export function normalizeClassType(raw: string | undefined | null): ClassLevelType {
  const clean = String(raw ?? '').trim().toUpperCase();
  if (clean === 'CL1' || clean === 'CL2' || clean === 'CL3') return clean;
  const match = clean.match(/\(?(CL[123])\)?/);
  if (match) return match[1] as ClassLevelType;
  return '';
}

export function resolveClassType(
  cls: Pick<SchoolClass, 'grade' | 'classCode' | 'section' | 'classType'>
): ClassLevelType {
  if (cls.grade < 10) return '';
  const explicit = normalizeClassType(cls.classType);
  if (explicit) return explicit;
  return normalizeClassType(cls.classCode) || normalizeClassType(cls.section);
}

import type { AppLang } from '../i18n/translations';

export const SCHOOL_NAME_KM = 'វិទ្យាល័យ សុខអាន ត្រាំខ្នារ';
export const SCHOOL_NAME_EN = 'Sok An Tram Knar High School';
export const SCHOOL_NAME_ZH = '森安特朗克纳高中';
export const SCHOOL_LOGO_URL = `${import.meta.env.BASE_URL}assets/aistudio/image_83da4406.png`;

export function getSchoolName(lang: AppLang): string {
  if (lang === 'en') return SCHOOL_NAME_EN;
  if (lang === 'zh') return SCHOOL_NAME_ZH;
  return SCHOOL_NAME_KM;
}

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
  A3: { label: 'A3', shift: 'PM', time: '16:00–17:00', order: 8 },
};

export const TRACK_LABELS: Record<TrackType, { en: string; km: string; zh: string }> = {
  general: { en: 'General', km: 'ទូទៅ', zh: '普通班' },
  science: { en: 'Science', km: 'វិទ្យាសាស្ត្រ', zh: '理科' },
  social: { en: 'Social', km: 'វិទ្យាសាស្ត្រសង្គម', zh: '文科' },
};

export const ROLE_LABELS = {
  SUPER_ADMIN: { en: 'Super Admin', km: 'អ្នកគ្រប់គ្រងជាន់ខ្ពស់', zh: '超级管理员' },
  CO_ADMIN: { en: 'Co-Admin', km: 'អ្នកគ្រប់គ្រងរង', zh: '协同管理员' },
  PRINCIPAL: { en: 'Principal', km: 'នាយកសាលា', zh: '校长' },
  TEACHER: { en: 'Teacher', km: 'គ្រូបង្រៀន', zh: '教师' },
  STUDENT: { en: 'Student', km: 'សិស្ស', zh: '学生' },
} as const;

export function getTrackLabel(track: TrackType, lang: AppLang): string {
  return TRACK_LABELS[track][lang];
}

export function getRoleLabel(role: keyof typeof ROLE_LABELS, lang: AppLang): string {
  return ROLE_LABELS[role][lang];
}

export interface ExamTermDef {
  id: string;
  labelEn: string;
  labelKm: string;
  labelZh: string;
  semester: 1 | 2 | 'ANNUAL';
  isAggregate: boolean;
  constituentTerms?: string[];
}

export const EXAM_TERMS: ExamTermDef[] = [
  { id: 'nov', labelEn: 'November', labelKm: 'ខែវិច្ឆិកា', labelZh: '11月', semester: 1, isAggregate: false },
  { id: 'dec', labelEn: 'December', labelKm: 'ខែធ្នូ', labelZh: '12月', semester: 1, isAggregate: false },
  { id: 'jan', labelEn: 'January', labelKm: 'ខែមករា', labelZh: '1月', semester: 1, isAggregate: false },
  { id: 'feb', labelEn: 'February', labelKm: 'ខែកុម្ភៈ', labelZh: '2月', semester: 1, isAggregate: false },
  { id: 's1_exam', labelEn: 'Sem 1 Exam', labelKm: 'ប្រឡងឆមាសទី១', labelZh: '第一学期考试', semester: 1, isAggregate: false },
  {
    id: 's1_result',
    labelEn: 'Sem 1 Result',
    labelKm: 'ប្រចាំឆមាសទី១',
    labelZh: '第一学期总评',
    semester: 1,
    isAggregate: true,
    constituentTerms: ['nov', 'dec', 'jan', 'feb', 's1_exam'],
  },
  { id: 'apr', labelEn: 'April', labelKm: 'ខែមេសា', labelZh: '4月', semester: 2, isAggregate: false },
  { id: 'may', labelEn: 'May', labelKm: 'ខែឧសភា', labelZh: '5月', semester: 2, isAggregate: false },
  { id: 'jun', labelEn: 'June', labelKm: 'ខែមិថុនា', labelZh: '6月', semester: 2, isAggregate: false },
  { id: 'jul', labelEn: 'July', labelKm: 'ខែកក្កដា', labelZh: '7月', semester: 2, isAggregate: false },
  { id: 's2_exam', labelEn: 'Sem 2 Exam', labelKm: 'ប្រឡងឆមាសទី២', labelZh: '第二学期考试', semester: 2, isAggregate: false },
  {
    id: 's2_result',
    labelEn: 'Sem 2 Result',
    labelKm: 'ប្រចាំឆមាសទី២',
    labelZh: '第二学期总评',
    semester: 2,
    isAggregate: true,
    constituentTerms: ['apr', 'may', 'jun', 'jul', 's2_exam'],
  },
  {
    id: 'annual',
    labelEn: 'Annual Result',
    labelKm: 'ប្រចាំឆ្នាំ',
    labelZh: '学年总评',
    semester: 'ANNUAL',
    isAggregate: true,
    constituentTerms: ['s1_result', 's2_result'],
  },
];

export function getTermLabel(term: ExamTermDef | undefined, lang: AppLang): string {
  if (!term) return '';
  if (lang === 'en') return term.labelEn;
  if (lang === 'zh') return term.labelZh;
  return term.labelKm;
}

export const DEFAULT_SUBJECTS: SubjectDef[] = [
  { code: 'khmer', khmerName: 'ភាសាខ្មែរ', englishName: 'Khmer', maxScore: 100, requiresLab: false, group: 'core', isActive: true },
  { code: 'math', khmerName: 'គណិតវិទ្យា', englishName: 'Math', maxScore: 100, requiresLab: false, group: 'core', isActive: true },
  { code: 'physics', khmerName: 'រូបវិទ្យា', englishName: 'Physics', maxScore: 50, requiresLab: false, group: 'science', isActive: true },
  { code: 'chemistry', khmerName: 'គីមីវិទ្យា', englishName: 'Chemistry', maxScore: 50, requiresLab: false, group: 'science', isActive: true },
  { code: 'biology', khmerName: 'ជីវវិទ្យា', englishName: 'Biology', maxScore: 50, requiresLab: false, group: 'science', isActive: true },
  { code: 'history', khmerName: 'ប្រវត្តិវិទ្យា', englishName: 'History', maxScore: 50, requiresLab: false, group: 'social', isActive: true },
  { code: 'morals', khmerName: 'សីលធម៌-ពលរដ្ឋវិជ្ជា', englishName: 'Morality-Civics', maxScore: 50, requiresLab: false, group: 'social', isActive: true },
  { code: 'earth', khmerName: 'ផែនដីវិទ្យា', englishName: 'Earth Science', maxScore: 50, requiresLab: false, group: 'science', isActive: true },
  { code: 'geography', khmerName: 'ភូមិវិទ្យា', englishName: 'Geography', maxScore: 50, requiresLab: false, group: 'social', isActive: true },
  { code: 'home_ec', khmerName: 'គេហវិទ្យា', englishName: 'Home Economics', maxScore: 50, requiresLab: false, group: 'elective', isActive: true },
  { code: 'pe', khmerName: 'កីឡា', englishName: 'Sports', maxScore: 50, requiresLab: false, group: 'elective', isActive: true },
  { code: 'art', khmerName: 'សិល្បៈ', englishName: 'Art', maxScore: 50, requiresLab: false, group: 'elective', isActive: true },
  { code: 'ict', khmerName: 'ព័ត៌មានវិទ្យា', englishName: 'IT', maxScore: 50, requiresLab: true, group: 'elective', isActive: true },
  { code: 'economics', khmerName: 'សេដ្ឋកិច្ច', englishName: 'Economy', maxScore: 50, requiresLab: false, group: 'social', isActive: true },
  { code: 'agriculture', khmerName: 'កសិកម្ម', englishName: 'Agriculture', maxScore: 50, requiresLab: false, group: 'elective', isActive: true },
  { code: 'english', khmerName: 'ភាសាអង់គ្លេស', englishName: 'English', maxScore: 50, requiresLab: false, group: 'language', isActive: true },
];

export const KHMER_SUBJECT_SHORT_NAMES: Record<string, string> = {
  khmer: 'ខ្មែរ',
  math: 'គណិត',
  physics: 'រូប',
  chemistry: 'គីមី',
  biology: 'ជីវ',
  earth: 'ផែនដី',
  history: 'ប្រវត្តិ',
  geography: 'ភូមិ',
  morals: 'សីល',
  economics: 'សេដ្ឋ',
  english: 'អង់',
  ict: 'ព័ត៌.',
  pe: 'កីឡា',
  agriculture: 'កសិ',
  home_ec: 'គេហ',
  art: 'សិល្បៈ',
};

export const ENGLISH_SUBJECT_SHORT_NAMES: Record<string, string> = {
  khmer: 'Khmer',
  math: 'Math',
  physics: 'Phys',
  chemistry: 'Chem',
  biology: 'Bio',
  earth: 'Earth',
  history: 'Hist',
  geography: 'Geog',
  morals: 'Civic',
  economics: 'Econ',
  english: 'Eng',
  ict: 'IT',
  pe: 'Sport',
  agriculture: 'Agri',
  home_ec: 'Home',
  art: 'Art',
};

export const CHINESE_SUBJECT_NAMES: Record<string, string> = {
  khmer: '高棉语',
  math: '数学',
  physics: '物理',
  chemistry: '化学',
  biology: '生物',
  earth: '地球科学',
  history: '历史',
  geography: '地理',
  morals: '道德与公民',
  economics: '经济学',
  english: '英语',
  ict: '信息技术',
  pe: '体育',
  agriculture: '农业',
  home_ec: '家政',
  art: '艺术',
};

export const CHINESE_SUBJECT_SHORT_NAMES: Record<string, string> = {
  khmer: '高棉',
  math: '数学',
  physics: '物理',
  chemistry: '化学',
  biology: '生物',
  earth: '地科',
  history: '历史',
  geography: '地理',
  morals: '公民',
  economics: '经济',
  english: '英语',
  ict: '信息',
  pe: '体育',
  agriculture: '农业',
  home_ec: '家政',
  art: '艺术',
};

export function getKhmerShortSubjectName(subject: Pick<SubjectDef, 'code' | 'khmerName'>): string {
  return KHMER_SUBJECT_SHORT_NAMES[subject.code] || subject.khmerName;
}

export function getLocalizedSubjectName(
  subject: Pick<SubjectDef, 'code' | 'khmerName' | 'englishName'>,
  lang: AppLang,
  short = false
): string {
  if (lang === 'en') {
    return short
      ? ENGLISH_SUBJECT_SHORT_NAMES[subject.code] || subject.englishName.slice(0, 5)
      : subject.englishName;
  }
  if (lang === 'zh') {
    return short
      ? CHINESE_SUBJECT_SHORT_NAMES[subject.code] || CHINESE_SUBJECT_NAMES[subject.code] || subject.englishName
      : CHINESE_SUBJECT_NAMES[subject.code] || subject.englishName;
  }
  return short
    ? KHMER_SUBJECT_SHORT_NAMES[subject.code] || subject.khmerName
    : subject.khmerName;
}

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
  'កសិកម្ម': 'agriculture',
  'កសិកម្ម/សិល្បៈ': 'agriculture',
  art: 'art',
  'សិល្បៈ': 'art',
  home_ec: 'home_ec',
  'គេហវិទ្យា': 'home_ec',
  'គេហកិច្ច': 'home_ec',
};

export const DEFAULT_CONFIG: SchoolConfig = {
  activeAcademicYear: '2026-2027',
  academicYears: ['2024-2025', '2025-2026', '2026-2027'],
  activeSemester: 1,
  lockedTerms: [],
  morningPeriods: 4, // Official Morning Shift: 07:00–11:00 (M1–M4)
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
  { labelKm: string; labelEn: string; labelZh: string; textClass: string; bgClass: string; barColor: string }
> = {
  A: { labelKm: 'ល្អប្រសើរ', labelEn: 'Excellent', labelZh: '优秀', textClass: 'text-emerald-700', bgClass: 'bg-emerald-50', barColor: '#059669' },
  B: { labelKm: 'ល្អណាស់', labelEn: 'Very Good', labelZh: '良好', textClass: 'text-teal-700', bgClass: 'bg-teal-50', barColor: '#0D9488' },
  C: { labelKm: 'ល្អ', labelEn: 'Good', labelZh: '中上', textClass: 'text-sky-700', bgClass: 'bg-sky-50', barColor: '#0284C7' },
  D: { labelKm: 'ល្អបង្គួរ', labelEn: 'Fairly Good', labelZh: '中等', textClass: 'text-amber-700', bgClass: 'bg-amber-50', barColor: '#D97706' },
  E: { labelKm: 'មធ្យម', labelEn: 'Average', labelZh: '及格', textClass: 'text-orange-700', bgClass: 'bg-orange-50', barColor: '#EA580C' },
  F: { labelKm: 'ធ្លាក់', labelEn: 'Fail', labelZh: '不及格', textClass: 'text-rose-700', bgClass: 'bg-rose-50', barColor: '#DC2626' },
};

export function getMentionLabel(grade: MentionGrade, lang: AppLang): string {
  if (lang === 'en') return MENTION_META[grade].labelEn;
  if (lang === 'zh') return MENTION_META[grade].labelZh;
  return MENTION_META[grade].labelKm;
}

/** Official MoEYS 50-point scale mention evaluation */
export function getMoeysMentionFrom50(avg50: number): MentionGrade {
  const v = avg50 + 1e-9;
  if (v >= 45) return 'A';
  if (v >= 40) return 'B';
  if (v >= 35) return 'C';
  if (v >= 30) return 'D';
  if (v >= 25) return 'E';
  return 'F';
}

export function getSubjectMention(score: number, maxScore: number): MentionGrade {
  if (maxScore <= 0) return 'F';
  const scaled50 = (score / maxScore) * 50;
  return getMoeysMentionFrom50(scaled50);
}

/** Generate official school Curriculum Profiles (Grades 7-12) matching MoEYS / school max score tables */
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
        classType: '',
        subjectCode: sub.code,
        weeklyHours: cfg.h,
        maxScore: cfg.max,
        isEnabled: cfg.enabled ?? cfg.h > 0,
      });
    }
  };

  // Grades 7-8 General — 14 subjects, Total Max 800, Coefficient 16
  for (const g of [7, 8]) {
    pushProfile(g, 'general', {
      khmer: { h: 6, max: 100 },
      math: { h: 6, max: 100 },
      physics: { h: 2, max: 50 },
      chemistry: { h: 2, max: 50 },
      biology: { h: 2, max: 50 },
      history: { h: 2, max: 50 },
      morals: { h: 2, max: 50 },
      earth: { h: 1, max: 50 },
      geography: { h: 2, max: 50 },
      home_ec: { h: 1, max: 50 },
      pe: { h: 1, max: 50 },
      art: { h: 1, max: 50 },
      agriculture: { h: 1, max: 50 },
      english: { h: 2, max: 50 },
      ict: { h: 0, max: 50, enabled: false },
      economics: { h: 0, max: 50, enabled: false },
    });
  }

  // Grade 9 General — 14 subjects, Total Max 670, Coefficient 13.4
  pushProfile(9, 'general', {
    khmer: { h: 6, max: 100 },
    math: { h: 6, max: 100 },
    physics: { h: 2, max: 35 },
    chemistry: { h: 2, max: 25 },
    biology: { h: 2, max: 35 },
    history: { h: 2, max: 33 },
    morals: { h: 2, max: 35 },
    earth: { h: 1, max: 25 },
    geography: { h: 2, max: 32 },
    home_ec: { h: 1, max: 50 },
    pe: { h: 1, max: 50 },
    art: { h: 1, max: 50 },
    agriculture: { h: 1, max: 50 },
    english: { h: 2, max: 50 },
    ict: { h: 0, max: 50, enabled: false },
    economics: { h: 0, max: 50, enabled: false },
  });

  // Grade 10 General — 14 subjects, Total Max 850, Coefficient 17
  pushProfile(10, 'general', {
    khmer: { h: 5, max: 150 },
    math: { h: 5, max: 150 },
    physics: { h: 2, max: 50 },
    chemistry: { h: 2, max: 37 },
    biology: { h: 2, max: 38 },
    history: { h: 2, max: 37 },
    ict: { h: 2, max: 50 },
    morals: { h: 2, max: 38 },
    earth: { h: 1, max: 25 },
    geography: { h: 2, max: 38 },
    home_ec: { h: 1, max: 37 },
    pe: { h: 1, max: 50 },
    agriculture: { h: 1, max: 50 },
    english: { h: 3, max: 100 },
    art: { h: 0, max: 50, enabled: false },
    economics: { h: 0, max: 50, enabled: false },
  });

  // Grades 11-12 Science (incl. 12A) — 14 subjects, Total Max 875, Coefficient 17.5
  for (const g of [11, 12]) {
    pushProfile(g, 'science', {
      khmer: { h: 4, max: 75 },
      math: { h: 6, max: 125 },
      physics: { h: 4, max: 75 },
      chemistry: { h: 4, max: 75 },
      biology: { h: 3, max: 75 },
      history: { h: 2, max: 50 },
      ict: { h: 2, max: 50 },
      morals: { h: 1, max: 50 },
      earth: { h: 1, max: 50 },
      geography: { h: 1, max: 50 },
      pe: { h: 1, max: 50 },
      economics: { h: 1, max: 50 },
      agriculture: { h: 1, max: 50 },
      english: { h: 2, max: 50 },
      home_ec: { h: 0, max: 50, enabled: false },
      art: { h: 0, max: 50, enabled: false },
    });

    // Grades 11-12 Social Science (incl. 12B–12F(CL2)) — 14 subjects, Total Max 875, Coefficient 17.5
    pushProfile(g, 'social', {
      khmer: { h: 6, max: 125 },
      math: { h: 4, max: 75 },
      physics: { h: 1, max: 50 },
      chemistry: { h: 1, max: 50 },
      biology: { h: 1, max: 50 },
      history: { h: 4, max: 75 },
      ict: { h: 2, max: 50 },
      morals: { h: 3, max: 75 },
      earth: { h: 2, max: 50 },
      geography: { h: 4, max: 75 },
      pe: { h: 1, max: 50 },
      economics: { h: 2, max: 50 },
      agriculture: { h: 1, max: 50 },
      english: { h: 2, max: 50 },
      home_ec: { h: 0, max: 50, enabled: false },
      art: { h: 0, max: 50, enabled: false },
    });
  }

  return rows;
}

/** Merge official max-score preset into existing Subjects & CurriculumProfiles without losing custom subjects or CL overrides */
export function applyOfficialMaxScoresPreset(
  existingSubjects: SubjectDef[],
  existingCurriculum: CurriculumProfile[]
): { subjects: SubjectDef[]; curriculum: CurriculumProfile[] } {
  const subjectMap = new Map<string, SubjectDef>();
  for (const s of existingSubjects) {
    subjectMap.set(s.code, { ...s });
  }
  for (const def of DEFAULT_SUBJECTS) {
    if (!subjectMap.has(def.code)) {
      subjectMap.set(def.code, { ...def });
    }
  }

  const preset = buildDefaultCurriculumProfiles();
  const currMap = new Map<string, CurriculumProfile>();
  for (const p of existingCurriculum) {
    const ct = normalizeClassType(p.classType);
    currMap.set(`${p.grade}|${p.track}|${ct}|${p.subjectCode}`, { ...p, classType: ct });
  }
  for (const p of preset) {
    currMap.set(`${p.grade}|${p.track}||${p.subjectCode}`, p);
  }

  const curriculum = Array.from(currMap.values()).sort(
    (a, b) =>
      a.grade - b.grade ||
      a.track.localeCompare(b.track) ||
      normalizeClassType(a.classType).localeCompare(normalizeClassType(b.classType)) ||
      a.subjectCode.localeCompare(b.subjectCode)
  );

  return {
    subjects: Array.from(subjectMap.values()),
    curriculum,
  };
}
