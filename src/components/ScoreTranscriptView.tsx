import { useMemo, useRef, useState } from 'react';
import { Download, FileDown, FileSpreadsheet, Loader2, Printer, RotateCcw, Search } from 'lucide-react';
import {
  EXAM_TERMS,
  SCHOOL_LOGO_URL,
  SCHOOL_NAME_EN,
  SCHOOL_NAME_KM,
  getTermLabel,
  getTrackLabel,
} from '../constants/moeys';
import { useLanguage } from '../i18n/LanguageContext';
import type { GenderType, SchoolClass, SchoolDatabase, TrackType } from '../types/school';
import { downloadCsv } from '../utils/exports';
import { exportSheetsToA4PortraitPdf } from '../utils/pdfExport';

const MIN_ROWS_PER_COL = 30;

type SortMode = 'khmer_name' | 'student_id' | 'gender_female_first' | 'gender_male_first';

function formatKhmerDate(isoDate: string): string {
  if (!isoDate) return '........./......../202....';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function getSectionLabel(cls: SchoolClass): string {
  if (cls.section) return cls.section;
  const stripped = cls.classCode.replace(new RegExp(`^${cls.grade}`), '');
  return stripped || cls.classCode;
}

export function ScoreTranscriptView({
  db,
  authorizedClasses,
  onExportToGoogleSheet,
}: {
  db: SchoolDatabase;
  authorizedClasses: SchoolClass[];
  onExportToGoogleSheet?: (
    title: string,
    sheets: Array<{ name: string; rows: (string | number)[][] }>
  ) => Promise<void>;
}) {
  const { lang } = useLanguage();
  const pick = (en: string, km: string, zh: string) =>
    lang === 'km' ? km : lang === 'zh' ? zh : en;

  const activeClasses = useMemo(
    () =>
      authorizedClasses
        .filter((c) => c.status === 'ACTIVE')
        .sort((a, b) => a.grade - b.grade || a.classCode.localeCompare(b.classCode)),
    [authorizedClasses]
  );

  const availableGrades = useMemo(
    () => Array.from(new Set(activeClasses.map((c) => c.grade))).sort((a, b) => a - b),
    [activeClasses]
  );

  const availableTracks = useMemo(
    () => Array.from(new Set(activeClasses.map((c) => c.track))) as TrackType[],
    [activeClasses]
  );

  const [gradeFilter, setGradeFilter] = useState<string>('ALL');
  const [trackFilter, setTrackFilter] = useState<string>('ALL');
  const [classCode, setClassCode] = useState<string>(activeClasses[0]?.classCode || 'ALL');
  const [termId, setTermId] = useState<string>('nov');
  const [examDate, setExamDate] = useState<string>('');
  const [genderFilter, setGenderFilter] = useState<'ALL' | GenderType>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('khmer_name');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingSheet, setExportingSheet] = useState(false);
  const [exportError, setExportError] = useState<string>('');

  const sheetRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const matchingClasses = useMemo(
    () =>
      activeClasses.filter((c) => {
        if (gradeFilter !== 'ALL' && String(c.grade) !== gradeFilter) return false;
        if (trackFilter !== 'ALL' && c.track !== trackFilter) return false;
        return true;
      }),
    [activeClasses, gradeFilter, trackFilter]
  );

  const targetClasses = useMemo(() => {
    if (classCode === 'ALL') return matchingClasses;
    const found = matchingClasses.find((c) => c.classCode === classCode);
    return found ? [found] : matchingClasses.slice(0, 1);
  }, [classCode, matchingClasses]);

  const effectiveClassValue =
    classCode === 'ALL' ? 'ALL' : targetClasses[0]?.classCode || 'ALL';

  const termMeta = useMemo(
    () => EXAM_TERMS.find((t) => t.id === termId) || EXAM_TERMS[0],
    [termId]
  );

  const termShortKm = useMemo(
    () => termMeta.labelKm.replace(/^ប្រឡង/, '').replace(/^ខែ/, ''),
    [termMeta.labelKm]
  );

  const classSheets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return targetClasses.map((cls) => {
      const list = db.students.filter((s) => {
        if (s.classCode !== cls.classCode || s.status === 'TRANSFERRED') return false;
        if (genderFilter !== 'ALL' && s.gender !== genderFilter) return false;
        if (q) {
          const hay = `${s.studentId} ${s.khmerName} ${s.englishName}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      list.sort((a, b) => {
        if (sortMode === 'student_id') return a.studentId.localeCompare(b.studentId);
        if (sortMode === 'gender_female_first') {
          if (a.gender !== b.gender) return a.gender === 'F' ? -1 : 1;
        } else if (sortMode === 'gender_male_first') {
          if (a.gender !== b.gender) return a.gender === 'M' ? -1 : 1;
        }
        return a.khmerName.localeCompare(b.khmerName, 'km');
      });

      const rowsPerCol = Math.max(MIN_ROWS_PER_COL, Math.ceil(list.length / 2));
      return {
        cls,
        sectionLabel: getSectionLabel(cls),
        students: list,
        rowsPerCol,
        rowIndices: Array.from({ length: rowsPerCol }, (_, i) => i),
      };
    });
  }, [targetClasses, db.students, genderFilter, searchQuery, sortMode]);

  const totalMatchedStudents = useMemo(
    () => classSheets.reduce((sum, s) => sum + s.students.length, 0),
    [classSheets]
  );

  const activeFilterCount =
    (gradeFilter !== 'ALL' ? 1 : 0) +
    (trackFilter !== 'ALL' ? 1 : 0) +
    (effectiveClassValue === 'ALL' ? 1 : 0) +
    (genderFilter !== 'ALL' ? 1 : 0) +
    (sortMode !== 'khmer_name' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0) +
    (examDate ? 1 : 0);

  const scopeSlug =
    effectiveClassValue === 'ALL'
      ? gradeFilter !== 'ALL'
        ? `grade${gradeFilter}`
        : 'all_classes'
      : effectiveClassValue;

  const handleResetFilters = () => {
    setGradeFilter('ALL');
    setTrackFilter('ALL');
    setClassCode(activeClasses[0]?.classCode || 'ALL');
    setGenderFilter('ALL');
    setSortMode('khmer_name');
    setSearchQuery('');
    setExamDate('');
    setExportError('');
  };

  const handleGradeChange = (nextGrade: string) => {
    setGradeFilter(nextGrade);
    const nextPool = activeClasses.filter((c) => {
      if (nextGrade !== 'ALL' && String(c.grade) !== nextGrade) return false;
      if (trackFilter !== 'ALL' && c.track !== trackFilter) return false;
      return true;
    });
    if (classCode !== 'ALL' && !nextPool.some((c) => c.classCode === classCode)) {
      setClassCode(nextPool[0]?.classCode || 'ALL');
    }
  };

  const handleTrackChange = (nextTrack: string) => {
    setTrackFilter(nextTrack);
    const nextPool = activeClasses.filter((c) => {
      if (gradeFilter !== 'ALL' && String(c.grade) !== gradeFilter) return false;
      if (nextTrack !== 'ALL' && c.track !== nextTrack) return false;
      return true;
    });
    if (classCode !== 'ALL' && !nextPool.some((c) => c.classCode === classCode)) {
      setClassCode(nextPool[0]?.classCode || 'ALL');
    }
  };

  const handleExportCsv = () => {
    if (classSheets.length === 0) return;
    const header = ['No', 'Student ID', 'Student Name', 'Gender', 'Score', 'Other'];
    const allRows: (string | number)[][] = [];

    classSheets.forEach((sheet, sheetIdx) => {
      if (sheetIdx > 0) allRows.push([]);
      allRows.push([`${SCHOOL_NAME_KM} (${SCHOOL_NAME_EN}) - បញ្ជីសម្រង់ពិន្ទុប្រឡង`]);
      allRows.push([
        `ថ្នាក់ទី ${sheet.cls.grade} "${sheet.sectionLabel}"`,
        `សម័យប្រឡង: ${termMeta.labelKm}`,
        `ឆ្នាំសិក្សា: ${db.config.activeAcademicYear}`,
        `កាលបរិច្ឆេទប្រឡង: ${formatKhmerDate(examDate)}`,
      ]);
      allRows.push(header);
      sheet.students.forEach((st, idx) => {
        allRows.push([
          idx + 1,
          st.studentId,
          st.khmerName,
          st.gender === 'F' ? 'ស្រី' : 'ប្រុស',
          '',
          '',
        ]);
      });
    });

    downloadCsv(`score_transcript_${scopeSlug}_${termId}.csv`, allRows);
  };

  const handleExportPdf = async () => {
    if (classSheets.length === 0 || exportingPdf) return;
    setExportError('');
    setExportingPdf(true);
    try {
      const elements = classSheets
        .map((sheet) => sheetRefs.current[sheet.cls.classCode])
        .filter((el): el is HTMLDivElement => Boolean(el));
      await exportSheetsToA4PortraitPdf(
        elements,
        `score_transcript_${scopeSlug}_${termId}.pdf`
      );
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : pick(
              'PDF export failed. Please try again.',
              'មិនអាចទាញយក PDF បានទេ។ សូមព្យាយាមម្តងទៀត។',
              'PDF 导出失败，请重试。'
            )
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportGoogleSheet = async () => {
    if (!onExportToGoogleSheet || classSheets.length === 0 || exportingSheet) return;
    setExportError('');
    setExportingSheet(true);
    try {
      const sheets = classSheets.map((sheet) => {
        const rows: (string | number)[][] = [
          ['ព្រះរាជាណាចក្រកម្ពុជា — ជាតិ សាសនា ព្រះមហាក្សត្រ'],
          [
            `បញ្ជីសម្រង់ពិន្ទុប្រឡង ${termShortKm} ថ្នាក់ទី ${sheet.cls.grade} "${sheet.sectionLabel}" ឆ្នាំសិក្សា ${db.config.activeAcademicYear}`,
          ],
          [`កាលបរិច្ឆេទប្រឡង: ${formatKhmerDate(examDate)}`],
          [],
          ['Nº', 'Student ID', 'Student Name', 'Score', 'Other', 'Nº', 'Student ID', 'Student Name', 'Score', 'Other'],
        ];
        sheet.rowIndices.forEach((rowIdx) => {
          const leftNum = rowIdx + 1;
          const rightNum = rowIdx + 1 + sheet.rowsPerCol;
          const leftStudent = sheet.students[rowIdx];
          const rightStudent = sheet.students[rowIdx + sheet.rowsPerCol];
          rows.push([
            leftNum,
            leftStudent?.studentId || '',
            leftStudent?.khmerName || '',
            '',
            '',
            rightNum,
            rightStudent?.studentId || '',
            rightStudent?.khmerName || '',
            '',
            '',
          ]);
        });
        return {
          name: sheet.cls.classCode.replace(/[:\\/?*[\]]/g, '-').slice(0, 31) || 'Class',
          rows,
        };
      });

      const title = `បញ្ជីសម្រង់ពិន្ទុ_${termShortKm}_${scopeSlug}_${db.config.activeAcademicYear}`;
      await onExportToGoogleSheet(title, sheets);
    } finally {
      setExportingSheet(false);
    }
  };

  if (activeClasses.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        {pick('No active classes available.', 'មិនទាន់មានថ្នាក់រៀនសកម្មទេ។', '暂无可用班级。')}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Multi-criteria Filter Controls Bar */}
      <div className="rounded-xl border border-[#E7DAC6] bg-white p-4 shadow-sm no-print space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-800">
              {pick('Filter Options', 'ជម្រើសតម្រង', '筛选条件')}
            </span>
            {activeFilterCount > 0 && (
              <span className="ml-2 text-[#721821] font-medium">
                · {activeFilterCount} {pick('active', 'កំពុងប្រើ', '已启用')}
              </span>
            )}
            <span className="ml-2 text-slate-400">
              · {classSheets.length}{' '}
              {pick(classSheets.length === 1 ? 'sheet' : 'sheets', 'សន្លឹក', '份')} ·{' '}
              {totalMatchedStudents} {pick('students', 'សិស្ស', '名学生')}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {pick('Reset Filters', 'កំណត់ឡើងវិញ', '重置筛选')}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              {pick('Export CSV', 'ទាញយក CSV', '导出 CSV')}
            </button>
            <button
              type="button"
              disabled={exportingPdf || classSheets.length === 0}
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#721821]/30 bg-[#FDF7F7] px-3 py-1.5 text-xs font-semibold text-[#721821] hover:bg-[#F7EAEA] disabled:opacity-60"
            >
              {exportingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileDown className="h-3.5 w-3.5" />
              )}
              {exportingPdf
                ? pick('Exporting PDF...', 'កំពុងបង្កើត PDF...', '正在导出 PDF...')
                : pick('Export PDF', 'ទាញយក PDF', '导出 PDF')}
            </button>
            {onExportToGoogleSheet && (
              <button
                type="button"
                disabled={exportingSheet || classSheets.length === 0}
                onClick={handleExportGoogleSheet}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
              >
                {exportingSheet ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                )}
                {exportingSheet
                  ? pick('Exporting...', 'កំពុងបញ្ជូន...', '正在导出...')
                  : pick('Google Sheet', 'Google Sheet', 'Google 表格')}
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#721821] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118]"
            >
              <Printer className="h-3.5 w-3.5" />
              {classSheets.length > 1
                ? pick(
                    `Print ${classSheets.length} Pages (A4)`,
                    `បោះពុម្ព ${classSheets.length} សន្លឹក (A4)`,
                    `打印 ${classSheets.length} 页 (A4)`
                  )
                : pick('Print A4 Portrait', 'បោះពុម្ព A4 បញ្ឈរ', '打印 A4 纵向')}
            </button>
          </div>
        </div>

        {exportError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {exportError}
          </div>
        )}

        {/* Row 1: Grade, Track, Class Scope, Exam Period, Exam Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {pick('Grade Level', 'កម្រិតថ្នាក់', '年级')}
            </label>
            <select
              value={gradeFilter}
              onChange={(e) => handleGradeChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none"
            >
              <option value="ALL">
                {pick('All Grades', 'គ្រប់កម្រិតថ្នាក់', '全部年级')}
              </option>
              {availableGrades.map((g) => (
                <option key={g} value={String(g)}>
                  {pick(`Grade ${g}`, `ថ្នាក់ទី ${g}`, `${g}年级`)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {pick('Curriculum Track', 'ផ្នែកសិក្សា', '科类')}
            </label>
            <select
              value={trackFilter}
              onChange={(e) => handleTrackChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none"
            >
              <option value="ALL">{pick('All Tracks', 'គ្រប់ផ្នែក', '全部科类')}</option>
              {availableTracks.map((tr) => (
                <option key={tr} value={tr}>
                  {getTrackLabel(tr, lang)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {pick('Class', 'ថ្នាក់', '班级')}
            </label>
            <select
              value={effectiveClassValue}
              onChange={(e) => setClassCode(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none"
            >
              <option value="ALL">
                {pick(
                  `All Matching Classes (${matchingClasses.length})`,
                  `គ្រប់ថ្នាក់ (${matchingClasses.length} ថ្នាក់)`,
                  `全部匹配班级 (${matchingClasses.length})`
                )}
              </option>
              {matchingClasses.map((c) => (
                <option key={c.classCode} value={c.classCode}>
                  {c.classCode} ({pick(`Grade ${c.grade}`, `ថ្នាក់ទី${c.grade}`, `${c.grade}年级`)} ·{' '}
                  {getTrackLabel(c.track, lang)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {pick('Exam Period', 'ខែ / ឆមាស', '考试期间')}
            </label>
            <select
              value={termId}
              onChange={(e) => setTermId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none"
            >
              {EXAM_TERMS.filter((t) => !t.isAggregate).map((t) => (
                <option key={t.id} value={t.id}>
                  {getTermLabel(t, lang)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {pick('Exam Date (Optional)', 'កាលបរិច្ឆេទប្រឡង', '考试日期（可选）')}
            </label>
            <input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none"
            />
          </div>
        </div>

        {/* Row 2: Gender, Sort Order, Search */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {pick('Gender', 'ភេទ', '性别')}
            </label>
            <select
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value as 'ALL' | GenderType)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none"
            >
              <option value="ALL">{pick('All Genders', 'គ្រប់ភេទ', '全部性别')}</option>
              <option value="F">{pick('Female', 'ស្រី', '女')}</option>
              <option value="M">{pick('Male', 'ប្រុស', '男')}</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {pick('Sort Students By', 'តម្រៀបតាម', '排序方式')}
            </label>
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none"
            >
              <option value="khmer_name">
                {pick('Khmer Name (A–Z)', 'ឈ្មោះខ្មែរ (ក–អ)', '柬文姓名排序')}
              </option>
              <option value="student_id">
                {pick('Student ID', 'អត្តលេខសិស្ស', '学号排序')}
              </option>
              <option value="gender_female_first">
                {pick('Female First', 'ស្រីមុន', '女生优先')}
              </option>
              <option value="gender_male_first">
                {pick('Male First', 'ប្រុសមុន', '男生优先')}
              </option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {pick('Search Student', 'ស្វែងរកសិស្ស', '搜索学生')}
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={pick(
                  'Search student name or ID...',
                  'វាយឈ្មោះសិស្ស ឬអត្តលេខ...',
                  '输入学生姓名或学号...'
                )}
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#721821] focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Printable A4 Portrait Sheets (1 page per class, 2-column 60-row layout, no subject) */}
      {classSheets.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          {pick(
            'No classes match the current filter.',
            'គ្មានថ្នាក់រៀនត្រូវនឹងតម្រងទេ។',
            '没有符合筛选条件的班级。'
          )}
        </div>
      ) : (
        <div className="space-y-6 print:space-y-0 overflow-x-auto pb-2 print:overflow-visible print:pb-0">
          {classSheets.map((sheet, sheetIdx) => {
            const isLast = sheetIdx === classSheets.length - 1;
            return (
              <div
                key={sheet.cls.classCode}
                ref={(el) => {
                  sheetRefs.current[sheet.cls.classCode] = el;
                }}
                className={`print-sheet print-a4-portrait mx-auto w-[210mm] max-w-full bg-white border border-slate-300 shadow-sm px-[9mm] py-[8mm] text-black ${
                  !isLast ? 'print-page-break-after' : ''
                }`}
              >
                {/* Official centered header */}
                <div className="flex flex-col items-center text-center mb-3 print:mb-2.5">
                  <img
                    src={SCHOOL_LOGO_URL}
                    alt={SCHOOL_NAME_EN}
                    className="h-14 w-14 object-contain mb-1.5 print:h-[14mm] print:w-[14mm]"
                  />
                  <p className="text-[12px] font-bold leading-snug tracking-normal">
                    ព្រះរាជាណាចក្រកម្ពុជា — ជាតិ សាសនា ព្រះមហាក្សត្រ
                  </p>
                  <h2 className="text-[14px] font-bold leading-snug mt-0.5 tracking-normal">
                    បញ្ជីសម្រង់ពិន្ទុប្រឡង {termShortKm} ថ្នាក់ទី {sheet.cls.grade} &ldquo;
                    {sheet.sectionLabel}&rdquo; ឆ្នាំសិក្សា {db.config.activeAcademicYear}
                  </h2>
                  <p className="text-[12px] font-bold leading-snug mt-0.5 tracking-normal">
                    កាលបរិច្ឆេទប្រឡង: {formatKhmerDate(examDate)}
                  </p>
                </div>

                {/* 2-Column 60-Row Score Collection Table */}
                <table className="w-full table-fixed border-collapse border border-black text-[10.5px] leading-[1.35]">
                  <colgroup>
                    <col className="w-[3.7%]" />
                    <col className="w-[11.2%]" />
                    <col className="w-[21.5%]" />
                    <col className="w-[6.8%]" />
                    <col className="w-[6.8%]" />
                    <col className="w-[3.7%]" />
                    <col className="w-[11.2%]" />
                    <col className="w-[21.5%]" />
                    <col className="w-[6.8%]" />
                    <col className="w-[6.8%]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-slate-50 print:bg-white">
                      <th className="border border-black px-0.5 py-1.5 text-center font-bold">Nº</th>
                      <th className="border border-black px-1 py-1.5 text-center font-bold">
                        Student ID
                      </th>
                      <th className="border border-black px-1.5 py-1.5 text-center font-bold">
                        Student Name
                      </th>
                      <th className="border border-black px-0.5 py-1.5 text-center font-bold">
                        Score
                      </th>
                      <th className="border border-black border-r-2 border-r-black px-0.5 py-1.5 text-center font-bold">
                        Other
                      </th>
                      <th className="border border-black px-0.5 py-1.5 text-center font-bold">Nº</th>
                      <th className="border border-black px-1 py-1.5 text-center font-bold">
                        Student ID
                      </th>
                      <th className="border border-black px-1.5 py-1.5 text-center font-bold">
                        Student Name
                      </th>
                      <th className="border border-black px-0.5 py-1.5 text-center font-bold">
                        Score
                      </th>
                      <th className="border border-black px-0.5 py-1.5 text-center font-bold">
                        Other
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sheet.rowIndices.map((rowIdx) => {
                      const leftNum = rowIdx + 1;
                      const rightNum = rowIdx + 1 + sheet.rowsPerCol;
                      const leftStudent = sheet.students[rowIdx];
                      const rightStudent = sheet.students[rowIdx + sheet.rowsPerCol];
                      return (
                        <tr key={rowIdx} className="h-[7.2mm]">
                          {/* Left half */}
                          <td className="border border-black px-0.5 text-center tabular-nums">
                            {leftNum}
                          </td>
                          <td className="border border-black px-1 text-center font-mono text-[9.5px] whitespace-nowrap">
                            {leftStudent?.studentId || ''}
                          </td>
                          <td className="border border-black px-1.5 text-left whitespace-nowrap">
                            {leftStudent?.khmerName || ''}
                          </td>
                          <td className="border border-black px-0.5" />
                          <td className="border border-black border-r-2 border-r-black px-0.5" />

                          {/* Right half */}
                          <td className="border border-black px-0.5 text-center tabular-nums">
                            {rightNum}
                          </td>
                          <td className="border border-black px-1 text-center font-mono text-[9.5px] whitespace-nowrap">
                            {rightStudent?.studentId || ''}
                          </td>
                          <td className="border border-black px-1.5 text-left whitespace-nowrap">
                            {rightStudent?.khmerName || ''}
                          </td>
                          <td className="border border-black px-0.5" />
                          <td className="border border-black px-0.5" />
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
