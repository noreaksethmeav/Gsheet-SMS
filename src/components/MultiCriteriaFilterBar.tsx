import { RotateCcw, Search, X } from 'lucide-react';
import { MENTION_ORDER, TRACK_LABELS } from '../constants/moeys';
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
          <span className="text-sm font-semibold text-slate-900">Filter Criteria</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-slate-700">
            {activeFilterCount} active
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
            Reset Filters
          </button>
        )}
      </div>

      {/* Row 1 — Scope & Period */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">
            Grade Level
          </span>
          <select
            value={filters.gradeFilter === 'ALL' ? 'ALL' : String(filters.gradeFilter)}
            onChange={(e) => handleGradeChange(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="ALL">All Grades (7–12)</option>
            {availableGrades.map((g) => (
              <option key={g} value={String(g)}>
                Grade {g}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">
            Class Scope
          </span>
          <select
            value={filters.classSelection}
            onChange={(e) => handleClassChange(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="ALL">All Classes ({classOptionsPool.length})</option>
            {groupedGrades.map((g) => (
              <optgroup key={g} label={`Grade ${g}`}>
                <option value={`ALL_GRADE_${g}`}>
                  All — Grade {g} ({classesByGrade.get(g)?.length ?? 0})
                </option>
                {(classesByGrade.get(g) ?? []).map((c) => (
                  <option key={c.classCode} value={c.classCode}>
                    {c.classCode} · {TRACK_LABELS[c.track].en}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">
            Curriculum Track
          </span>
          <select
            value={filters.trackFilter}
            onChange={(e) => handleTrackChange(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="ALL">All Tracks</option>
            {availableTracks.map((tr) => (
              <option key={tr} value={tr}>
                {TRACK_LABELS[tr].en} ({TRACK_LABELS[tr].km})
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">Semester</span>
            <select
              value={filters.semesterFilter === 'ALL' ? 'ALL' : String(filters.semesterFilter)}
              onChange={(e) => handleSemesterChange(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="ALL">All</option>
              <option value="1">Sem 1</option>
              <option value="2">Sem 2</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">Exam Period</span>
            <select
              value={filters.termId}
              onChange={(e) => onChange({ ...filters, termId: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              {availableTerms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.labelEn}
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
            Subject Focus
          </span>
          <select
            value={filters.subjectFilter}
            onChange={(e) => onChange({ ...filters, subjectFilter: e.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="ALL">All Subjects (Overall)</option>
            {unionSubjects.map((s) => (
              <option key={s.code} value={s.code}>
                {s.khmerName} · {s.englishName}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Gender</span>
          <select
            value={filters.genderFilter}
            onChange={(e) =>
              onChange({ ...filters, genderFilter: e.target.value as ExamFilterState['genderFilter'] })
            }
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="ALL">All Genders</option>
            <option value="M">Male (ប្រុស)</option>
            <option value="F">Female (ស្រី)</option>
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">
            Mention Grade (A–F)
          </span>
          <select
            value={filters.mentionFilter}
            onChange={(e) =>
              onChange({ ...filters, mentionFilter: e.target.value as 'ALL' | MentionGrade })
            }
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="ALL">All Mentions</option>
            {MENTION_ORDER.map((m) => (
              <option key={m} value={m}>
                Mention {m}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">
            Pass / Fail Status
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
            <option value="ALL">All Statuses</option>
            <option value="pass">Passed (≥25/50)</option>
            <option value="fail">Failed (&lt;25/50)</option>
            <option value="no_score">No Score</option>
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
            placeholder="Search student name, ID, or class..."
            className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-8 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          />
          {filters.studentSearch && (
            <button
              type="button"
              onClick={() => onChange({ ...filters, studentSearch: '' })}
              className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
            Top-N Rank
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
                  {opt === 'ALL' ? 'All' : `Top ${opt}`}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
