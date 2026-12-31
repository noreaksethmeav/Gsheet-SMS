import { DEFAULT_CONFIG, DEFAULT_SUBJECTS, buildDefaultCurriculumProfiles } from '../constants/moeys';
import { ensureAllTeachersHaveLogins } from '../utils/teacherSync';
import { getOfficialTeachersRoster } from './officialTeachers';
import { normalizeSingleHomeroomClass } from '../utils/homeroomAssignments';
import type {
  SchoolClass,
  SchoolConfig,
  ScoreRecord,
  Student,
  TeacherProfile,
  TimetableSlot,
  UserAccountRecord,
} from '../types/school';

/**
 * Generates the official Sok An Tram Knar High School 39-section structure
 * (Grades 7–12) plus starter sample data ONLY when an authenticated user
 * explicitly requests initializing their new Google Sheets database with starter data.
 */
export function buildStarterSchoolBlueprint(ownerEmail: string, ownerName: string): {
  classes: SchoolClass[];
  students: Student[];
  teachers: TeacherProfile[];
  accounts: UserAccountRecord[];
  scores: ScoreRecord[];
  timetable: TimetableSlot[];
  config: SchoolConfig;
} {
  const year = DEFAULT_CONFIG.activeAcademicYear;

  const gradeSections: Array<{ grade: number; sections: string[]; shift: 'AM' | 'PM' | 'BOTH'; trackForSection: (sec: string) => 'general' | 'science' | 'social' }> = [
    { grade: 7, sections: ['A', 'B', 'C', 'D', 'E', 'F'], shift: 'AM', trackForSection: () => 'general' },
    { grade: 8, sections: ['A', 'B', 'C', 'D', 'E', 'F'], shift: 'AM', trackForSection: () => 'general' },
    { grade: 9, sections: ['A', 'B', 'C', 'D', 'E', 'F'], shift: 'AM', trackForSection: () => 'general' },
    { grade: 10, sections: ['A', 'B', 'C', 'D', 'E', 'F', 'G(CL1)'], shift: 'BOTH', trackForSection: () => 'general' },
    { grade: 11, sections: ['A', 'B', 'C', 'D', 'E', 'F', 'G'], shift: 'BOTH', trackForSection: (s) => (['A', 'B', 'C', 'D'].includes(s) ? 'science' : 'social') },
    { grade: 12, sections: ['A', 'B', 'C', 'D', 'E', 'F(CL2)', 'G'], shift: 'BOTH', trackForSection: (s) => (['A', 'B', 'C', 'D'].includes(s) ? 'science' : 'social') },
  ];

  // Exactly 39 sections (6+6+6+7+7+7 = 39)
  const classes: SchoolClass[] = [];
  let roomNum = 101;
  for (const gs of gradeSections) {
    for (const sec of gs.sections) {
      const code = `${gs.grade}${sec}`;
      classes.push({
        classCode: code,
        grade: gs.grade,
        section: sec,
        track: gs.trackForSection(sec),
        shift: gs.shift,
        status: 'ACTIVE',
        homeroomTeacherId: '',
        maxStudents: 45,
        academicYear: year,
        roomName: `RM-${roomNum++}`,
      });
    }
  }

  const khmerFirstM = ['សុខា', 'វណ្ណា', 'ដារ៉ា', 'វិចិត្រ', 'សំបូរ', 'ចាន់ថន', 'រិទ្ធី', 'ពិសិដ្ឋ', 'បញ្ញា', 'សីហា'];
  const khmerFirstF = ['ស្រីលក្ខណ៍', 'កញ្ញា', 'ស្រីពៅ', 'ម៉ាលីស', 'ចរិយា', 'ស្រីណែត', 'ធីតា', 'សោភា', 'នីតា', 'រតនា'];
  const khmerLast = ['ចាន់', 'សុខ', 'លី', 'ហេង', 'គឹម', 'ជា', 'អ៊ុំ', 'ម៉ៅ', 'កែវ', 'សែម'];
  const enFirstM = ['Sokha', 'Vanna', 'Dara', 'Vichet', 'Sambor', 'Chanthon', 'Rithy', 'Piseth', 'Panha', 'Seyha'];
  const enFirstF = ['Sreyleak', 'Kagna', 'Sreypov', 'Malis', 'Chariya', 'Sreynet', 'Thida', 'Sophea', 'Nita', 'Ratana'];
  const enLast = ['Chan', 'Sok', 'Ly', 'Heng', 'Kim', 'Chea', 'Oum', 'Mao', 'Keo', 'Sem'];

  // Create realistic sample students across Grades 7–12 (focused cohort across 9 key rooms so Sheets stays crisp & fast)
  const seededRooms = ['7A', '8A', '9A', '10D', '10G(CL1)', '11A', '11E', '12A', '12F(CL2)'];
  const students: Student[] = [];
  let sid = 1001;
  seededRooms.forEach((cc, rIdx) => {
    const count = 12;
    for (let i = 0; i < count; i++) {
      const isF = i % 2 === 1;
      const lIdx = (rIdx * 3 + i) % khmerLast.length;
      const fIdx = (rIdx * 2 + i) % 10;
      const idStr = `S${sid++}`;
      const gradeNum = Number(cc.match(/^(\d+)/)?.[1]) || 7;
      const phoneStr = `012${100000 + sid}`;
      students.push({
        studentId: idStr,
        khmerName: `${khmerLast[lIdx]} ${isF ? khmerFirstF[fIdx] : khmerFirstM[fIdx]}`,
        englishName: `${enLast[lIdx]} ${isF ? enFirstF[fIdx] : enFirstM[fIdx]}`,
        gender: isF ? 'F' : 'M',
        dob: `200${Math.min(9, 12 - Math.floor(rIdx / 2))}-0${(i % 9) + 1}-1${i % 9}`,
        grade: gradeNum,
        classCode: cc,
        guardianName: '',
        guardianPhone: phoneStr,
        status: 'ACTIVE',
        phone: phoneStr,
      });
    }
  });

  // Load exact 54 official teachers from attached teachers_export CSV
  const teachers: TeacherProfile[] = getOfficialTeachersRoster();

  // Assign homeroomTeacherIds (strict 1-to-1: 1 teacher ↔ 1 class)
  for (const t of teachers) {
    const hrCode = normalizeSingleHomeroomClass(t.homeroomClass);
    if (!hrCode) continue;
    const cls = classes.find(
      (c) =>
        !c.homeroomTeacherId &&
        (c.classCode.toUpperCase() === hrCode ||
          c.classCode.toUpperCase().replace(/\(CL\d+\)$/i, '') === hrCode)
    );
    if (cls) cls.homeroomTeacherId = t.teacherId;
  }

  const accounts: UserAccountRecord[] = [
    {
      uid: 'u-owner',
      email: ownerEmail,
      displayName: ownerName || 'School Administrator',
      role: 'SUPER_ADMIN',
      teacherId: '',
      assignedClasses: ['ALL'],
      assignedSubjects: [],
      assignedSubject: '',
      subjectClassMap: {},
      status: 'ACTIVE',
      source: 'ACTIVE',
    },
    // Intentional mismatch #1: account has stale leftover '12B' & 'ALL'
    {
      uid: 'u-2400002',
      email: 'thai.muong@school.edu.kh',
      displayName: 'មួង ថៃ',
      role: 'TEACHER',
      teacherId: '2400002',
      assignedClasses: ['7A', '7B', '11A', '12B', 'ALL'],
      assignedSubjects: ['khmer'],
      assignedSubject: 'khmer',
      subjectClassMap: { khmer: ['7A', '7B', '11A', '12B'] },
      status: 'ACTIVE',
      source: 'ACTIVE',
    },
    // Pre-auth invite mismatch for 2400002
    {
      uid: 'pre-2400002',
      email: 'thai.muong@school.edu.kh',
      displayName: 'មួង ថៃ',
      role: 'TEACHER',
      teacherId: '2400002',
      assignedClasses: ['7A', '7B'],
      assignedSubjects: ['khmer'],
      assignedSubject: 'khmer',
      subjectClassMap: {},
      status: 'INVITED',
      source: 'PRE_AUTH',
    },
    // In sync: 2400003
    {
      uid: 'u-2400003',
      email: 'noreakseth.meav@school.edu.kh',
      displayName: 'មៀវ នរៈសិទ្ធិ',
      role: 'TEACHER',
      teacherId: '2400003',
      assignedClasses: ['11A', '11B', '11C', '11D', '11E'],
      assignedSubjects: ['ict'],
      assignedSubject: 'ict',
      subjectClassMap: { ict: ['11A', '11B', '11C', '11D', '11E'] },
      status: 'ACTIVE',
      source: 'ACTIVE',
    },
    // Intentional mismatch #2: 2400005 missing explicit teacherId link & missing 12F
    {
      uid: 'u-2400005',
      email: 'chet.thy@school.edu.kh',
      displayName: 'ធី ចិត្រ',
      role: 'TEACHER',
      teacherId: '',
      assignedClasses: ['11A', '11B', '11C', '12E'],
      assignedSubjects: ['math'],
      assignedSubject: 'math',
      subjectClassMap: { math: ['11A', '11B', '11C', '12E'] },
      status: 'ACTIVE',
      source: 'ACTIVE',
    },
  ];

  // Generate realistic deterministic scores for Semester 1 (nov, dec) & s1_exam so Ranking, A-F, and aggregates work immediately
  const curriculum = buildDefaultCurriculumProfiles();
  const scores: ScoreRecord[] = [];
  const terms = ['nov', 'dec', 's1_exam', 'apr', 's2_exam'];
  const nowIso = new Date().toISOString();

  // Deterministic pseudo-random helper
  const hash = (seed: number) => {
    const x = Math.sin(seed * 9301 + 49297) * 233280;
    return x - Math.floor(x);
  };

  students.forEach((st, sIdx) => {
    const cls = classes.find((c) => c.classCode === st.classCode);
    if (!cls) return;
    const enabledProfs = curriculum.filter(
      (p) => p.grade === cls.grade && p.track === cls.track && p.isEnabled
    );
    // Give each student a baseline ability factor spanning A through F
    const baseAbility = 0.36 + hash(sIdx + 17) * 0.62;
    terms.forEach((termId, tIdx) => {
      enabledProfs.forEach((prof, pIdx) => {
        const sub = DEFAULT_SUBJECTS.find((s) => s.code === prof.subjectCode);
        if (!sub) return;
        const max = prof.maxScore || sub.maxScore;
        const jitter = (hash((sIdx + 1) * 31 + (tIdx + 1) * 13 + pIdx * 7) - 0.5) * 0.22;
        const ratio = Math.max(0.18, Math.min(0.99, baseAbility + jitter));
        const val = Math.round(ratio * max);
        scores.push({
          academicYear: year,
          classCode: cls.classCode,
          termId,
          studentId: st.studentId,
          subjectCode: sub.code,
          score: val,
          updatedAt: nowIso,
          updatedBy: ownerEmail,
        });
      });
    });
  });

  // Auto-provision login accounts (phone as username + hashed default pwd '123') for all 54 teachers
  const syncedAccounts = ensureAllTeachersHaveLogins(teachers, accounts, DEFAULT_SUBJECTS).accounts;

  return {
    classes,
    students,
    teachers,
    accounts: syncedAccounts,
    scores,
    timetable: [],
    config: DEFAULT_CONFIG,
  };
}

/** Minimal empty schema (zero sample students/teachers) for clean fresh setup */
export function buildEmptySchoolBlueprint(ownerEmail: string, ownerName: string) {
  return {
    classes: [] as SchoolClass[],
    students: [] as Student[],
    teachers: [] as TeacherProfile[],
    accounts: [
      {
        uid: 'u-owner',
        email: ownerEmail,
        displayName: ownerName || 'School Administrator',
        role: 'SUPER_ADMIN' as const,
        teacherId: '',
        assignedClasses: ['ALL'],
        assignedSubjects: [],
        assignedSubject: '',
        subjectClassMap: {},
        status: 'ACTIVE' as const,
        source: 'ACTIVE' as const,
      },
    ],
    scores: [] as ScoreRecord[],
    timetable: [] as TimetableSlot[],
    config: DEFAULT_CONFIG,
  };
}
