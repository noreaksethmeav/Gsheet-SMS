import { RotateCcw, Search, X } from 'lucide-react';
import {
  MENTION_ORDER,
  getLocalizedSubjectName,
  getMentionLabel,
  getTermLabel,
  getTrackLabel,
} from '../constants/moeys';
import { useLanguage } from '../i18n/LanguageContext';
import {
  DEFAULT_EXAM_FILTERS,
  getAvailableTermsForSemester,
} from '../utils/analytics';
import type {
  ExamFilterState,
  MentionGrade,
  SchoolClass,
  SubjectDef,
  TrackType,
} from '../types/school';

export function MultiCriteriaFilterBar({
  filters,
  onChange,
  authorizedClasses,
  unionSubjects,
  activeFilterCount,
  scopeSummaryText,
}: {
  filters: ExamFilterState;
  onChange: (next: ExamFilterState) => void;
  authorizedClasses: SchoolClass[];
  unionSubjects: SubjectDef[];
  activeFilterCount: number;
  scopeSummaryText: string;
}) {
  const { lang, t, pick } = useLanguage();
  const activeAuthorized = authorizedClasses.filter((c) => c.status === 'ACTIVE');
  const availableGrades = Array.from(new Set(activeAuthorized.map((c) => c.grade))).sort(
    (a, b) => a - b
  );

  // Track options valid under chosen grade
  const gradeFilteredClasses =
    filters.gradeFilter === 'ALL'
      ? activeAuthorized
      : activeAuthorized.filter((c) => c.grade === filters.gradeFilter);
  const availableTracks = Array.from(
    new Set(gradeFilteredClasses.map((c) => c.track))
  ) as TrackType[];

  // Class dropdown options narrowed by Grade & Track
  const classOptionsPool = gradeFilteredClasses.filter((c) =>
    filters.trackFilter === 'ALL' ? true : c.track === filters.trackFilter
  );
  const classesByGrade = new Map<number, SchoolClass[]>();
  for (const c of classOptionsPool) {
    const arr = classesByGrade.get(c.grade) ?? [];
    arr.push(c);
    classesByGrade.set(c.grade, arr);
  }
  const groupedGrades = Array.from(classesByGrade.keys()).sort((a, b) => a - b);

  const availableTerms = getAvailableTermsForSemester(filters.semesterFilter);

  const handleGradeChange = (val: string) => {
    const nextGrade: 'ALL' | number = val === 'ALL' ? 'ALL' : Number(val);
    const nextClass = nextGrade === 'ALL' ? 'ALL' : `ALL_GRADE_${nextGrade}`;
    const nextPool =
      nextGrade === 'ALL'
        ? activeAuthorized
        : activeAuthorized.filter((c) => c.grade === nextGrade);
    const validTracks = new Set(nextPool.map((c) => c.track));
    const nextTrack =
      filters.trackFilter !== 'ALL' && validTracks.has(filters.trackFilter)
        ? filters.trackFilter
        : 'ALL';

    onChange({
      ...filters,
      gradeFilter: nextGrade,
      classSelection: nextClass,
      trackFilter: nextTrack,
    });
  };

  const handleTrackChange = (val: string) => {
    const nextTrack = val as 'ALL' | TrackType;
    const pool = gradeFilteredClasses.filter((c) =>
      nextTrack === 'ALL' ? true : c.track === nextTrack
    );
    let nextClass = filters.classSelection;
    if (
      nextClass !== 'ALL' &&
      !nextClass.startsWith('ALL_GRADE_') &&
      !pool.some((c) => c.classCode === nextClass)
    ) {
      nextClass = filters.gradeFilter === 'ALL' ? 'ALL' : `ALL_GRADE_${filters.gradeFilter}`;
    }
    onChange({
      ...filters,
      trackFilter: nextTrack,
      classSelection: nextClass,
    });
  };

  const handleSemesterChange = (val: string) => {
    const nextSem: 'ALL' | 1 | 2 = val === 'ALL' ? 'ALL' : (Number(val) as 1 | 2);
    const terms = getAvailableTermsForSemester(nextSem);
    const nextTerm = terms.some((t) => t.id === filters.termId)
      ? filters.termId
      : terms[0]?.id ?? 'nov';
    onChange({
      ...filters,
      semesterFilter: nextSem,
      termId: nextTerm,
    });
  };

  const handleClassChange = (val: string) => {
    if (val.startsWith('ALL_GRADE_')) {
      const g = Number(val.replace('ALL_GRADE_', ''));
      onChange({ ...filters, gradeFilter: g, classSelection: val });
      return;
    }
    if (val === 'ALL') {
      onChange({ ...filters, gradeFilter: 'ALL', classSelection: 'ALL' });
      return;
    }
    const found = activeAuthorized.find((c) => c.classCode === val);
    onChange({
      ...filters,
      classSelection: val,
      gradeFilter: found ? found.grade : filters.gradeFilter,
    });
  };

  const hasNonDefault =
    activeFilterCount > 0 || filters.termId !== DEFAULT_EXAM_FILTERS.termId;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 no-print">
      {/* Quiet header row */}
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
          <span className="truncate max-w-md text-slate-500">{scopeSummaryText}</span>
        </div>
        {hasNonDefault && (
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_EXAM_FILTERS })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t.actions.resetFilters}
          </button>
        )}
      </div>

      {/* Row 1 — Scope & Period */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">
            {pick('Grade Level', 'កម្រិតថ្នាក់', '年级')}
          </span>
          <select
            value={filters.gradeFilter === 'ALL' ? 'ALL' : String(filters.gradeFilter)}
            onChange={(e) => handleGradeChange(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="ALL">
              {availableGrades.length === 0
                ? pick('No Active Grades', 'គ្មានកម្រិតសកម្ម', '无启用年级')
                : availableGrades.length === 6 && availableGrades[0] === 7 && availableGrades[5] === 12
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
            {pick('Class Scope', 'វិសាលភាពថ្នាក់', '班级范围')}
          </span>
          <select
            value={filters.classSelection}
            onChange={(e) => handleClassChange(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="ALL">
              {pick(`All Classes (${classOptionsPool.length})`, `គ្រប់ថ្នាក់ (${classOptionsPool.length})`, `全部班级 (${classOptionsPool.length})`)}
            </option>
            {groupedGrades.map((g) => (
              <optgroup key={g} label={pick(`Grade ${g}`, `ថ្នាក់ទី ${g}`, `${g}年级`)}>
                <option value={`ALL_GRADE_${g}`}>
                  {pick(
                    `All — Grade ${g} (${classesByGrade.get(g)?.length ?? 0})`,
                    `ទាំងអស់ — ថ្នាក់ទី ${g} (${classesByGrade.get(g)?.length ?? 0})`,
                    `全部 — ${g}年级 (${classesByGrade.get(g)?.length ?? 0})`
                  )}
                </option>
                {(classesByGrade.get(g) ?? []).map((c) => (
                  <option key={c.classCode} value={c.classCode}>
                    {c.classCode} · {getTrackLabel(c.track, lang)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">
            {pick('Curriculum Track', 'ផ្នែកសិក្សា', '分科方向')}
          </span>
          <select
            value={filters.trackFilter}
            onChange={(e) => handleTrackChange(e.target.value)}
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

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">
              {pick('Semester', 'ឆមាស', '学期')}
            </span>
            <select
              value={filters.semesterFilter === 'ALL' ? 'ALL' : String(filters.semesterFilter)}
              onChange={(e) => handleSemesterChange(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="ALL">{pick('All', 'ទាំងអស់', '全部')}</option>
              <option value="1">{pick('Sem 1', 'ឆមាស១', '第1学期')}</option>
              <option value="2">{pick('Sem 2', 'ឆមាស២', '第2学期')}</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">
              {pick('Exam Period', 'ខែ/ប្រឡង', '考试周期')}
            </span>
            <select
              value={filters.termId}
              onChange={(e) => onChange({ ...filters, termId: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              {availableTerms.map((term) => (
                <option key={term.id} value={term.id}>
                  {getTermLabel(term, lang)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Row 2 — Student & Performance Filters */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">
            {pick('Subject Focus', 'មុខវិជ្ជា', '科目筛选')}
          </span>
          <select
            value={filters.subjectFilter}
            onChange={(e) => onChange({ ...filters, subjectFilter: e.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="ALL">
              {pick('All Subjects (Overall)', 'គ្រប់មុខវិជ្ជា (សរុប)', '全部科目（总评）')}
            </option>
            {unionSubjects.map((s) => (
              <option key={s.code} value={s.code}>
                {getLocalizedSubjectName(s, lang)}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">
            {pick('Gender', 'ភេទ', '性别')}
          </span>
          <select
            value={filters.genderFilter}
            onChange={(e) =>
              onChange({ ...filters, genderFilter: e.target.value as ExamFilterState['genderFilter'] })
            }
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="ALL">{pick('All Genders', 'គ្រប់ភេទ', '全部性别')}</option>
            <option value="M">{t.status.male}</option>
            <option value="F">{t.status.female}</option>
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">
            {pick('Mention Grade (A–F)', 'និទ្ទេស (A–F)', '等级 (A–F)')}
          </span>
          <select
            value={filters.mentionFilter}
            onChange={(e) =>
              onChange({ ...filters, mentionFilter: e.target.value as 'ALL' | MentionGrade })
            }
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="ALL">{pick('All Mentions', 'គ្រប់និទ្ទេស', '全部等级')}</option>
            {MENTION_ORDER.map((m) => (
              <option key={m} value={m}>
                {m} · {getMentionLabel(m, lang)}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">
            {pick('Pass / Fail Status', 'ស្ថានភាពជាប់ / ធ្លាក់', '及格状态')}
          </span>
          <select
            value={filters.passFailFilter}
            onChange={(e) =>
              onChange({
                ...filters,
                passFailFilter: e.target.value as ExamFilterState['passFailFilter'],
              })
            }
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="ALL">{pick('All Statuses', 'គ្រប់ស្ថានភាព', '全部状态')}</option>
            <option value="pass">{pick('Passed (≥25/50)', 'ជាប់ (≥25/50)', '及格 (≥25/50)')}</option>
            <option value="fail">{pick('Failed (<25/50)', 'ធ្លាក់ (<25/50)', '不及格 (<25/50)')}</option>
            <option value="no_score">{t.status.noScore}</option>
          </select>
        </label>
      </div>

      {/* Row 3 — Search & Top-N Segmented Control */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={filters.studentSearch}
            onChange={(e) => onChange({ ...filters, studentSearch: e.target.value })}
            placeholder={pick(
              'Search student name, ID, or class...',
              'ស្វែងរកឈ្មោះសិស្ស អត្តលេខ ឬថ្នាក់...',
              '搜索学生姓名、学号或班级...'
            )}
            className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-8 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          />
          {filters.studentSearch && (
            <button
              type="button"
              onClick={() => onChange({ ...filters, studentSearch: '' })}
              className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
              aria-label={t.actions.close}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
            {pick('Top-N Rank', 'ចំណាត់ថ្នាក់កំពូល', '前N名')}
          </span>
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(['ALL', 3, 5, 10] as const).map((opt) => {
              const active = filters.topNFilter === opt;
              return (
                <button
                  key={String(opt)}
                  type="button"
                  onClick={() => onChange({ ...filters, topNFilter: opt })}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt === 'ALL'
                    ? pick('All', 'ទាំងអស់', '全部')
                    : pick(`Top ${opt}`, `កំពូល ${opt}`, `前 ${opt} 名`)}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
