export type TrackType = 'general' | 'science' | 'social';
export type ClassLevelType = '' | 'CL1' | 'CL2' | 'CL3';
export type ShiftType = 'AM' | 'PM' | 'BOTH';
export type ClassStatus = 'ACTIVE' | 'SUSPENDED';
export type GenderType = 'M' | 'F';
export type MentionGrade = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
export type UserRole = 'SUPER_ADMIN' | 'CO_ADMIN' | 'PRINCIPAL' | 'TEACHER' | 'STUDENT';
export type AccountSource = 'ACTIVE' | 'PRE_AUTH';
export type DayOfWeek = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';
export type PeriodCode = 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'A1' | 'A2' | 'A3';

export interface SchoolClass {
  classCode: string;
  grade: number; // 7..12
  section: string;
  track: TrackType;
  classType?: ClassLevelType; // Optional CL1/CL2/CL3 for Grades 10-12
  shift: ShiftType;
  status: ClassStatus;
  homeroomTeacherId: string;
  maxStudents: number;
  academicYear: string;
  roomName: string;
}

export interface Student {
  studentId: string; // StudentCode
  khmerName: string; // FullNameKh
  englishName: string; // FullNameEn
  gender: GenderType; // Gender
  dob: string; // DateOfBirth
  grade: number; // Grade
  classCode: string; // Class
  guardianName: string; // GuardianName
  guardianPhone: string; // GuardianPhone
  status: 'ACTIVE' | 'INACTIVE' | 'TRANSFERRED'; // Status (exported lowercase)
  phone: string; // alias kept in sync with guardianPhone for auth/legacy modules
}

export interface SubjectDef {
  code: string;
  khmerName: string;
  englishName: string;
  maxScore: number;
  requiresLab: boolean;
  group: 'core' | 'science' | 'social' | 'language' | 'elective';
  isActive: boolean;
}

export interface CurriculumProfile {
  grade: number;
  track: TrackType;
  classType?: ClassLevelType; // '' (default for grade+track) or specific CL1/CL2/CL3 override
  subjectCode: string;
  weeklyHours: number;
  maxScore: number;
  isEnabled: boolean;
}

export type TeacherStatus = 'active' | 'inactive';

export interface TeacherProfile {
  teacherId: string;
  familyName: string;
  givenName: string;
  fullName: string; // គោត្តនាម និងនាម (exact display name)
  khmerName: string; // kept in sync with fullName for legacy components
  englishName: string;
  gender: GenderType | '';
  dob: string; // formatted e.g. 8/3/1988 or empty
  phone: string;
  specialization: string; // ឯកទេស e.g. អក្សរសាស្ត្រខ្មែរ(Khmer)
  subject: string; // មុខវិជ្ជា e.g. ភាសាខ្មែរ or canonical code
  position: string; // តួនាទី e.g. បង្រៀន
  department: string; // ផ្នែក e.g. បង្រៀន
  academicYear: string; // e.g. 2026-2027
  teachingClasses: string[]; // exact class codes (union of all assigned classes, stored semicolon-delimited in CSV & Sheets)
  subjectClassMap?: Record<string, string[]>; // optional per-subject class assignment map (subjectCode -> classCodes[])
  status: TeacherStatus; // active (កំពុងបង្រៀន) | inactive
  // Operational fields for Account Sync & Auto-Timetable
  email: string;
  homeroomClass: string;
  grade: number;
  workingDays: DayOfWeek[];
  shift: ShiftType;
  maxWeeklyHours: number;
  manualLock: boolean;
  role: UserRole;
  // MoEYS SLP EdTech official fields
  civilServantId?: string; // អត្តលេខមន្ត្រីរាជការ (10-digit optional)
  slpRole?: string; // មុខតំណែង (Role) from បញ្ជីជម្រើស
  staffFramework?: string; // ក្របខ័ណ្ឌ (Staff framework *) from បញ្ជីជម្រើស
  specialty1?: string; // ឯកទេសទី១ (Specialty 1) from បញ្ជីជម្រើស
  // HR civil servant personnel fields
  joinDate?: string; // ថ្ងៃខែឆ្នាំចូលបម្រើការងារ
  salaryRank?: string; // កាំប្រាក់ e.g. ក.១.៣, ខ.២.២
  degree?: string; // សញ្ញាប័ត្រ e.g. បរិញ្ញាបត្រជាន់ខ្ពស់
  notes?: string; // ផ្សេងៗ e.g. រៀនបន្តរ
}

export interface UserAccountRecord {
  uid: string;
  email: string;
  username?: string; // normalized phone number for teacher login (falls back to teacherId)
  passwordHash?: string; // SHA-256 salted hash (default password '123' hashed on creation)
  mustChangePassword?: boolean;
  displayName: string;
  role: UserRole;
  teacherId: string;
  assignedClasses: string[];
  assignedSubjects: string[];
  assignedSubject: string;
  subjectClassMap: Record<string, string[]>;
  status: 'ACTIVE' | 'INVITED' | 'DISABLED';
  source: AccountSource;
}

export interface ScoreRecord {
  academicYear: string;
  classCode: string;
  termId: string;
  studentId: string;
  subjectCode: string;
  score: number;
  updatedAt: string;
  updatedBy: string;
}

export interface TimetableSlot {
  semester: 1 | 2;
  id: string;
  classCode: string;
  subjectCode: string;
  teacherId: string;
  day: DayOfWeek;
  period: PeriodCode;
  roomId: string;
  duration: 1 | 2;
  isPinned: boolean;
  isManualLock: boolean;
}

export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'EXCUSED' | 'LATE';

export interface AttendanceRecord {
  date: string; // YYYY-MM-DD
  classCode: string;
  studentId: string;
  status: AttendanceStatus;
  note: string;
  updatedBy: string;
}

export interface SchoolConfig {
  activeAcademicYear: string;
  academicYears: string[];
  activeSemester: 1 | 2;
  lockedTerms: string[]; // termIds or 'SEM_1' / 'SEM_2'
  morningPeriods: 4 | 5; // 4 = 07:00-11:00 (official AM), 5 = optional legacy M5 extension
  labRooms: string[]; // e.g. ['LAB_1', 'LAB_2']
  allowSplit2h: boolean;
  restrictIctToHighSchool: boolean;
  allowIctTheoryInHomeroom: boolean;
  schoolNameKm: string;
  schoolNameEn: string;
  appsScriptUrl?: string;
}

export interface SchoolDatabase {
  spreadsheetId: string;
  spreadsheetTitle: string;
  classes: SchoolClass[];
  students: Student[];
  subjects: SubjectDef[];
  curriculum: CurriculumProfile[];
  teachers: TeacherProfile[];
  accounts: UserAccountRecord[];
  scores: ScoreRecord[];
  timetable: TimetableSlot[];
  attendance: AttendanceRecord[];
  config: SchoolConfig;
  lastSyncedAt: string;
}

export interface ExamFilterState {
  gradeFilter: 'ALL' | number;
  classSelection: string; // 'ALL' | 'ALL_GRADE_7' ... | classCode
  trackFilter: 'ALL' | TrackType;
  semesterFilter: 'ALL' | 1 | 2;
  termId: string;
  subjectFilter: string; // 'ALL' | subjectCode
  genderFilter: 'ALL' | GenderType;
  mentionFilter: 'ALL' | MentionGrade;
  passFailFilter: 'ALL' | 'pass' | 'fail' | 'no_score';
  topNFilter: 'ALL' | 3 | 5 | 10;
  studentSearch: string;
}

export interface EvaluatedStudentRow {
  student: Student;
  schoolClass: SchoolClass;
  classCode: string;
  track: TrackType;
  subjectScores: Record<string, number | null>;
  subjectMaxes: Record<string, number>;
  subjectMentions: Record<string, MentionGrade | null>;
  enabledSubjects: string[];
  activeSubjectCount: number;
  divisor: number;
  total: number | null;
  average: number | null; // 0..50 MoEYS scale
  mention: MentionGrade | null;
  status: 'pass' | 'fail' | 'no_score';
  // Focused subject fields (when subjectFilter !== 'ALL')
  subjectScore: number | null;
  subjectMax: number | null;
  subjectNormalized50: number | null;
  subjectMention: MentionGrade | null;
  subjectStatus: 'pass' | 'fail' | 'no_score';
  // Ranks computed across scoped cohort BEFORE display filters
  overallRank: number | null;
  focusedRank: number | null;
  activeRank: number | null;
  activeMention: MentionGrade | null;
  activeStatus: 'pass' | 'fail' | 'no_score';
}

export interface ClassBreakdownRow {
  schoolClass: SchoolClass;
  classCode: string;
  track: TrackType;
  totalStudents: number;
  females: number;
  evaluated: number;
  passed: number;
  failed: number;
  noScore: number;
  femalesPassed: number;
  passRate: number;
  avgScore: number | null;
  highestScore: number | null;
  topStudentName: string;
  topStudentId: string;
  mentions: Record<MentionGrade, { total: number; female: number }>;
}

export interface SubjectAFSummaryRow {
  subject: SubjectDef;
  evaluated: number;
  totalStudents: number;
  meanScore: number | null;
  passRate: number;
  mentions: Record<MentionGrade, { total: number; female: number }>;
}

export interface TeacherAccountMismatch {
  key: string;
  teacher: TeacherProfile | null;
  activeAccount: UserAccountRecord | null;
  preAuthAccount: UserAccountRecord | null;
  matchType: 'teacherId' | 'name' | 'unlinked';
  sourceOfTruth: 'teacher' | 'account';
  currentTeacherClasses: string[];
  currentAccountClasses: string[];
  currentTeacherSubject: string;
  currentAccountSubjects: string[];
  targetClasses: string[];
  targetSubjects: string[];
  reasons: string[];
}

export interface FeasibilityIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  category: 'SHIFT_CAPACITY' | 'LAB_CAPACITY' | 'TEACHER_DAYS' | 'TEACHER_CAP' | 'CURRICULUM';
  title: string;
  detail: string;
  suggestion: string;
  affectedId?: string;
  code?: string;
  params?: Record<string, string | number>;
}

export interface FeasibilityAudit {
  isFeasible: boolean;
  errorCount: number;
  warningCount: number;
  totalLabHoursDemand: number;
  totalLabHoursSupply: number;
  syncedTeacherAssignments?: number;
  activeTeacherCount?: number;
  unassignedCount?: number;
  weeklyDeficitCount?: number;
  weeklySurplusCount?: number;
  issues: FeasibilityIssue[];
  classLoads: Array<{
    classCode: string;
    grade: number;
    track: TrackType;
    shift: ShiftType;
    demandHours: number;
    supplyHours: number;
    overloaded: boolean;
    weeklyStatus?: 'ok' | 'deficit' | 'surplus';
    weeklyDiff?: number;
  }>;
  teacherLoads: Array<{
    teacherId: string;
    name: string;
    assignedHours: number;
    assignedBlocks: number;
    availableDays: number;
    availableHours: number;
    maxWeeklyHours: number;
    overCap: boolean;
    dayConflict: boolean;
  }>;
}

export interface DailyComplianceEntry {
  classCode: string;
  grade: number;
  days: Record<DayOfWeek, number>;
  weeklyTotal: number;
  underDays: DayOfWeek[];
  overDays: DayOfWeek[];
}

export interface TimetableRunResult {
  slots: TimetableSlot[];
  placedBlocks: number;
  totalBlocks: number;
  placedHours?: number;
  totalHours?: number;
  unplaced: Array<{
    classCode: string;
    subjectCode: string;
    teacherId: string;
    teacherName?: string;
    teacherShift?: ShiftType;
    teacherDaysCount?: number;
    teacherAssignedHours?: number;
    teacherOpenHours?: number;
    diagDetail?: string;
    duration: 1 | 2;
    reason: string;
    reasonCode?:
      | 'NO_LAB_SLOT'
      | 'SATURATED'
      | 'DAILY_MAX'
      | 'TEACHER_OVER_OPEN_HOURS'
      | 'TEACHER_SHIFT_LIMITED';
  }>;
  swapRecoveries: number;
  splitFallbacks: number;
  lastResortA3Count?: number;
  hardConflicts: number;
  teacherIdleGaps: number;
  softPenaltyScore: number;
  dayDistribution: Record<DayOfWeek, number>;
  dailyCompliance?: DailyComplianceEntry[];
  elapsedMs: number;
}
