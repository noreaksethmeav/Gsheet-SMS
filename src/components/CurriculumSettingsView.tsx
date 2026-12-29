import { useMemo, useState } from 'react';
import { BookOpenCheck, Plus, RotateCcw, Save, Layers, SlidersHorizontal, Sparkles, Trash2 } from 'lucide-react';
import {
  CLASS_LEVEL_TYPES,
  applyOfficialMaxScoresPreset,
  getTrackLabel,
  normalizeClassType,
  resolveClassType,
} from '../constants/moeys';
import { useLanguage } from '../i18n/LanguageContext';
import type {
  ClassLevelType,
  ClassStatus,
  CurriculumProfile,
  SchoolClass,
  SchoolDatabase,
  ShiftType,
  SubjectDef,
  TrackType,
} from '../types/school';
import { getClassCurriculum } from '../utils/analytics';

type SubTab = 'classes' | 'subjects';

function slugSubjectCode(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function CurriculumSettingsView({
  db,
  onSaveClasses,
  onSaveCurriculumAndSubjects,
}: {
  db: SchoolDatabase;
  onSaveClasses: (nextClasses: SchoolClass[], message: string) => Promise<void>;
  onSaveCurriculumAndSubjects: (
    nextSubjects: SubjectDef[],
    nextCurriculum: CurriculumProfile[],
    message: string
  ) => Promise<void>;
}) {
  const { lang } = useLanguage();
  const pick = (en: string, km: string, zh: string) =>
    lang === 'km' ? km : lang === 'zh' ? zh : en;

  const [tab, setTab] = useState<SubTab>('classes');

  // --- Tab 1: Class Types & Streams ---
  const [gradeListFilter, setGradeListFilter] = useState<'ALL' | '10_12' | '11_12' | number>('ALL');
  const [statusListFilter, setStatusListFilter] = useState<'ALL' | ClassStatus>('ALL');
  const [classDrafts, setClassDrafts] = useState<
    Record<string, { track: TrackType; classType: ClassLevelType; status: ClassStatus }>
  >({});
  const [savingClasses, setSavingClasses] = useState(false);

  // Add New Class form
  const [newGrade, setNewGrade] = useState<number>(10);
  const [newSection, setNewSection] = useState<string>('');
  const [newTrack, setNewTrack] = useState<TrackType>('general');
  const [newClassType, setNewClassType] = useState<ClassLevelType>('');
  const [newStatus, setNewStatus] = useState<ClassStatus>('ACTIVE');
  const [newShift, setNewShift] = useState<ShiftType>('BOTH');
  const [newClassError, setNewClassError] = useState<string>('');

  // --- Tab 2: Subjects & Max Scores per (Grade, Track, ClassType) ---
  const [ruleGrade, setRuleGrade] = useState<number>(10);
  const [ruleTrack, setRuleTrack] = useState<TrackType>('general');
  const [ruleClassType, setRuleClassType] = useState<ClassLevelType>('');

  // Local edits for rule cells: key = `${grade}|${track}|${classType}|${subjectCode}`
  const [ruleEdits, setRuleEdits] = useState<
    Record<string, { isEnabled: boolean; maxScore: number; weeklyHours: number }>
  >({});
  const [removedOverrides, setRemovedOverrides] = useState<Set<string>>(new Set());
  const [pendingNewSubjects, setPendingNewSubjects] = useState<SubjectDef[]>([]);
  const [savingRules, setSavingRules] = useState(false);

  // Add New Subject form
  const [showAddSubject, setShowAddSubject] = useState(false);
  const [subCode, setSubCode] = useState('');
  const [subKhmer, setSubKhmer] = useState('');
  const [subEnglish, setSubEnglish] = useState('');
  const [subMaxScore, setSubMaxScore] = useState(50);
  const [subHours, setSubHours] = useState(2);
  const [subGroup, setSubGroup] = useState<SubjectDef['group']>('elective');
  const [subError, setSubError] = useState('');

  // Derived sorted classes with draft overrides applied
  const mergedClasses = useMemo(() => {
    return [...db.classes]
      .sort((a, b) => a.grade - b.grade || a.classCode.localeCompare(b.classCode))
      .map((c) => {
        const draft = classDrafts[c.classCode];
        if (!draft) {
          return { ...c, classType: resolveClassType(c) };
        }
        return {
          ...c,
          track: c.grade >= 11 ? draft.track : 'general',
          classType: c.grade >= 10 ? draft.classType : '',
          status: draft.status,
        };
      });
  }, [db.classes, classDrafts]);

  const filteredClasses = useMemo(() => {
    return mergedClasses.filter((c) => {
      if (statusListFilter !== 'ALL' && c.status !== statusListFilter) return false;
      if (gradeListFilter === 'ALL') return true;
      if (gradeListFilter === '10_12') return c.grade >= 10 && c.grade <= 12;
      if (gradeListFilter === '11_12') return c.grade >= 11 && c.grade <= 12;
      return c.grade === gradeListFilter;
    });
  }, [mergedClasses, gradeListFilter, statusListFilter]);

  const studentCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of db.students) {
      if (s.status !== 'TRANSFERRED') {
        map.set(s.classCode, (map.get(s.classCode) ?? 0) + 1);
      }
    }
    return map;
  }, [db.students]);

  const dirtyClassCount = Object.keys(classDrafts).length;

  const updateClassDraft = (
    cls: SchoolClass,
    patch: Partial<{ track: TrackType; classType: ClassLevelType; status: ClassStatus }>
  ) => {
    const origTrack: TrackType = cls.grade >= 11 ? cls.track : 'general';
    const origType: ClassLevelType = resolveClassType(cls);
    const origStatus: ClassStatus = cls.status;
    const current = classDrafts[cls.classCode] ?? {
      track: origTrack,
      classType: origType,
      status: origStatus,
    };
    const next = { ...current, ...patch };
    setClassDrafts((prev) => {
      const copy = { ...prev };
      if (
        next.track === origTrack &&
        next.classType === origType &&
        next.status === origStatus
      ) {
        delete copy[cls.classCode];
      } else {
        copy[cls.classCode] = next;
      }
      return copy;
    });
  };

  const handleSaveClassChanges = async () => {
    if (dirtyClassCount === 0) return;
    setSavingClasses(true);
    try {
      const nextClasses = db.classes.map((c) => {
        const draft = classDrafts[c.classCode];
        if (!draft) return c;
        return {
          ...c,
          track: c.grade >= 11 ? draft.track : 'general',
          classType: c.grade >= 10 ? draft.classType : '',
          status: draft.status,
        };
      });
      await onSaveClasses(
        nextClasses,
        pick(
          `Updated ${dirtyClassCount} class setting(s) in Google Sheets.`,
          `បានរក្សាទុកការកំណត់ថ្នាក់ ${dirtyClassCount} ទៅ Google Sheets។`,
          `已将 ${dirtyClassCount} 个班级设置保存到 Google Sheets。`
        )
      );
      setClassDrafts({});
    } finally {
      setSavingClasses(false);
    }
  };

  const previewNewClassCode = useMemo(() => {
    const cleanSec = newSection.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleanSec) return '';
    return `${newGrade}${cleanSec}`;
  }, [newGrade, newSection]);

  const handleCreateClass = async () => {
    setNewClassError('');
    const cleanSec = newSection.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleanSec) {
      setNewClassError(
        pick('Please enter a section letter (e.g., A, G, H).', 'សូមបញ្ចូលអក្សរថ្នាក់ (ឧ. A, G, H)។', '请输入班级编号（如 A、G、H）。')
      );
      return;
    }
    const code = `${newGrade}${cleanSec}`;
    if (db.classes.some((c) => c.classCode.toUpperCase() === code)) {
      setNewClassError(
        pick(`Class ${code} already exists.`, `ថ្នាក់ ${code} មានរួចហើយ។`, `班级 ${code} 已存在。`)
      );
      return;
    }

    const assignedTrack: TrackType = newGrade >= 11 ? (newTrack === 'general' ? 'science' : newTrack) : 'general';
    const assignedType: ClassLevelType = newGrade >= 10 ? newClassType : '';

    const created: SchoolClass = {
      classCode: code,
      grade: newGrade,
      section: cleanSec,
      track: assignedTrack,
      classType: assignedType,
      shift: newShift,
      status: newStatus,
      homeroomTeacherId: '',
      maxStudents: 45,
      academicYear: db.config.activeAcademicYear,
      roomName: code,
    };

    setSavingClasses(true);
    try {
      await onSaveClasses(
        [...db.classes, created],
        pick(
          `Created class ${code}${assignedType ? ` (${assignedType})` : ''} in Google Sheets.`,
          `បានបង្កើតថ្នាក់ ${code}${assignedType ? ` (${assignedType})` : ''} ទៅ Google Sheets។`,
          `已创建班级 ${code}${assignedType ? ` (${assignedType})` : ''}。`
        )
      );
      setNewSection('');
      setNewClassType('');
      setNewStatus('ACTIVE');
    } finally {
      setSavingClasses(false);
    }
  };

  // --- Rule tab helpers ---
  const effectiveRuleTrack: TrackType = ruleGrade >= 11 ? (ruleTrack === 'general' ? 'science' : ruleTrack) : 'general';
  const effectiveRuleClassType: ClassLevelType = ruleGrade >= 10 ? ruleClassType : '';

  const allSubjects = useMemo(() => {
    const map = new Map<string, SubjectDef>();
    for (const s of db.subjects) map.set(s.code, s);
    for (const s of pendingNewSubjects) map.set(s.code, s);
    return Array.from(map.values());
  }, [db.subjects, pendingNewSubjects]);

  const ruleKey = (g: number, tr: TrackType, ct: ClassLevelType, code: string) =>
    `${g}|${tr}|${ct}|${code}`;

  const ruleRows = useMemo(() => {
    return allSubjects.map((sub) => {
      const baseExisting = db.curriculum.find(
        (p) =>
          p.grade === ruleGrade &&
          p.track === effectiveRuleTrack &&
          normalizeClassType(p.classType) === '' &&
          p.subjectCode === sub.code
      );
      const overrideExisting = effectiveRuleClassType
        ? db.curriculum.find(
            (p) =>
              p.grade === ruleGrade &&
              p.track === effectiveRuleTrack &&
              normalizeClassType(p.classType) === effectiveRuleClassType &&
              p.subjectCode === sub.code
          )
        : undefined;

      const k = ruleKey(ruleGrade, effectiveRuleTrack, effectiveRuleClassType, sub.code);
      const baseK = ruleKey(ruleGrade, effectiveRuleTrack, '', sub.code);

      const baseEdit = ruleEdits[baseK];
      const baseVal = {
        isEnabled: baseEdit?.isEnabled ?? baseExisting?.isEnabled ?? false,
        maxScore: baseEdit?.maxScore ?? baseExisting?.maxScore ?? sub.maxScore,
        weeklyHours: baseEdit?.weeklyHours ?? baseExisting?.weeklyHours ?? 2,
      };

      const specificEdit = ruleEdits[k];
      const isOverrideRemoved = removedOverrides.has(k);
      const hasOverride =
        Boolean(effectiveRuleClassType) &&
        (Boolean(specificEdit) || (Boolean(overrideExisting) && !isOverrideRemoved));

      const activeVal = !effectiveRuleClassType
        ? baseVal
        : specificEdit
          ? specificEdit
          : overrideExisting && !isOverrideRemoved
            ? {
                isEnabled: overrideExisting.isEnabled,
                maxScore: overrideExisting.maxScore,
                weeklyHours: overrideExisting.weeklyHours,
              }
            : baseVal;

      return {
        subject: sub,
        key: k,
        hasOverride,
        isEnabled: activeVal.isEnabled,
        maxScore: activeVal.maxScore,
        weeklyHours: activeVal.weeklyHours,
      };
    });
  }, [allSubjects, db.curriculum, ruleGrade, effectiveRuleTrack, effectiveRuleClassType, ruleEdits, removedOverrides]);

  const activeRuleSummary = useMemo(() => {
    const enabled = ruleRows.filter((r) => r.isEnabled);
    const totalMax = enabled.reduce((s, r) => s + (Number(r.maxScore) || 0), 0);
    const totalHours = enabled.reduce((s, r) => s + (Number(r.weeklyHours) || 0), 0);
    return {
      count: enabled.length,
      totalMax,
      totalHours,
      divisor: totalMax / 50,
    };
  }, [ruleRows]);

  const dirtyRuleCount =
    Object.keys(ruleEdits).length + removedOverrides.size + pendingNewSubjects.length;

  const setRuleField = (
    sub: SubjectDef,
    rowCurrent: { isEnabled: boolean; maxScore: number; weeklyHours: number },
    patch: Partial<{ isEnabled: boolean; maxScore: number; weeklyHours: number }>
  ) => {
    const k = ruleKey(ruleGrade, effectiveRuleTrack, effectiveRuleClassType, sub.code);
    setRemovedOverrides((prev) => {
      if (!prev.has(k)) return prev;
      const next = new Set(prev);
      next.delete(k);
      return next;
    });
    setRuleEdits((prev) => ({
      ...prev,
      [k]: {
        isEnabled: patch.isEnabled ?? rowCurrent.isEnabled,
        maxScore: patch.maxScore ?? rowCurrent.maxScore,
        weeklyHours: patch.weeklyHours ?? rowCurrent.weeklyHours,
      },
    }));
  };

  const handleClearOverride = (code: string) => {
    const k = ruleKey(ruleGrade, effectiveRuleTrack, effectiveRuleClassType, code);
    setRuleEdits((prev) => {
      const next = { ...prev };
      delete next[k];
      return next;
    });
    setRemovedOverrides((prev) => {
      const next = new Set(prev);
      next.add(k);
      return next;
    });
  };

  const handleAddSubject = () => {
    setSubError('');
    const code = slugSubjectCode(subCode || subEnglish);
    if (!code) {
      setSubError(
        pick('Please enter a subject code (letters/numbers).', 'សូមបញ្ចូលកូដមុខវិជ្ជា (អក្សរអង់គ្លេស/លេខ)។', '请输入科目代码。')
      );
      return;
    }
    if (!subKhmer.trim()) {
      setSubError(
        pick('Please enter the Khmer subject name.', 'សូមបញ្ចូលឈ្មោះមុខវិជ្ជាជាភាសាខ្មែរ។', '请输入柬文科目名称。')
      );
      return;
    }
    if (allSubjects.some((s) => s.code === code)) {
      setSubError(
        pick(`Subject code "${code}" already exists.`, `កូដមុខវិជ្ជា "${code}" មានរួចហើយ។`, `科目代码 "${code}" 已存在。`)
      );
      return;
    }
    const maxVal = Math.max(1, Number(subMaxScore) || 50);
    const hrsVal = Math.max(0, Number(subHours) || 0);
    const newSub: SubjectDef = {
      code,
      khmerName: subKhmer.trim(),
      englishName: subEnglish.trim() || code.toUpperCase(),
      maxScore: maxVal,
      requiresLab: false,
      group: subGroup,
      isActive: true,
    };
    setPendingNewSubjects((prev) => [...prev, newSub]);

    const k = ruleKey(ruleGrade, effectiveRuleTrack, effectiveRuleClassType, code);
    setRuleEdits((prev) => ({
      ...prev,
      [k]: { isEnabled: true, maxScore: maxVal, weeklyHours: hrsVal },
    }));

    setSubCode('');
    setSubKhmer('');
    setSubEnglish('');
    setSubMaxScore(50);
    setSubHours(2);
    setShowAddSubject(false);
  };

  const handleSaveRules = async () => {
    if (dirtyRuleCount === 0) return;
    setSavingRules(true);
    try {
      const nextSubjects = [...db.subjects, ...pendingNewSubjects];
      const map = new Map<string, CurriculumProfile>();

      for (const p of db.curriculum) {
        const ct = normalizeClassType(p.classType);
        const k = ruleKey(p.grade, p.track, ct, p.subjectCode);
        if (removedOverrides.has(k)) continue;
        map.set(k, { ...p, classType: ct });
      }

      for (const [k, edit] of Object.entries(ruleEdits)) {
        const [gStr, tr, ct, code] = k.split('|');
        map.set(k, {
          grade: Number(gStr) || 7,
          track: (tr as TrackType) || 'general',
          classType: normalizeClassType(ct),
          subjectCode: code,
          weeklyHours: Math.max(0, Number(edit.weeklyHours) || 0),
          maxScore: Math.max(1, Number(edit.maxScore) || 50),
          isEnabled: Boolean(edit.isEnabled),
        });
      }

      const nextCurriculum = Array.from(map.values()).sort(
        (a, b) =>
          a.grade - b.grade ||
          a.track.localeCompare(b.track) ||
          normalizeClassType(a.classType).localeCompare(normalizeClassType(b.classType)) ||
          a.subjectCode.localeCompare(b.subjectCode)
      );

      await onSaveCurriculumAndSubjects(
        nextSubjects,
        nextCurriculum,
        pick(
          `Saved curriculum rules${pendingNewSubjects.length > 0 ? ` and ${pendingNewSubjects.length} new subject(s)` : ''} to Google Sheets.`,
          `បានរក្សាទុកកម្មវិធីសិក្សា${pendingNewSubjects.length > 0 ? ` និងមុខវិជ្ជាថ្មី ${pendingNewSubjects.length}` : ''} ទៅ Google Sheets។`,
          `已保存课程规则${pendingNewSubjects.length > 0 ? `及 ${pendingNewSubjects.length} 个新科目` : ''}到 Google Sheets。`
        )
      );
      setRuleEdits({});
      setRemovedOverrides(new Set());
      setPendingNewSubjects([]);
    } finally {
      setSavingRules(false);
    }
  };

  const handleApplyOfficialPreset = async () => {
    setSavingRules(true);
    try {
      const { subjects: nextSubjects, curriculum: nextCurriculum } =
        applyOfficialMaxScoresPreset(db.subjects, db.curriculum);
      await onSaveCurriculumAndSubjects(
        nextSubjects,
        nextCurriculum,
        pick(
          'Applied official max scores (G7–8: 800, G9: 670, G10: 850, G11–12: 875) to Google Sheets.',
          'បានអនុវត្តពិន្ទុអតិបរមាផ្លូវការ (ថ្នាក់៧–៨: 800, ថ្នាក់៩: 670, ថ្នាក់១០: 850, ថ្នាក់១១–១២: 875) ទៅ Google Sheets។',
          '已将官方满分标准（7–8年级: 800, 9年级: 670, 10年级: 850, 11–12年级: 875）保存到 Google Sheets。'
        )
      );
      setRuleEdits({});
      setRemovedOverrides(new Set());
      setPendingNewSubjects([]);
    } finally {
      setSavingRules(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-medium text-[#721821]">
          {pick('Settings / Curriculum', 'ការកំណត់ / កម្មវិធីសិក្សា', '系统设置 / 课程设置')}
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <BookOpenCheck className="h-6 w-6 text-[#721821]" />
          {pick('Curriculum & Class Types', 'កម្មវិធីសិក្សា និងប្រភេទថ្នាក់', '课程与班级类型')}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {pick(
            'Define CL1/CL2/CL3 class types (Grades 10–12), Science/Social streams (Grades 11–12), and subject max scores. All grading, averages, rankings, and score entry follow these rules automatically.',
            'កំណត់ប្រភេទថ្នាក់ CL1/CL2/CL3 (ថ្នាក់ទី ១០–១២) ផ្នែកវិទ្យាសាស្ត្រ/សង្គម (ថ្នាក់ទី ១១–១២) និងពិន្ទុអតិបរមាតាមមុខវិជ្ជា។ ការគណនាពិន្ទុ ចំណាត់ថ្នាក់ និទ្ទេស និងការបញ្ចូលពិន្ទុទាំងអស់នឹងអនុវត្តតាមការកំណត់នេះ។',
            '设置班级类型 CL1/CL2/CL3（10–12年级）、理科/文科（11–12年级）以及各年级/班级类型的科目满分。所有评分、平均分、排名与成绩录入将自动遵循此规则。'
          )}
        </p>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="inline-flex rounded-xl border border-[#E7DAC6] bg-white p-1 shadow-sm">
        <button
          type="button"
          onClick={() => setTab('classes')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
            tab === 'classes'
              ? 'bg-[#721821] text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          {pick('Class Types & Streams', 'ប្រភេទថ្នាក់ និងផ្នែក', '班级类型与科类')}
        </button>
        <button
          type="button"
          onClick={() => setTab('subjects')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
            tab === 'subjects'
              ? 'bg-[#721821] text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {pick('Subjects & Max Scores', 'មុខវិជ្ជា និងពិន្ទុអតិបរមា', '科目与满分')}
        </button>
      </div>

      {/* ============ TAB 1: CLASS TYPES & STREAMS ============ */}
      {tab === 'classes' && (
        <div className="space-y-4">
          {/* Create New Class Card */}
          <div className="rounded-xl border border-[#E7DAC6] bg-white p-4 shadow-sm space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Plus className="h-4 w-4 text-[#721821]" />
              {pick('Add New Class', 'បង្កើតថ្នាក់ថ្មី', '新建班级')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {pick('Grade', 'កម្រិតថ្នាក់', '年级')}
                </label>
                <select
                  value={newGrade}
                  onChange={(e) => {
                    const g = Number(e.target.value);
                    setNewGrade(g);
                    if (g < 10) setNewClassType('');
                    if (g < 11) setNewTrack('general');
                    else if (newTrack === 'general') setNewTrack('science');
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none"
                >
                  {[7, 8, 9, 10, 11, 12].map((g) => (
                    <option key={g} value={g}>
                      {pick(`Grade ${g}`, `ថ្នាក់ទី ${g}`, `${g}年级`)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {pick('Section', 'អក្សរថ្នាក់', '班号')}
                </label>
                <input
                  type="text"
                  value={newSection}
                  onChange={(e) => setNewSection(e.target.value)}
                  placeholder="A, B, G..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none uppercase"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {pick('Stream (G11–12)', 'ផ្នែក (ថ្នាក់១១–១២)', '科类 (11–12年级)')}
                </label>
                <select
                  disabled={newGrade < 11}
                  value={newGrade >= 11 ? (newTrack === 'general' ? 'science' : newTrack) : 'general'}
                  onChange={(e) => setNewTrack(e.target.value as TrackType)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                >
                  {newGrade < 11 ? (
                    <option value="general">{getTrackLabel('general', lang)}</option>
                  ) : (
                    <>
                      <option value="science">{getTrackLabel('science', lang)}</option>
                      <option value="social">{getTrackLabel('social', lang)}</option>
                    </>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {pick('Class Type (G10–12)', 'ប្រភេទថ្នាក់ (១០–១២)', '班级类型 (10–12)')}
                </label>
                <select
                  disabled={newGrade < 10}
                  value={newGrade >= 10 ? newClassType : ''}
                  onChange={(e) => setNewClassType(e.target.value as ClassLevelType)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <option value="">{pick('Standard', 'ធម្មតា', '标准')}</option>
                  {CLASS_LEVEL_TYPES.map((ct) => (
                    <option key={ct} value={ct}>
                      {ct}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {pick('Shift', 'វេន', '班次')}
                  </label>
                  <select
                    value={newShift}
                    onChange={(e) => setNewShift(e.target.value as ShiftType)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-medium text-slate-800"
                  >
                    <option value="AM">AM</option>
                    <option value="PM">PM</option>
                    <option value="BOTH">BOTH</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {pick('Status', 'ស្ថានភាព', '状态')}
                  </label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as ClassStatus)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-medium text-slate-800"
                  >
                    <option value="ACTIVE">{pick('Active', 'សកម្ម', '启用')}</option>
                    <option value="SUSPENDED">{pick('Inactive', 'អសកម្ម', '停用')}</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                disabled={savingClasses}
                onClick={handleCreateClass}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5" />
                {previewNewClassCode
                  ? pick(`Add ${previewNewClassCode}`, `បន្ថែម ${previewNewClassCode}`, `添加 ${previewNewClassCode}`)
                  : pick('Add Class', 'បន្ថែមថ្នាក់', '添加班级')}
              </button>
            </div>
            {newClassError && (
              <p className="text-xs text-rose-600">{newClassError}</p>
            )}
          </div>

          {/* Existing Classes Table */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  {pick('Filter:', 'តម្រង៖', '筛选：')}
                </span>
                <select
                  value={String(gradeListFilter)}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === 'ALL' || val === '10_12' || val === '11_12') {
                      setGradeListFilter(val);
                    } else {
                      setGradeListFilter(Number(val));
                    }
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
                >
                  <option value="ALL">{pick('All Grades (7–12)', 'គ្រប់ថ្នាក់ (៧–១២)', '全部年级 (7–12)')}</option>
                  <option value="10_12">{pick('Grades 10–12 (CL1/CL2/CL3)', 'ថ្នាក់ទី ១០–១២ (CL1/CL2/CL3)', '10–12年级 (CL1/CL2/CL3)')}</option>
                  <option value="11_12">{pick('Grades 11–12 (Science/Social)', 'ថ្នាក់ទី ១១–១២ (វិទ្យា/សង្គម)', '11–12年级 (理科/文科)')}</option>
                  {[7, 8, 9, 10, 11, 12].map((g) => (
                    <option key={g} value={String(g)}>
                      {pick(`Grade ${g}`, `ថ្នាក់ទី ${g}`, `${g}年级`)}
                    </option>
                  ))}
                </select>
                <select
                  value={statusListFilter}
                  onChange={(e) => setStatusListFilter(e.target.value as 'ALL' | ClassStatus)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
                >
                  <option value="ALL">{pick('All Statuses', 'គ្រប់ស្ថានភាព', '全部状态')}</option>
                  <option value="ACTIVE">{pick('Active Only', 'តែថ្នាក់សកម្ម', '仅启用')}</option>
                  <option value="SUSPENDED">{pick('Inactive Only', 'តែថ្នាក់អសកម្ម', '仅停用')}</option>
                </select>
                <span className="text-xs text-slate-500">
                  {filteredClasses.length} {pick('classes', 'ថ្នាក់', '个班级')}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {dirtyClassCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setClassDrafts({})}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {pick('Discard', 'បោះបង់', '放弃更改')}
                  </button>
                )}
                <button
                  type="button"
                  disabled={dirtyClassCount === 0 || savingClasses}
                  onClick={handleSaveClassChanges}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118] disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {dirtyClassCount > 0
                    ? pick(`Save Changes (${dirtyClassCount})`, `រក្សាទុក (${dirtyClassCount})`, `保存更改 (${dirtyClassCount})`)
                    : pick('Saved', 'បានរក្សាទុក', '已保存')}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#FAF4EA] text-[#4A0F14] border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5 text-left font-semibold">{pick('Class', 'ថ្នាក់', '班级')}</th>
                    <th className="px-3 py-2.5 text-center font-semibold">{pick('Grade', 'កម្រិត', '年级')}</th>
                    <th className="px-3 py-2.5 text-center font-semibold">{pick('Students', 'សិស្ស', '学生数')}</th>
                    <th className="px-3 py-2.5 text-left font-semibold">{pick('Stream (G11–12)', 'ផ្នែក (ថ្នាក់១១–១២)', '科类 (11–12)')}</th>
                    <th className="px-3 py-2.5 text-left font-semibold">{pick('Class Type (G10–12)', 'ប្រភេទថ្នាក់ (១០–១២)', '班级类型 (10–12)')}</th>
                    <th className="px-3 py-2.5 text-center font-semibold">{pick('Status', 'ស្ថានភាព', '状态')}</th>
                    <th className="px-3 py-2.5 text-center font-semibold">{pick('Subjects / Max', 'មុខវិជ្ជា / ពិន្ទុសរុប', '科目 / 总满分')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredClasses.map((cls) => {
                    const orig = db.classes.find((x) => x.classCode === cls.classCode) ?? cls;
                    const curr = getClassCurriculum(cls, db.curriculum, allSubjects);
                    const totalMax = curr.reduce((sum, e) => sum + e.maxScore, 0);
                    const isDirty = Boolean(classDrafts[cls.classCode]);
                    const isInactive = cls.status === 'SUSPENDED';
                    return (
                      <tr
                        key={cls.classCode}
                        className={
                          isDirty
                            ? 'bg-amber-50/60'
                            : isInactive
                              ? 'bg-slate-50/80 text-slate-400'
                              : 'hover:bg-slate-50'
                        }
                      >
                        <td className={`px-3 py-2 font-mono font-semibold ${isInactive ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                          {cls.classCode}
                        </td>
                        <td className="px-3 py-2 text-center text-slate-600">{cls.grade}</td>
                        <td className="px-3 py-2 text-center tabular-nums text-slate-700">
                          {studentCounts.get(cls.classCode) ?? 0}
                        </td>
                        <td className="px-3 py-2">
                          {cls.grade >= 11 ? (
                            <select
                              value={cls.track === 'general' ? 'science' : cls.track}
                              onChange={(e) =>
                                updateClassDraft(orig, { track: e.target.value as TrackType })
                              }
                              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none"
                            >
                              <option value="science">{getTrackLabel('science', lang)}</option>
                              <option value="social">{getTrackLabel('social', lang)}</option>
                            </select>
                          ) : (
                            <span className="text-slate-500">{getTrackLabel('general', lang)}</span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {cls.grade >= 10 ? (
                            <select
                              value={cls.classType || ''}
                              onChange={(e) =>
                                updateClassDraft(orig, {
                                  classType: e.target.value as ClassLevelType,
                                })
                              }
                              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none"
                            >
                              <option value="">{pick('Standard', 'ធម្មតា', '标准')}</option>
                              {CLASS_LEVEL_TYPES.map((ct) => (
                                <option key={ct} value={ct}>
                                  {ct}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <select
                            value={cls.status}
                            onChange={(e) =>
                              updateClassDraft(orig, { status: e.target.value as ClassStatus })
                            }
                            className={`rounded-md border px-2.5 py-1 text-xs font-semibold focus:outline-none ${
                              isInactive
                                ? 'border-slate-300 bg-slate-100 text-slate-600'
                                : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            }`}
                          >
                            <option value="ACTIVE">{pick('Active', 'សកម្ម', '启用')}</option>
                            <option value="SUSPENDED">{pick('Inactive', 'អសកម្ម', '停用')}</option>
                          </select>
                        </td>
                        <td className="px-3 py-2 text-center tabular-nums text-slate-700">
                          {curr.length} {pick('subj', 'មុខ', '科')} · <strong>{totalMax}</strong>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============ TAB 2: SUBJECTS & MAX SCORES ============ */}
      {tab === 'subjects' && (
        <div className="space-y-4">
          {/* Selector bar + Live Summary */}
          <div className="rounded-xl border border-[#E7DAC6] bg-white p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {pick('Grade Level', 'កម្រិតថ្នាក់', '年级')}
                  </label>
                  <select
                    value={ruleGrade}
                    onChange={(e) => {
                      const g = Number(e.target.value);
                      setRuleGrade(g);
                      if (g < 10) setRuleClassType('');
                      if (g < 11) setRuleTrack('general');
                      else if (ruleTrack === 'general') setRuleTrack('science');
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none"
                  >
                    {[7, 8, 9, 10, 11, 12].map((g) => (
                      <option key={g} value={g}>
                        {pick(`Grade ${g}`, `ថ្នាក់ទី ${g}`, `${g}年级`)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {pick('Stream / Track', 'ផ្នែកសិក្សា', '科类')}
                  </label>
                  <select
                    disabled={ruleGrade < 11}
                    value={effectiveRuleTrack}
                    onChange={(e) => setRuleTrack(e.target.value as TrackType)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    {ruleGrade < 11 ? (
                      <option value="general">{getTrackLabel('general', lang)}</option>
                    ) : (
                      <>
                        <option value="science">{getTrackLabel('science', lang)}</option>
                        <option value="social">{getTrackLabel('social', lang)}</option>
                      </>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {pick('Class Type (G10–12)', 'ប្រភេទថ្នាក់ (១០–១២)', '班级类型 (10–12)')}
                  </label>
                  <select
                    disabled={ruleGrade < 10}
                    value={effectiveRuleClassType}
                    onChange={(e) => setRuleClassType(e.target.value as ClassLevelType)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    <option value="">
                      {pick('Default (All Types)', 'លំនាំដើម (គ្រប់ប្រភេទ)', '默认（所有类型）')}
                    </option>
                    {CLASS_LEVEL_TYPES.map((ct) => (
                      <option key={ct} value={ct}>
                        {ct} {pick('Override', 'កំណត់ដាច់ដោយឡែក', '专属规则')}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingRules}
                  onClick={handleApplyOfficialPreset}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {pick('Apply Official Max Scores', 'អនុវត្តពិន្ទុអតិបរមាផ្លូវការ', '应用官方满分')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddSubject((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#721821]/30 bg-[#FDF7F7] px-3 py-2 text-xs font-semibold text-[#721821] hover:bg-[#F7EAEA]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {pick('Add New Subject', 'បន្ថែមមុខវិជ្ជាថ្មី', '新增科目')}
                </button>
                {dirtyRuleCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setRuleEdits({});
                      setRemovedOverrides(new Set());
                      setPendingNewSubjects([]);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {pick('Discard', 'បោះបង់', '放弃')}
                  </button>
                )}
                <button
                  type="button"
                  disabled={dirtyRuleCount === 0 || savingRules}
                  onClick={handleSaveRules}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B1118] disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingRules
                    ? pick('Saving...', 'កំពុងរក្សាទុក...', '保存中...')
                    : dirtyRuleCount > 0
                      ? pick(`Save Rules (${dirtyRuleCount})`, `រក្សាទុក (${dirtyRuleCount})`, `保存规则 (${dirtyRuleCount})`)
                      : pick('Saved', 'បានរក្សាទុក', '已保存')}
                </button>
              </div>
            </div>

            {/* Live grading summary strip */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
              <span>
                {pick('Active Subjects:', 'មុខវិជ្ជាសកម្ម៖', '启用科目：')}{' '}
                <strong className="text-slate-900 tabular-nums">{activeRuleSummary.count}</strong>
              </span>
              <span>
                {pick('Total Max Score:', 'ពិន្ទុអតិបរមាសរុប៖', '总满分：')}{' '}
                <strong className="text-slate-900 tabular-nums">{activeRuleSummary.totalMax}</strong>
              </span>
              <span>
                {pick('MoEYS Divisor (/50):', 'មេគុណចែក (/៥០)៖', '折算除数 (/50)：')}{' '}
                <strong className="text-[#721821] tabular-nums">
                  {activeRuleSummary.divisor.toFixed(2)}
                </strong>
              </span>
              <span>
                {pick('Weekly Hours:', 'ម៉ោងសប្ដាហ៍៖', '周课时：')}{' '}
                <strong className="text-slate-900 tabular-nums">{activeRuleSummary.totalHours}h</strong>
              </span>
            </div>

            {/* Inline Add New Subject Form */}
            {showAddSubject && (
              <div className="rounded-lg border border-[#E7DAC6] bg-[#FAF7F2] p-3.5 space-y-3">
                <p className="text-xs font-bold text-[#59131A]">
                  {pick(
                    `Add New Subject (automatically enabled for Grade ${ruleGrade} · ${getTrackLabel(effectiveRuleTrack, lang)}${effectiveRuleClassType ? ` · ${effectiveRuleClassType}` : ''})`,
                    `បន្ថែមមុខវិជ្ជាថ្មី (បើកប្រើស្វ័យប្រវត្តិសម្រាប់ថ្នាក់ទី ${ruleGrade} · ${getTrackLabel(effectiveRuleTrack, lang)}${effectiveRuleClassType ? ` · ${effectiveRuleClassType}` : ''})`,
                    `新增科目（将自动在 ${ruleGrade}年级 · ${getTrackLabel(effectiveRuleTrack, lang)}${effectiveRuleClassType ? ` · ${effectiveRuleClassType}` : ''} 中启用）`
                  )}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {pick('Code', 'កូដ', '代码')}
                    </label>
                    <input
                      type="text"
                      value={subCode}
                      onChange={(e) => setSubCode(e.target.value)}
                      placeholder="e.g. chinese"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {pick('Khmer Name *', 'ឈ្មោះខ្មែរ *', '柬文名称 *')}
                    </label>
                    <input
                      type="text"
                      value={subKhmer}
                      onChange={(e) => setSubKhmer(e.target.value)}
                      placeholder="ភាសាចិន"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {pick('English Name', 'ឈ្មោះអង់គ្លេស', '英文名称')}
                    </label>
                    <input
                      type="text"
                      value={subEnglish}
                      onChange={(e) => setSubEnglish(e.target.value)}
                      placeholder="Chinese"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {pick('Max', 'អតិបរមា', '满分')}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={subMaxScore}
                        onChange={(e) => setSubMaxScore(Number(e.target.value) || 50)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {pick('Hours', 'ម៉ោង', '课时')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={subHours}
                        onChange={(e) => setSubHours(Number(e.target.value) || 0)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {pick('Group', 'ក្រុម', '类别')}
                    </label>
                    <select
                      value={subGroup}
                      onChange={(e) => setSubGroup(e.target.value as SubjectDef['group'])}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                    >
                      <option value="core">Core</option>
                      <option value="science">Science</option>
                      <option value="social">Social</option>
                      <option value="language">Language</option>
                      <option value="elective">Elective</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleAddSubject}
                      className="flex-1 rounded-lg bg-[#721821] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118]"
                    >
                      {pick('Add', 'បន្ថែម', '添加')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddSubject(false);
                        setSubError('');
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                    >
                      {pick('Cancel', 'បោះបង់', '取消')}
                    </button>
                  </div>
                </div>
                {subError && <p className="text-xs text-rose-600">{subError}</p>}
              </div>
            )}
          </div>

          {/* Subjects & Max Scores Table */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#FAF4EA] text-[#4A0F14] border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5 text-center font-semibold w-16">
                      {pick('On', 'ប្រើ', '启用')}
                    </th>
                    <th className="px-3 py-2.5 text-left font-semibold">
                      {pick('Subject', 'មុខវិជ្ជា', '科目')}
                    </th>
                    <th className="px-3 py-2.5 text-left font-semibold w-28">
                      {pick('Code', 'កូដ', '代码')}
                    </th>
                    <th className="px-3 py-2.5 text-center font-semibold w-32">
                      {pick('Max Score', 'ពិន្ទុអតិបរមា', '满分')}
                    </th>
                    <th className="px-3 py-2.5 text-center font-semibold w-28">
                      {pick('Hours/Wk', 'ម៉ោង/សប្ដាហ៍', '周课时')}
                    </th>
                    {effectiveRuleClassType && (
                      <th className="px-3 py-2.5 text-center font-semibold w-36">
                        {pick('Rule Source', 'ប្រភពច្បាប់', '规则来源')}
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ruleRows.map((row) => {
                    const isEdited = Boolean(ruleEdits[row.key]);
                    return (
                      <tr
                        key={row.subject.code}
                        className={
                          isEdited
                            ? 'bg-amber-50/60'
                            : !row.isEnabled
                              ? 'bg-slate-50/70 text-slate-400'
                              : 'hover:bg-slate-50'
                        }
                      >
                        <td className="px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={row.isEnabled}
                            onChange={(e) =>
                              setRuleField(row.subject, row, { isEnabled: e.target.checked })
                            }
                            className="h-4 w-4 accent-[#721821] cursor-pointer"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-900">
                            {row.subject.khmerName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {row.subject.englishName}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                          {row.subject.code}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <input
                            type="number"
                            min={1}
                            max={500}
                            value={row.maxScore}
                            onChange={(e) =>
                              setRuleField(row.subject, row, {
                                maxScore: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="w-20 rounded-md border border-slate-300 bg-white px-2 py-1 text-center text-xs font-semibold tabular-nums text-slate-900 focus:border-[#721821] focus:outline-none"
                          />
                        </td>
                        <td className="px-3 py-2 text-center">
                          <input
                            type="number"
                            min={0}
                            max={20}
                            value={row.weeklyHours}
                            onChange={(e) =>
                              setRuleField(row.subject, row, {
                                weeklyHours: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-16 rounded-md border border-slate-300 bg-white px-2 py-1 text-center text-xs tabular-nums text-slate-900 focus:border-[#721821] focus:outline-none"
                          />
                        </td>
                        {effectiveRuleClassType && (
                          <td className="px-3 py-2 text-center">
                            {row.hasOverride ? (
                              <div className="inline-flex items-center gap-1.5">
                                <span className="text-[11px] font-semibold text-[#721821]">
                                  {effectiveRuleClassType}
                                </span>
                                <button
                                  type="button"
                                  title={pick('Revert to Default', 'ត្រឡប់ទៅលំនាំដើម', '恢复默认')}
                                  onClick={() => handleClearOverride(row.subject.code)}
                                  className="text-slate-400 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                {pick('Default', 'លំនាំដើម', '默认')}
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
