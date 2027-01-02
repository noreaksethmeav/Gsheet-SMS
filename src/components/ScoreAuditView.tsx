import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Grid3X3,
  ImageDown,
  List,
  Printer,
  RotateCcw,
  Search,
  Table2,
  X,
} from 'lucide-react';
import {
  EXAM_TERMS,
  getLocalizedSubjectName,
  getSchoolName,
  getTermLabel,
  getTrackLabel,
} from '../constants/moeys';
import { useLanguage } from '../i18n/LanguageContext';
import { getClassCurriculum } from '../utils/analytics';
import { downloadCsv, downloadWorkbook } from '../utils/exports';
import { exportElementToJpeg } from '../utils/pdfExport';
import type {
  SchoolClass,
  SchoolDatabase,
  Student,
  SubjectDef,
  TeacherProfile,
  TrackType,
} from '../types/school';
import { ConfirmModal } from './ConfirmModal';

type AuditViewMode = 'summary' | 'matrix' | 'detail';
type CompletionStatus = 'ALL' | 'complete' | 'partial' | 'not_started' | 'incomplete';
type SortMode = 'class_asc' | 'pct_asc' | 'pct_desc' | 'missing_desc';

interface SubjectCellAudit {
  subject: SubjectDef;
  maxScore: number;
  expected: number;
  entered: number;
  missing: number;
  pct: number;
  status: 'complete' | 'partial' | 'not_started' | 'empty';
  teacherName: string;
  teacherPhone: string;
  missingStudents: Student[];
}

interface ClassAuditRow {
  schoolClass: SchoolClass;
  classCode: string;
  grade: number;
  track: TrackType;
  students: Student[];
  studentCount: number;
  subjectCount: number;
  expected: number;
  entered: number;
  missing: number;
  pct: number;
  status: 'complete' | 'partial' | 'not_started' | 'empty';
  subjectMap: Map<string, SubjectCellAudit>;
  subjectAudits: SubjectCellAudit[];
  missingSubjectAudits: SubjectCellAudit[];
}

interface DetailFlatRow {
  classCode: string;
  grade: number;
  track: TrackType;
  subject: SubjectDef;
  teacherName: string;
  teacherPhone: string;
  expected: number;
  entered: number;
  missing: number;
  pct: number;
  status: 'complete' | 'partial' | 'not_started' | 'empty';
  missingStudents: Student[];
  allStudents: Student[];
}

interface DrilldownTarget {
  classCode: string;
  grade: number;
  track: TrackType;
  subject: SubjectDef;
  teacherName: string;
  teacherPhone: string;
  allStudents: Student[];
}

function findAssignedTeacher(
  teachers: TeacherProfile[],
  classCode: string,
  subject: SubjectDef
): { name: string; phone: string } {
  const codeUp = classCode.trim().toUpperCase();
  const subCode = subject.code.toLowerCase();
  const subEn = subject.englishName.toLowerCase();
  const subKm = subject.khmerName.trim();

  // First check explicit subjectClassMap
  for (const t of teachers) {
    if (t.status !== 'active') continue;
    if (t.subjectClassMap) {
      for (const [k, clsList] of Object.entries(t.subjectClassMap)) {
        const kLow = k.toLowerCase();
        const keyMatches = kLow === subCode || kLow === subEn || k.trim() === subKm;
        if (keyMatches && clsList.some((c) => c.trim().toUpperCase() === codeUp)) {
          return { name: t.fullName || t.khmerName || t.englishName, phone: t.phone || '' };
        }
      }
    }
  }

  // Fallback: match teachingClasses + specialization/subject text
  for (const t of teachers) {
    if (t.status !== 'active') continue;
    const teachesClass = t.teachingClasses.some((c) => c.trim().toUpperCase() === codeUp);
    if (!teachesClass) continue;
    const tSub = `${t.subject} ${t.specialization}`.toLowerCase();
    if (
      tSub.includes(subCode) ||
      (subEn && tSub.includes(subEn.split(' ')[0])) ||
      (subKm && tSub.includes(subKm))
    ) {
      return { name: t.fullName || t.khmerName || t.englishName, phone: t.phone || '' };
    }
  }

  return { name: '—', phone: '' };
}

function computeStatus(entered: number, expected: number): 'complete' | 'partial' | 'not_started' | 'empty' {
  if (expected === 0) return 'empty';
  if (entered >= expected) return 'complete';
  if (entered === 0) return 'not_started';
  return 'partial';
}

function matchesStatusFilter(
  status: 'complete' | 'partial' | 'not_started' | 'empty',
  filter: CompletionStatus
): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'incomplete') return status === 'partial' || status === 'not_started';
  return status === filter;
}

export function ScoreAuditView({
  db,
  onExportToGoogleSheet,
}: {
  db: SchoolDatabase;
  onExportToGoogleSheet?: (
    title: string,
    sheets: Array<{ name: string; rows: (string | number)[][] }>
  ) => Promise<void>;
}) {
  const { lang, t, pick } = useLanguage();
  const nonAggTerms = useMemo(() => EXAM_TERMS.filter((term) => !term.isAggregate), []);

  const [viewMode, setViewMode] = useState<AuditViewMode>('matrix');
  const [termId, setTermId] = useState(nonAggTerms[0]?.id ?? 'nov');
  const [gradeFilter, setGradeFilter] = useState<'ALL' | number>('ALL');
  const [trackFilter, setTrackFilter] = useState<'ALL' | TrackType>('ALL');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<CompletionStatus>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('class_asc');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedClasses, setExpandedClasses] = useState<Set<string>>(() => new Set());
  const [drilldown, setDrilldown] = useState<DrilldownTarget | null>(null);
  const [drillFilter, setDrillFilter] = useState<'missing' | 'entered' | 'all'>('missing');
  const [confirmSheets, setConfirmSheets] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportingJpeg, setExportingJpeg] = useState(false);
  const reportCaptureRef = useRef<HTMLDivElement | null>(null);

  const activeClasses = useMemo(
    () =>
      db.classes
        .filter((c) => c.status === 'ACTIVE')
        .sort(
          (a, b) =>
            a.grade - b.grade || a.classCode.localeCompare(b.classCode, undefined, { numeric: true })
        ),
    [db.classes]
  );

  const availableGrades = useMemo(
    () => Array.from(new Set(activeClasses.map((c) => c.grade))).sort((a, b) => a - b),
    [activeClasses]
  );

  const availableTracks = useMemo(() => {
    const pool =
      gradeFilter === 'ALL' ? activeClasses : activeClasses.filter((c) => c.grade === gradeFilter);
    return Array.from(new Set(pool.map((c) => c.track))) as TrackType[];
  }, [activeClasses, gradeFilter]);

  const classOptionsPool = useMemo(
    () =>
      activeClasses.filter((c) => {
        if (gradeFilter !== 'ALL' && c.grade !== gradeFilter) return false;
        if (trackFilter !== 'ALL' && c.track !== trackFilter) return false;
        return true;
      }),
    [activeClasses, gradeFilter, trackFilter]
  );

  // Fast score lookup map: classCode|studentId|subjectCode -> numeric score
  const scoreMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const sc of db.scores) {
      if (sc.academicYear === db.config.activeAcademicYear && sc.termId === termId) {
        map.set(`${sc.classCode.toUpperCase()}|${sc.studentId}|${sc.subjectCode.toLowerCase()}`, sc.score);
      }
    }
    return map;
  }, [db.scores, db.config.activeAcademicYear, termId]);

  // Active students grouped by classCode
  const studentsByClass = useMemo(() => {
    const map = new Map<string, Student[]>();
    for (const st of db.students) {
      if (st.status !== 'ACTIVE') continue;
      const code = st.classCode.toUpperCase();
      const arr = map.get(code) ?? [];
      arr.push(st);
      map.set(code, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => a.khmerName.localeCompare(b.khmerName, 'km'));
    }
    return map;
  }, [db.students]);

  // Build full audit model across all active classes filtered by Grade/Track/Class
  const { allClassRows, availableSubjects } = useMemo(() => {
    const subjectUnion = new Map<string, SubjectDef>();
    const rows: ClassAuditRow[] = [];

    for (const cls of classOptionsPool) {
      if (classFilter !== 'ALL' && cls.classCode !== classFilter) continue;
      const sts = studentsByClass.get(cls.classCode.toUpperCase()) ?? [];
      const curr = getClassCurriculum(cls, db.curriculum, db.subjects);
      const subjectMap = new Map<string, SubjectCellAudit>();
      const subjectAudits: SubjectCellAudit[] = [];

      for (const entry of curr) {
        const sub = entry.subject;
        subjectUnion.set(sub.code, sub);
        if (subjectFilter !== 'ALL' && sub.code !== subjectFilter) continue;

        let entered = 0;
        const missingStudents: Student[] = [];
        for (const st of sts) {
          if (scoreMap.has(`${cls.classCode.toUpperCase()}|${st.studentId}|${sub.code.toLowerCase()}`)) {
            entered++;
          } else {
            missingStudents.push(st);
          }
        }
        const expected = sts.length;
        const missing = Math.max(0, expected - entered);
        const pct = expected > 0 ? (entered / expected) * 100 : 0;
        const teacher = findAssignedTeacher(db.teachers, cls.classCode, sub);
        const cell: SubjectCellAudit = {
          subject: sub,
          maxScore: entry.maxScore,
          expected,
          entered,
          missing,
          pct,
          status: computeStatus(entered, expected),
          teacherName: teacher.name,
          teacherPhone: teacher.phone,
          missingStudents,
        };
        subjectMap.set(sub.code, cell);
        subjectAudits.push(cell);
      }

      // Skip classes where the focused subject is not part of that class's curriculum
      if (subjectFilter !== 'ALL' && subjectAudits.length === 0) continue;

      const expected = subjectAudits.reduce((s, x) => s + x.expected, 0);
      const entered = subjectAudits.reduce((s, x) => s + x.entered, 0);
      const missing = Math.max(0, expected - entered);
      const pct = expected > 0 ? (entered / expected) * 100 : 0;

      rows.push({
        schoolClass: cls,
        classCode: cls.classCode,
        grade: cls.grade,
        track: cls.track,
        students: sts,
        studentCount: sts.length,
        subjectCount: subjectAudits.length,
        expected,
        entered,
        missing,
        pct,
        status: computeStatus(entered, expected),
        subjectMap,
        subjectAudits,
        missingSubjectAudits: subjectAudits.filter((sa) => sa.missing > 0),
      });
    }

    const orderedSubjects = db.subjects.filter((s) => subjectUnion.has(s.code));
    return { allClassRows: rows, availableSubjects: orderedSubjects };
  }, [classOptionsPool, classFilter, studentsByClass, db.curriculum, db.subjects, db.teachers, subjectFilter, scoreMap]);

  // Apply completion status, search, and sorting to class rows
  const filteredClassRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allClassRows.filter((r) => {
      if (statusFilter !== 'ALL') {
        const hasMatchingCell = r.subjectAudits.some((sa) =>
          matchesStatusFilter(sa.status, statusFilter)
        );
        if (!matchesStatusFilter(r.status, statusFilter) && !hasMatchingCell) return false;
      }
      if (q) {
        const subjectHit = r.subjectAudits.some(
          (sa) =>
            sa.subject.englishName.toLowerCase().includes(q) ||
            sa.subject.khmerName.toLowerCase().includes(q) ||
            sa.teacherName.toLowerCase().includes(q)
        );
        const classHit = r.classCode.toLowerCase().includes(q) || `grade ${r.grade}`.includes(q);
        if (!classHit && !subjectHit) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortMode === 'pct_asc') {
        if (a.pct !== b.pct) return a.pct - b.pct;
      } else if (sortMode === 'pct_desc') {
        if (a.pct !== b.pct) return b.pct - a.pct;
      } else if (sortMode === 'missing_desc') {
        if (a.missing !== b.missing) return b.missing - a.missing;
      }
      return a.grade - b.grade || a.classCode.localeCompare(b.classCode, undefined, { numeric: true });
    });

    return list;
  }, [allClassRows, statusFilter, searchQuery, sortMode]);

  // Build flat Class × Subject detail rows (filtered by status, search & sort)
  const detailRows: DetailFlatRow[] = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const flat: DetailFlatRow[] = [];

    for (const r of allClassRows) {
      for (const sa of r.subjectAudits) {
        if (!matchesStatusFilter(sa.status, statusFilter)) continue;
        if (q) {
          const hay = `${r.classCode} grade ${r.grade} ${sa.subject.englishName} ${sa.subject.khmerName} ${sa.teacherName}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        flat.push({
          classCode: r.classCode,
          grade: r.grade,
          track: r.track,
          subject: sa.subject,
          teacherName: sa.teacherName,
          teacherPhone: sa.teacherPhone,
          expected: sa.expected,
          entered: sa.entered,
          missing: sa.missing,
          pct: sa.pct,
          status: sa.status,
          missingStudents: sa.missingStudents,
          allStudents: r.students,
        });
      }
    }

    flat.sort((a, b) => {
      if (sortMode === 'pct_asc') {
        if (a.pct !== b.pct) return a.pct - b.pct;
      } else if (sortMode === 'pct_desc') {
        if (a.pct !== b.pct) return b.pct - a.pct;
      } else if (sortMode === 'missing_desc') {
        if (a.missing !== b.missing) return b.missing - a.missing;
      }
      return (
        a.grade - b.grade ||
        a.classCode.localeCompare(b.classCode, undefined, { numeric: true }) ||
        a.subject.englishName.localeCompare(b.subject.englishName)
      );
    });

    return flat;
  }, [allClassRows, statusFilter, searchQuery, sortMode]);

  // Matrix columns (all subjects in scope, or just focused subject)
  const matrixSubjects = useMemo(() => {
    if (subjectFilter !== 'ALL') {
      return availableSubjects.filter((s) => s.code === subjectFilter);
    }
    return availableSubjects;
  }, [availableSubjects, subjectFilter]);

  // Done / Not Done Class × Subject metrics (across allClassRows before status filter for accurate counts)
  const pairMetrics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let done = 0;
    let partial = 0;
    let notStarted = 0;
    const bySubject = new Map<string, { done: number; total: number }>();

    for (const r of allClassRows) {
      for (const sa of r.subjectAudits) {
        if (q) {
          const hay = `${r.classCode} grade ${r.grade} ${sa.subject.englishName} ${sa.subject.khmerName} ${sa.teacherName}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        if (sa.status === 'empty') continue;
        const entry = bySubject.get(sa.subject.code) ?? { done: 0, total: 0 };
        entry.total++;
        if (sa.status === 'complete') {
          done++;
          entry.done++;
        } else if (sa.status === 'partial') {
          partial++;
        } else if (sa.status === 'not_started') {
          notStarted++;
        }
        bySubject.set(sa.subject.code, entry);
      }
    }

    const notDone = partial + notStarted;
    const total = done + notDone;
    const pct = total > 0 ? (done / total) * 100 : 0;
    return { done, partial, notStarted, notDone, total, pct, bySubject };
  }, [allClassRows, searchQuery]);

  // KPI totals from filteredClassRows (for summary/matrix) or detailRows (for detail)
  const totals = useMemo(() => {
    const src = viewMode === 'detail' ? detailRows : filteredClassRows;
    const expected = src.reduce((s, r) => s + r.expected, 0);
    const entered = src.reduce((s, r) => s + r.entered, 0);
    const missing = Math.max(0, expected - entered);
    const pct = expected > 0 ? (entered / expected) * 100 : 0;
    const completeCount = allClassRows.filter((r) => r.status === 'complete').length;
    const incompleteCount = allClassRows.filter(
      (r) => r.status === 'partial' || r.status === 'not_started'
    ).length;
    return {
      expected,
      entered,
      missing,
      pct,
      completeCount,
      incompleteCount,
      classCount: filteredClassRows.length,
      totalClassesInScope: allClassRows.length,
    };
  }, [viewMode, detailRows, filteredClassRows, allClassRows]);

  const termObj = EXAM_TERMS.find((item) => item.id === termId);
  const termLabel = termObj ? getTermLabel(termObj, lang) : termId;

  const activeFilterCount =
    (gradeFilter !== 'ALL' ? 1 : 0) +
    (trackFilter !== 'ALL' ? 1 : 0) +
    (classFilter !== 'ALL' ? 1 : 0) +
    (subjectFilter !== 'ALL' ? 1 : 0) +
    (statusFilter !== 'ALL' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  const resetFilters = () => {
    setGradeFilter('ALL');
    setTrackFilter('ALL');
    setClassFilter('ALL');
    setSubjectFilter('ALL');
    setStatusFilter('ALL');
    setSortMode('class_asc');
    setSearchQuery('');
  };

  const handleGradeChange = (val: string) => {
    const nextGrade = val === 'ALL' ? 'ALL' : Number(val);
    setGradeFilter(nextGrade);
    setClassFilter('ALL');
    if (nextGrade !== 'ALL') {
      const validTracks = new Set(activeClasses.filter((c) => c.grade === nextGrade).map((c) => c.track));
      if (trackFilter !== 'ALL' && !validTracks.has(trackFilter)) {
        setTrackFilter('ALL');
      }
    }
  };

  const toggleExpand = (code: string) => {
    setExpandedClasses((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  // Build export sheets (3 tabs: Summary, Subject Matrix, Class x Subject Detail)
  const buildExportSheets = () => {
    const summaryRows: (string | number)[][] = [
      [`Score Audit Summary — ${termLabel}`],
      [
        `Academic Year: ${db.config.activeAcademicYear}`,
        `Classes: ${totals.classCount}`,
        `Entered: ${totals.entered}`,
        `Missing: ${totals.missing}`,
        `Expected: ${totals.expected}`,
        `Completion: ${totals.pct.toFixed(1)}%`,
      ],
      [],
      ['Class', 'Grade', 'Track', 'Students', 'Subjects', 'Entered', 'Missing', 'Expected', 'Completion %', 'Status', 'Missing Subjects'],
      ...filteredClassRows.map((r) => [
        r.classCode,
        r.grade,
        getTrackLabel(r.track, lang),
        r.studentCount,
        r.subjectCount,
        r.entered,
        r.missing,
        r.expected,
        Number(r.pct.toFixed(1)),
        r.status === 'complete' ? 'Complete' : r.status === 'partial' ? 'Partial' : r.status === 'not_started' ? 'Not Started' : 'Empty',
        r.missingSubjectAudits.length === 0
          ? r.studentCount === 0
            ? '—'
            : 'Complete'
          : r.missingSubjectAudits
              .map((sa) => `${getLocalizedSubjectName(sa.subject, lang, true)} (${sa.entered}/${sa.expected})`)
              .join(', '),
      ]),
    ];

    const matrixRows: (string | number)[][] = [
      [`Score Audit Subject Matrix — ${termLabel}`],
      [`Academic Year: ${db.config.activeAcademicYear}`, `Entered: ${totals.entered} / ${totals.expected}`, `Completion: ${totals.pct.toFixed(1)}%`],
      [],
      ['Class', 'Grade', 'Students', ...matrixSubjects.map((s) => getLocalizedSubjectName(s, lang, true)), 'Completion %'],
      ...filteredClassRows.map((r) => [
        r.classCode,
        r.grade,
        r.studentCount,
        ...matrixSubjects.map((sub) => {
          const cell = r.subjectMap.get(sub.code);
          if (!cell) return '—';
          return `${cell.entered}/${cell.expected}`;
        }),
        Number(r.pct.toFixed(1)),
      ]),
    ];

    const detailSheetRows: (string | number)[][] = [
      [`Score Audit Detail (Class x Subject) — ${termLabel}`],
      [`Academic Year: ${db.config.activeAcademicYear}`, `Rows: ${detailRows.length}`, `Completion: ${totals.pct.toFixed(1)}%`],
      [],
      ['Class', 'Grade', 'Track', 'Subject', 'Teacher', 'Entered', 'Missing', 'Expected', 'Completion %', 'Status'],
      ...detailRows.map((d) => [
        d.classCode,
        d.grade,
        getTrackLabel(d.track, lang),
        getLocalizedSubjectName(d.subject, lang),
        d.teacherName,
        d.entered,
        d.missing,
        d.expected,
        Number(d.pct.toFixed(1)),
        d.status === 'complete' ? 'Complete' : d.status === 'partial' ? 'Partial' : d.status === 'not_started' ? 'Not Started' : 'Empty',
      ]),
    ];

    return [
      { name: 'Summary', rows: summaryRows },
      { name: 'Subject Matrix', rows: matrixRows },
      { name: 'Detail', rows: detailSheetRows },
    ];
  };

  const handleExportCsv = () => {
    const sheets = buildExportSheets();
    const target = viewMode === 'matrix' ? sheets[1] : viewMode === 'detail' ? sheets[2] : sheets[0];
    downloadCsv(`score-audit-${viewMode}-${termId}.csv`, target.rows);
  };

  const handleExportExcel = () => {
    downloadWorkbook(`score-audit-${termId}.xlsx`, buildExportSheets());
  };

  const handleConfirmSheets = async () => {
    if (!onExportToGoogleSheet) return;
    setExporting(true);
    try {
      await onExportToGoogleSheet(
        `SATKHS Score Audit · ${termObj?.labelEn ?? termId}`,
        buildExportSheets()
      );
      setConfirmSheets(false);
    } finally {
      setExporting(false);
    }
  };

  const handleExportJpeg = async () => {
    if (!reportCaptureRef.current || exportingJpeg) return;
    setExportingJpeg(true);
    try {
      const gradeTag = gradeFilter === 'ALL' ? 'all-grades' : `grade-${gradeFilter}`;
      const filename = `score-audit-${viewMode}-${db.config.activeAcademicYear}-${termId}-${gradeTag}.jpg`;
      await exportElementToJpeg(reportCaptureRef.current, filename);
    } finally {
      setExportingJpeg(false);
    }
  };

  const handleExportDrilldownCsv = () => {
    if (!drilldown) return;
    const rows: (string | number)[][] = [
      ['No.', 'Student ID', 'Khmer Name', 'English Name', 'Gender', 'Score', 'Status'],
      ...drilldownRows.map((item, idx) => [
        idx + 1,
        item.student.studentId,
        item.student.khmerName,
        item.student.englishName,
        item.student.gender,
        item.score !== null ? item.score : '',
        item.score !== null ? 'Entered' : 'Missing',
      ]),
    ];
    downloadCsv(`missing-${drilldown.classCode}-${drilldown.subject.code}-${termId}.csv`, rows);
  };

  const drilldownRows = useMemo(() => {
    if (!drilldown) return [];
    const list = drilldown.allStudents.map((st) => {
      const score =
        scoreMap.get(
          `${drilldown.classCode.toUpperCase()}|${st.studentId}|${drilldown.subject.code.toLowerCase()}`
        ) ?? null;
      return { student: st, score };
    });
    if (drillFilter === 'missing') return list.filter((x) => x.score === null);
    if (drillFilter === 'entered') return list.filter((x) => x.score !== null);
    return list;
  }, [drilldown, drillFilter, scoreMap]);

  const statusBadge = (status: 'complete' | 'partial' | 'not_started' | 'empty', pct: number) => {
    if (status === 'empty') {
      return <span className="text-xs text-slate-400">{pick('No students', 'គ្មានសិស្ស', '无学生')}</span>;
    }
    if (status === 'complete') {
      return (
        <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          100%
        </span>
      );
    }
    if (status === 'not_started') {
      return (
        <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-rose-700">
          <AlertTriangle className="h-3.5 w-3.5" />
          0%
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-amber-700">
        <AlertTriangle className="h-3.5 w-3.5" />
        {pct.toFixed(0)}%
      </span>
    );
  };

  const statusLabel = (status: 'complete' | 'partial' | 'not_started' | 'empty') => {
    if (status === 'complete') return pick('Done', 'រួចរាល់', '已完成');
    if (status === 'partial') return pick('Not Done (Partial)', 'មិនទាន់រួច (ខ្លះ)', '未完成（部分）');
    if (status === 'not_started') return pick('Not Done (0%)', 'មិនទាន់រួច (0%)', '未完成（0%）');
    return '—';
  };

  return (
    <div className="space-y-5">
      {/* Header + View Switcher + Exports */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">{t.menu.score_audit}</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {pick('Score Audit & Completion', 'សវនកម្ម និងភាពពេញលេញពិន្ទុ', '成绩录入审计')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {pick(
              'Track score entry completeness, missing subjects, and drill down to missing students across every class.',
              'តាមដានភាពពេញលេញនៃការបញ្ចូលពិន្ទុ មុខវិជ្ជាខ្វះ និងចុចមើលឈ្មោះសិស្សដែលមិនទាន់មានពិន្ទុតាមថ្នាក់នីមួយៗ។',
              '跟踪各班成绩录入完成度、缺失科目，并下钻查看未录入学生名单。'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setViewMode('summary')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'summary'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              {pick('Summary', 'សង្ខេប', '汇总')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'matrix'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Grid3X3 className="h-3.5 w-3.5" />
              {pick('Subject Matrix', 'តារាងមុខវិជ្ជា', '科目矩阵')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('detail')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'detail'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              {pick('Class × Subject', 'លម្អិតមុខវិជ្ជា', '班级×科目')}
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A56A] bg-[#FAF3E8] px-3 py-2 text-xs font-semibold text-[#59131A] hover:bg-[#F3E5CF] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Excel
          </button>
          {onExportToGoogleSheet && (
            <button
              type="button"
              onClick={() => setConfirmSheets(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Google Sheets
            </button>
          )}
          <button
            type="button"
            onClick={handleExportJpeg}
            disabled={exportingJpeg}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-600/40 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-60 whitespace-nowrap shrink-0"
            title={pick('Export report as JPEG image', 'នាំចេញរបាយការណ៍ជារូបភាព JPEG', '导出为 JPEG 图片')}
          >
            <ImageDown className="h-3.5 w-3.5" />
            {exportingJpeg ? pick('Exporting...', 'កំពុងនាំចេញ...', '导出中...') : 'JPEG'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            {t.actions.print}
          </button>
        </div>
      </div>

      {/* Print letterhead */}
      <div className="print-only border-b border-slate-300 pb-3 mb-4">
        <p className="font-bold text-base">{getSchoolName(lang)}</p>
        <p className="text-xs text-slate-600">
          {pick('Score Audit & Completion', 'សវនកម្មពិន្ទុ', '成绩录入审计')} · {termLabel} · {db.config.activeAcademicYear}
        </p>
      </div>

      {/* Multi-Criteria Filter Panel */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="text-sm font-semibold text-slate-900">
              {pick('Filter Criteria', 'លក្ខខណ្ឌតម្រង', '筛选条件')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-700">
              {activeFilterCount} {pick('active', 'សកម្ម', '项已启用')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-500">
              {totals.classCount} {pick('classes', 'ថ្នាក់', '个班')} · {termLabel}
            </span>
          </div>
          {(activeFilterCount > 0 || sortMode !== 'class_asc') && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t.actions.resetFilters}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">
              {pick('Grade Level', 'កម្រិតថ្នាក់', '年级')}
            </span>
            <select
              value={gradeFilter === 'ALL' ? 'ALL' : String(gradeFilter)}
              onChange={(e) => handleGradeChange(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="ALL">
                {availableGrades.length === 6 && availableGrades[0] === 7 && availableGrades[5] === 12
                  ? pick('All Grades (7–12)', 'គ្រប់កម្រិត (៧–១២)', '全部年级 (7–12)')
                  : pick(
                      `All Grades (${availableGrades.join(', ')})`,
                      `គ្រប់កម្រិត (${availableGrades.join(', ')})`,
                      `全部年级 (${availableGrades.join(', ')})`
                    )}
              </option>
              {availableGrades.map((g) => (
                <option key={g} value={String(g)}>
                  {pick(`Grade ${g}`, `ថ្នាក់ទី ${g}`, `${g}年级`)}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">
              {pick('Class', 'ថ្នាក់', '班级')}
            </span>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="ALL">
                {pick(`All Classes (${classOptionsPool.length})`, `គ្រប់ថ្នាក់ (${classOptionsPool.length})`, `全部班级 (${classOptionsPool.length})`)}
              </option>
              {classOptionsPool.map((c) => (
                <option key={c.classCode} value={c.classCode}>
                  {c.classCode} · {getTrackLabel(c.track, lang)}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">
              {pick('Track', 'ផ្នែកសិក្សា', '分科方向')}
            </span>
            <select
              value={trackFilter}
              onChange={(e) => {
                setTrackFilter(e.target.value as 'ALL' | TrackType);
                setClassFilter('ALL');
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="ALL">{pick('All Tracks', 'គ្រប់ផ្នែក', '全部分科')}</option>
              {availableTracks.map((tr) => (
                <option key={tr} value={tr}>
                  {getTrackLabel(tr, lang)}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">
              {pick('Exam Period', 'ខែ/ប្រឡង', '考试周期')}
            </span>
            <select
              value={termId}
              onChange={(e) => setTermId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              {nonAggTerms.map((term) => (
                <option key={term.id} value={term.id}>
                  {getTermLabel(term, lang)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">
              {pick('Subject', 'មុខវិជ្ជា', '科目')}
            </span>
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="ALL">{pick('All Subjects', 'គ្រប់មុខវិជ្ជា', '全部科目')}</option>
              {availableSubjects.map((s) => (
                <option key={s.code} value={s.code}>
                  {getLocalizedSubjectName(s, lang)}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">
              {pick('Completion Status', 'ស្ថានភាពបញ្ចូល', '录入状态')}
            </span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as CompletionStatus)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="ALL">{pick('All Statuses', 'គ្រប់ស្ថានភាព', '全部状态')}</option>
              <option value="incomplete">{pick('Incomplete (<100%)', 'មិនទាន់ពេញ (<100%)', '未完成 (<100%)')}</option>
              <option value="not_started">{pick('Not Started (0%)', 'មិនទាន់បញ្ចូល (0%)', '未开始 (0%)')}</option>
              <option value="partial">{pick('Partial (1–99%)', 'បានខ្លះ (1–99%)', '部分录入 (1–99%)')}</option>
              <option value="complete">{pick('Complete (100%)', 'ពេញលេញ (100%)', '已完成 (100%)')}</option>
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">
              {pick('Sort By', 'តម្រៀបតាម', '排序方式')}
            </span>
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="class_asc">{pick('Class Order (7–12)', 'តាមថ្នាក់ (7–12)', '按班级 (7–12)')}</option>
              <option value="pct_asc">{pick('Lowest Completion First', 'ភាគរយទាបបំផុតមុន', '完成率最低优先')}</option>
              <option value="pct_desc">{pick('Highest Completion First', 'ភាគរយខ្ពស់បំផុតមុន', '完成率最高优先')}</option>
              <option value="missing_desc">{pick('Most Missing Entries', 'ខ្វះច្រើនបំផុតមុន', '缺失最多优先')}</option>
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">
              {pick('Search', 'ស្វែងរក', '搜索')}
            </span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={pick('Class, subject, teacher...', 'ថ្នាក់ មុខវិជ្ជា គ្រូ...', '班级、科目、教师...')}
                className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-8 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                  aria-label={t.actions.close}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </label>
        </div>
      </section>

      {/* Exportable Report Area (KPI Strip + Active Audit Table) */}
      <div ref={reportCaptureRef} className="space-y-4">
        {/* Letterhead shown only inside exported JPEG image */}
        <div
          data-jpeg-header
          className="hidden items-end justify-between border-b border-slate-300 pb-3"
        >
          <div>
            <p className="text-lg font-bold text-[#59131A]">{getSchoolName(lang)}</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-800">
              {t.menu.score_audit} ·{' '}
              {viewMode === 'matrix'
                ? pick('Subject Matrix', 'តារាងមុខវិជ្ជា', '科目矩阵')
                : viewMode === 'detail'
                  ? pick('Class × Subject Detail', 'លម្អិតមុខវិជ្ជា', '班级×科目')
                  : pick('Summary', 'សង្ខេប', '汇总')}
            </p>
          </div>
          <div className="text-right text-xs text-slate-600">
            <p className="font-semibold text-slate-800">
              {db.config.activeAcademicYear} · {termLabel}
            </p>
            <p>
              {gradeFilter === 'ALL'
                ? pick('All Grades (7–12)', 'គ្រប់កម្រិត (7–12)', '全部年级')
                : pick(`Grade ${gradeFilter}`, `ថ្នាក់ទី ${gradeFilter}`, `${gradeFilter}年级`)}{' '}
              · {totals.classCount} {pick('classes', 'ថ្នាក់', '个班')}
            </p>
            <p className="font-mono text-[11px] text-slate-500">
              {new Date().toLocaleDateString('en-GB')}
            </p>
          </div>
        </div>

      {/* KPI Strip focused on Class & Subject Done / Not Done */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">
            {pick('Subjects Done (Class × Subject)', 'មុខវិជ្ជារួចរាល់ (ថ្នាក់ × មុខវិជ្ជា)', '已完成（班级 × 科目）')}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
            {pairMetrics.done}{' '}
            <span className="text-sm font-medium text-slate-400">/ {pairMetrics.total}</span>
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-emerald-600 transition-all"
              style={{ width: `${Math.min(100, pairMetrics.pct)}%` }}
            />
          </div>
          <p className="mt-1 text-xs font-mono tabular-nums text-emerald-700">
            {pairMetrics.pct.toFixed(1)}% {pick('done', 'រួចរាល់', '已完成')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">
            {pick('Not Done (Class × Subject)', 'មិនទាន់រួច (ថ្នាក់ × មុខវិជ្ជា)', '未完成（班级 × 科目）')}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-rose-700">
            {pairMetrics.notDone}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {pairMetrics.partial} {pick('partial', 'ខ្លះ', '部分')} · {pairMetrics.notStarted}{' '}
            {pick('0% started', '0% មិនទាន់បញ្ចូល', '0% 未录入')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">
            {pick('Classes Done / Total', 'ថ្នាក់រួចរាល់ / សរុប', '已完成班级 / 总数')}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {totals.completeCount}{' '}
            <span className="text-sm font-medium text-slate-400">/ {totals.totalClassesInScope}</span>
          </p>
          <p className="mt-1 text-xs text-rose-700 font-mono tabular-nums">
            {totals.incompleteCount} {pick('classes not done', 'ថ្នាក់មិនទាន់រួច', '个班未完成')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">
            {pick('Missing Score Entries', 'ពិន្ទុសិស្សខ្វះសរុប', '缺失学生成绩数')}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {totals.missing.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {totals.entered.toLocaleString()} / {totals.expected.toLocaleString()}{' '}
            ({totals.pct.toFixed(1)}%)
          </p>
        </div>
      </div>

      {/* Quick One-Click Done / Not Done Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 no-print">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'ALL', label: pick('All', 'ទាំងអស់', '全部'), count: pairMetrics.total, tone: 'slate' },
              { id: 'incomplete', label: pick('Not Done', 'មិនទាន់រួច', '未完成'), count: pairMetrics.notDone, tone: 'rose' },
              { id: 'not_started', label: pick('Not Started (0%)', 'មិនទាន់បញ្ចូល (0%)', '未开始 (0%)'), count: pairMetrics.notStarted, tone: 'rose' },
              { id: 'partial', label: pick('Partial (1–99%)', 'បានខ្លះ (1–99%)', '部分录入'), count: pairMetrics.partial, tone: 'amber' },
              { id: 'complete', label: pick('Done (100%)', 'រួចរាល់ (100%)', '已完成 (100%)'), count: pairMetrics.done, tone: 'emerald' },
            ] as const
          ).map((btn) => {
            const active = statusFilter === btn.id;
            const activeClass =
              btn.tone === 'emerald'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : btn.tone === 'amber'
                  ? 'bg-amber-500 text-white border-amber-500'
                  : btn.tone === 'rose'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-slate-900 text-white border-slate-900';
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setStatusFilter(btn.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? activeClass
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{btn.label}</span>
                <span className={`font-mono tabular-nums ${active ? 'text-white/90' : 'text-slate-400'}`}>
                  {btn.count}
                </span>
              </button>
            );
          })}
        </div>
        <span className="text-xs text-slate-500">
          {pick(
            'Click any cell to see exact missing students.',
            'ចុចលើក្រឡាណាមួយដើម្បីមើលឈ្មោះសិស្សខ្វះពិន្ទុ។',
            '点击任意单元格查看未录入学生名单。'
          )}
        </span>
      </div>

      {/* VIEW 1: Expandable Summary Table */}
      {viewMode === 'summary' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {filteredClassRows.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              {pick('No classes match your current filters.', 'គ្មានថ្នាក់ត្រូវនឹងលក្ខខណ្ឌតម្រងទេ។', '没有符合筛选条件的班级。')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="w-9 px-3 py-3" />
                    <th className="px-3 py-3">{pick('Class', 'ថ្នាក់', '班级')}</th>
                    <th className="px-3 py-3">{pick('Track', 'ផ្នែក', '分科')}</th>
                    <th className="px-3 py-3 text-right">{pick('Students', 'សិស្ស', '人数')}</th>
                    <th className="px-3 py-3 text-right">{pick('Entered / Expected', 'បានបញ្ចូល / សរុប', '已录 / 应录')}</th>
                    <th className="px-3 py-3 w-44">{pick('Completion', 'ភាគរយ', '完成率')}</th>
                    <th className="px-4 py-3">{pick('Missing Subjects', 'មុខវិជ្ជាខ្វះ', '缺失科目')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredClassRows.map((r) => {
                    const isExpanded = expandedClasses.has(r.classCode);
                    return (
                      <FragmentRow
                        key={r.classCode}
                        row={r}
                        isExpanded={isExpanded}
                        lang={lang}
                        pick={pick}
                        statusBadge={statusBadge}
                        onToggle={() => toggleExpand(r.classCode)}
                        onOpenDrilldown={(sa) => {
                          setDrillFilter('missing');
                          setDrilldown({
                            classCode: r.classCode,
                            grade: r.grade,
                            track: r.track,
                            subject: sa.subject,
                            teacherName: sa.teacherName,
                            teacherPhone: sa.teacherPhone,
                            allStudents: r.students,
                          });
                        }}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: Subject Completion Matrix (Classes × Subjects) */}
      {viewMode === 'matrix' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {filteredClassRows.length === 0 || matrixSubjects.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              {pick('No audit data matches your current filters.', 'គ្មានទិន្នន័យត្រូវនឹងតម្រងទេ។', '没有符合筛选条件的数据。')}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="sticky left-0 z-10 bg-slate-50 px-3 py-3 whitespace-nowrap border-r border-slate-200">
                        {pick('Class', 'ថ្នាក់', '班级')}
                      </th>
                      <th className="px-2.5 py-3 text-right whitespace-nowrap">
                        {pick('Students', 'សិស្ស', '人数')}
                      </th>
                      {matrixSubjects.map((sub) => (
                        <th
                          key={sub.code}
                          className="px-2 py-3 text-center whitespace-nowrap"
                          title={`${sub.khmerName} (${sub.englishName})`}
                        >
                          {getLocalizedSubjectName(sub, lang, true)}
                        </th>
                      ))}
                      <th className="px-3 py-3 text-center whitespace-nowrap border-l border-slate-200">
                        {pick('Done / Subj', 'រួច / មុខ', '已完成 / 科目')}
                      </th>
                      <th className="px-3 py-3 text-right whitespace-nowrap">
                        {pick('Total %', 'សរុប %', '总完成率')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredClassRows.map((r) => {
                      const doneInClass = r.subjectAudits.filter((sa) => sa.status === 'complete').length;
                      return (
                      <tr key={r.classCode} className="hover:bg-slate-50/70">
                        <td className="sticky left-0 z-10 bg-white px-3 py-2 font-mono font-semibold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                          {r.classCode}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-600">
                          {r.studentCount}
                        </td>
                        {matrixSubjects.map((sub) => {
                          const cell = r.subjectMap.get(sub.code);
                          if (!cell) {
                            return (
                              <td key={sub.code} className="px-2 py-2 text-center text-slate-300">
                                —
                              </td>
                            );
                          }
                          const matchesQuick = matchesStatusFilter(cell.status, statusFilter);
                          const cellClass =
                            cell.status === 'complete'
                              ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              : cell.status === 'partial'
                                ? 'bg-amber-50 text-amber-900 hover:bg-amber-100'
                                : cell.status === 'not_started'
                                  ? 'bg-rose-50 text-rose-800 hover:bg-rose-100'
                                  : 'bg-slate-50 text-slate-400';
                          return (
                            <td key={sub.code} className="p-0.5 text-center">
                              <button
                                type="button"
                                onClick={() => {
                                  setDrillFilter(cell.missing > 0 ? 'missing' : 'all');
                                  setDrilldown({
                                    classCode: r.classCode,
                                    grade: r.grade,
                                    track: r.track,
                                    subject: cell.subject,
                                    teacherName: cell.teacherName,
                                    teacherPhone: cell.teacherPhone,
                                    allStudents: r.students,
                                  });
                                }}
                                title={`${r.classCode} · ${getLocalizedSubjectName(sub, lang)}: ${cell.entered}/${cell.expected} (${cell.pct.toFixed(0)}%) — ${statusLabel(cell.status)} — ${cell.teacherName}`}
                                className={`w-full rounded px-1.5 py-1.5 font-mono tabular-nums text-[11px] font-medium transition-all ${cellClass} ${
                                  statusFilter !== 'ALL' && !matchesQuick ? 'opacity-20' : ''
                                }`}
                              >
                                {cell.status === 'complete' ? `✓ ${cell.entered}` : `${cell.entered}/${cell.expected}`}
                              </button>
                            </td>
                          );
                        })}
                        <td className="px-3 py-2 text-center font-mono tabular-nums font-semibold border-l border-slate-200 whitespace-nowrap">
                          <span
                            className={
                              doneInClass === r.subjectCount && r.subjectCount > 0
                                ? 'text-emerald-700'
                                : doneInClass === 0
                                  ? 'text-rose-700'
                                  : 'text-amber-700'
                            }
                          >
                            {doneInClass}/{r.subjectCount}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                          <span
                            className={
                              r.status === 'complete'
                                ? 'text-emerald-700'
                                : r.status === 'not_started'
                                  ? 'text-rose-700'
                                  : 'text-amber-700'
                            }
                          >
                            {r.pct.toFixed(0)}%
                          </span>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-700">
                      <td className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5 border-r border-slate-200 whitespace-nowrap">
                        {pick('Done / Class', 'រួច / ថ្នាក់', '已完成 / 班级')}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono tabular-nums text-slate-500">
                        {filteredClassRows.length}
                      </td>
                      {matrixSubjects.map((sub) => {
                        const stat = pairMetrics.bySubject.get(sub.code);
                        if (!stat || stat.total === 0) {
                          return (
                            <td key={sub.code} className="px-2 py-2.5 text-center text-slate-300">
                              —
                            </td>
                          );
                        }
                        return (
                          <td
                            key={sub.code}
                            className={`px-2 py-2.5 text-center font-mono tabular-nums text-[11px] whitespace-nowrap ${
                              stat.done === stat.total
                                ? 'text-emerald-700'
                                : stat.done === 0
                                  ? 'text-rose-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {stat.done}/{stat.total}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-emerald-700 border-l border-slate-200 whitespace-nowrap">
                        {pairMetrics.done}/{pairMetrics.total}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {pairMetrics.pct.toFixed(0)}%
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <div className="flex flex-wrap items-center gap-4 border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-600 no-print">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-200 border border-emerald-400" />
                  {pick('Done (✓ 100%)', 'រួចរាល់ (✓ 100%)', '已完成 (✓ 100%)')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-200 border border-amber-400" />
                  {pick('Not Done — Partial', 'មិនទាន់រួច — ខ្លះ', '未完成 — 部分')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm bg-rose-200 border border-rose-400" />
                  {pick('Not Done — 0% Entered', 'មិនទាន់រួច — 0%', '未完成 — 0%')}
                </span>
                <span className="ml-auto text-slate-500">
                  {pick('Click any cell to view missing students.', 'ចុចលើក្រឡាណាមួយដើម្បីមើលសិស្សខ្វះពិន្ទុ។', '点击任意单元格查看缺失学生。')}
                </span>
              </div>
            </>
          )}
        </div>
      )}

      {/* VIEW 3: Flat Detail Table (Class × Subject) */}
      {viewMode === 'detail' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 text-xs text-slate-600">
            <span className="font-semibold text-slate-900">
              {pick('Class × Subject Detail Audit', 'តារាងលម្អិត ថ្នាក់ × មុខវិជ្ជា', '班级 × 科目 详细审计表')}
            </span>
            <span className="font-mono tabular-nums text-slate-500">
              {detailRows.length} {pick('rows', 'ជួរ', '条记录')}
            </span>
          </div>
          {detailRows.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              {pick('No rows match your current filters.', 'គ្មានជួរទិន្នន័យត្រូវនឹងតម្រងទេ។', '没有符合筛选条件的记录。')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-3 py-3">{pick('Class', 'ថ្នាក់', '班级')}</th>
                    <th className="px-3 py-3">{pick('Track', 'ផ្នែក', '分科')}</th>
                    <th className="px-3 py-3">{pick('Subject', 'មុខវិជ្ជា', '科目')}</th>
                    <th className="px-3 py-3">{pick('Assigned Teacher', 'គ្រូបង្រៀន', '任课教师')}</th>
                    <th className="px-3 py-3 text-right">{pick('Entered', 'បានបញ្ចូល', '已录')}</th>
                    <th className="px-3 py-3 text-right">{pick('Missing', 'ខ្វះ', '缺失')}</th>
                    <th className="px-3 py-3 text-right">{pick('Expected', 'សរុប', '应录')}</th>
                    <th className="px-3 py-3 w-36">{pick('Completion', 'ភាគរយ', '完成率')}</th>
                    <th className="px-3 py-3">{pick('Status', 'ស្ថានភាព', '状态')}</th>
                    <th className="px-3 py-3 text-right no-print">{pick('Action', 'សកម្មភាព', '操作')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {detailRows.map((d) => (
                    <tr key={`${d.classCode}-${d.subject.code}`} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {d.classCode}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                        {getTrackLabel(d.track, lang)}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                        {getLocalizedSubjectName(d.subject, lang)}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-700 whitespace-nowrap">
                        {d.teacherName}
                        {d.teacherPhone && (
                          <span className="ml-1.5 font-mono text-slate-400">{d.teacherPhone}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700 font-medium">
                        {d.entered}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-700 font-medium">
                        {d.missing}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                        {d.expected}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full ${
                                d.status === 'complete'
                                  ? 'bg-emerald-600'
                                  : d.status === 'partial'
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                              }`}
                              style={{ width: `${Math.min(100, d.pct)}%` }}
                            />
                          </div>
                          <span className="font-mono text-xs tabular-nums text-slate-700 w-9 text-right">
                            {d.pct.toFixed(0)}%
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                        <span
                          className={
                            d.status === 'complete'
                              ? 'font-medium text-emerald-700'
                              : d.status === 'partial'
                                ? 'font-medium text-amber-700'
                                : d.status === 'not_started'
                                  ? 'font-medium text-rose-700'
                                  : 'text-slate-400'
                          }
                        >
                          {statusLabel(d.status)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right no-print whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setDrillFilter(d.missing > 0 ? 'missing' : 'all');
                            setDrilldown({
                              classCode: d.classCode,
                              grade: d.grade,
                              track: d.track,
                              subject: d.subject,
                              teacherName: d.teacherName,
                              teacherPhone: d.teacherPhone,
                              allStudents: d.allStudents,
                            });
                          }}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {d.missing > 0
                            ? pick(`Missing (${d.missing})`, `ខ្វះ (${d.missing})`, `缺失 (${d.missing})`)
                            : pick('View All', 'មើលទាំងអស់', '查看全部')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      </div>

      {/* Missing Students Drill-Down Modal */}
      {drilldown && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 bg-[#FAF5EC]">
              <div>
                <p className="text-xs font-medium text-[#721821]">
                  {termLabel} · {pick(`Class ${drilldown.classCode}`, `ថ្នាក់ ${drilldown.classCode}`, `${drilldown.classCode} 班`)} · {getTrackLabel(drilldown.track, lang)}
                </p>
                <h2 className="text-base font-bold text-slate-900 mt-0.5">
                  {getLocalizedSubjectName(drilldown.subject, lang)}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {pick('Assigned Teacher:', 'គ្រូបង្រៀន៖', '任课教师：')} {drilldown.teacherName}
                  {drilldown.teacherPhone ? ` · ${drilldown.teacherPhone}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrilldown(null)}
                className="rounded-md p-1 text-slate-400 hover:bg-white hover:text-slate-700"
                aria-label={t.actions.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3">
              <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs">
                {(['missing', 'entered', 'all'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setDrillFilter(opt)}
                    className={`rounded-md px-3 py-1 font-medium transition-colors ${
                      drillFilter === opt
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt === 'missing'
                      ? pick('Missing Only', 'តែសិស្សខ្វះ', '仅缺失')
                      : opt === 'entered'
                        ? pick('Entered Only', 'តែមានពិន្ទុ', '仅已录')
                        : pick('All Students', 'សិស្សទាំងអស់', '全部学生')}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleExportDrilldownCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                CSV ({drilldownRows.length})
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {drilldownRows.length === 0 ? (
                <div className="px-6 py-10 text-center text-sm text-slate-500">
                  {drillFilter === 'missing'
                    ? pick('All students have scores entered!', 'សិស្សទាំងអស់មានពិន្ទុគ្រប់ហើយ!', '所有学生均已录入成绩！')
                    : pick('No students match this filter.', 'គ្មានសិស្សត្រូវនឹងតម្រងនេះទេ។', '没有符合此筛选条件的学生。')}
                </div>
              ) : (
                <table className="w-full border-collapse text-left text-xs sm:text-sm">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 w-12">Nº</th>
                      <th className="px-3 py-2.5">{pick('Student ID', 'អត្តលេខ', '学号')}</th>
                      <th className="px-3 py-2.5">{pick('Student Name', 'គោត្តនាម និងនាម', '姓名')}</th>
                      <th className="px-3 py-2.5 text-center">{pick('Gender', 'ភេទ', '性别')}</th>
                      <th className="px-4 py-2.5 text-right">{pick('Score / Status', 'ពិន្ទុ / ស្ថានភាព', '成绩 / 状态')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {drilldownRows.map((item, idx) => (
                      <tr key={item.student.studentId} className="hover:bg-slate-50">
                        <td className="px-4 py-2 font-mono text-slate-500">{idx + 1}</td>
                        <td className="px-3 py-2 font-mono text-xs text-slate-600">{item.student.studentId}</td>
                        <td className="px-3 py-2">
                          <span className="font-medium text-slate-900">{item.student.khmerName}</span>
                          {item.student.englishName && (
                            <span className="ml-2 text-xs text-slate-400">{item.student.englishName}</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-center text-xs text-slate-600">
                          {item.student.gender === 'F' ? t.status.femaleShort : t.status.maleShort}
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">
                          {item.score !== null ? (
                            <span className="font-semibold text-emerald-700">{item.score}</span>
                          ) : (
                            <span className="text-xs font-medium text-rose-700">
                              {pick('Missing', 'ខ្វះ', '缺失')}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {onExportToGoogleSheet && (
        <ConfirmModal
          open={confirmSheets}
          title={pick(
            'Export Score Audit to Google Sheets?',
            'នាំចេញសវនកម្មពិន្ទុទៅ Google Sheets?',
            '将成绩审计表导出到 Google Sheets？'
          )}
          description={pick(
            'Creates a formatted Google Spreadsheet with 3 tabs: Summary, Subject Matrix, and Class × Subject Detail.',
            'បង្កើត Google Sheet ដែលមាន ៣ ផ្ទាំង៖ សង្ខេប, តារាងមុខវិជ្ជា, និងលម្អិតថ្នាក់ × មុខវិជ្ជា។',
            '创建包含 3 个工作表的格式化 Google 表格：汇总、科目矩阵和班级×科目明细。'
          )}
          details={[
            `${pick('Period', 'ខែ/ប្រឡង', '周期')}: ${termLabel}`,
            `${pick('Classes', 'ថ្នាក់', '班级')}: ${totals.classCount}`,
            `${pick('Overall Completion', 'ភាគរយសរុប', '总完成率')}: ${totals.pct.toFixed(1)}% (${totals.entered}/${totals.expected})`,
          ]}
          confirmLabel={pick('Create Export Sheet', 'បង្កើត Google Sheet', '创建导出表格')}
          busy={exporting}
          onConfirm={handleConfirmSheets}
          onCancel={() => setConfirmSheets(false)}
        />
      )}
    </div>
  );
}

function FragmentRow({
  row,
  isExpanded,
  lang,
  pick,
  statusBadge,
  onToggle,
  onOpenDrilldown,
}: {
  row: ClassAuditRow;
  isExpanded: boolean;
  lang: 'en' | 'km' | 'zh';
  pick: (en: string, km: string, zh: string) => string;
  statusBadge: (status: 'complete' | 'partial' | 'not_started' | 'empty', pct: number) => React.ReactNode;
  onToggle: () => void;
  onOpenDrilldown: (sa: SubjectCellAudit) => void;
}) {
  return (
    <>
      <tr onClick={onToggle} className="cursor-pointer hover:bg-slate-50 transition-colors">
        <td className="px-3 py-2.5 text-slate-400">
          {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </td>
        <td className="px-3 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
          {row.classCode}
        </td>
        <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">
          {getTrackLabel(row.track, lang)}
        </td>
        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
          {row.studentCount}
        </td>
        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
          {row.entered.toLocaleString()} / {row.expected.toLocaleString()}
        </td>
        <td className="px-3 py-2.5">
          <div className="flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full ${
                  row.status === 'complete'
                    ? 'bg-emerald-600'
                    : row.status === 'partial'
                      ? 'bg-amber-500'
                      : 'bg-rose-500'
                }`}
                style={{ width: `${Math.min(100, row.pct)}%` }}
              />
            </div>
            <span className="shrink-0">{statusBadge(row.status, row.pct)}</span>
          </div>
        </td>
        <td className="px-4 py-2.5 text-xs">
          {row.studentCount === 0 ? (
            <span className="text-slate-400">—</span>
          ) : (() => {
            const doneSubs = row.subjectAudits.filter((sa) => sa.status === 'complete');
            const notDoneSubs = row.subjectAudits.filter((sa) => sa.status !== 'complete' && sa.status !== 'empty');
            return (
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-mono font-semibold text-emerald-700">
                    {pick('Done', 'រួច', '已完')}: {doneSubs.length}/{row.subjectCount}
                  </span>
                  {notDoneSubs.length > 0 && (
                    <span className="font-mono font-semibold text-rose-700">
                      {pick('Not Done', 'មិនទាន់', '未完')}: {notDoneSubs.length}
                    </span>
                  )}
                </div>
                {notDoneSubs.length > 0 ? (
                  <p className="text-slate-600 leading-snug">
                    {notDoneSubs
                      .slice(0, 5)
                      .map((sa) => `${getLocalizedSubjectName(sa.subject, lang, true)} (${sa.entered}/${sa.expected})`)
                      .join(', ')}
                    {notDoneSubs.length > 5 ? ` +${notDoneSubs.length - 5}` : ''}
                  </p>
                ) : (
                  <p className="text-emerald-700 font-medium">
                    {pick('All subjects complete', 'គ្រប់មុខវិជ្ជារួចរាល់', '全部科目已完成')}
                  </p>
                )}
              </div>
            );
          })()}
        </td>
      </tr>

      {isExpanded && (
        <tr className="bg-[#FBF8F3]">
          <td colSpan={7} className="px-6 py-4">
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="px-3 py-2">{pick('Subject', 'មុខវិជ្ជា', '科目')}</th>
                    <th className="px-3 py-2">{pick('Assigned Teacher', 'គ្រូបង្រៀន', '任课教师')}</th>
                    <th className="px-3 py-2 text-right">{pick('Entered', 'បានបញ្ចូល', '已录')}</th>
                    <th className="px-3 py-2 text-right">{pick('Missing', 'ខ្វះ', '缺失')}</th>
                    <th className="px-3 py-2 text-right">{pick('Expected', 'សរុប', '应录')}</th>
                    <th className="px-3 py-2 text-right">{pick('Completion', 'ភាគរយ', '完成率')}</th>
                    <th className="px-3 py-2 text-right no-print">{pick('Action', 'សកម្មភាព', '操作')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {row.subjectAudits.map((sa) => (
                    <tr key={sa.subject.code} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {getLocalizedSubjectName(sa.subject, lang)}
                      </td>
                      <td className="px-3 py-2 text-slate-600">
                        {sa.teacherName}
                        {sa.teacherPhone && (
                          <span className="ml-1.5 font-mono text-slate-400">{sa.teacherPhone}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700 font-medium">
                        {sa.entered}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-700 font-medium">
                        {sa.missing}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">
                        {sa.expected}
                      </td>
                      <td className="px-3 py-2 text-right">{statusBadge(sa.status, sa.pct)}</td>
                      <td className="px-3 py-2 text-right no-print">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenDrilldown(sa);
                          }}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {sa.missing > 0
                            ? pick(`Missing (${sa.missing})`, `ខ្វះ (${sa.missing})`, `缺失 (${sa.missing})`)
                            : pick('View All', 'មើលទាំងអស់', '查看全部')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
