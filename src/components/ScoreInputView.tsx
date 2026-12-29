import { useEffect, useMemo, useState } from 'react';
import { Lock, Save, ShieldCheck } from 'lucide-react';
import {
  EXAM_TERMS,
  MENTION_META,
  getLocalizedSubjectName,
  getMentionLabel,
  getSubjectMention,
  getTermLabel,
  getTrackLabel,
} from '../constants/moeys';
import { useLanguage } from '../i18n/LanguageContext';
import { getClassCurriculum } from '../utils/analytics';
import { resolveScoreInputScope } from '../utils/teacherSync';
import type {
  SchoolDatabase,
  ScoreRecord,
  UserRole,
} from '../types/school';
import { ConfirmModal } from './ConfirmModal';

export function ScoreInputView({
  db,
  activeRole,
  activeTeacherId,
  userEmail,
  onSaveScores,
}: {
  db: SchoolDatabase;
  activeRole: UserRole;
  activeTeacherId: string | null;
  userEmail: string;
  onSaveScores: (nextScores: ScoreRecord[], summary: string) => Promise<void>;
}) {
  const { lang, t, pick } = useLanguage();
  const scope = useMemo(
    () =>
      resolveScoreInputScope({
        role: activeRole,
        activeTeacherId,
        teachers: db.teachers,
        accounts: db.accounts,
        allClasses: db.classes.filter((c) => c.status === 'ACTIVE'),
        subjects: db.subjects,
      }),
    [activeRole, activeTeacherId, db.teachers, db.accounts, db.classes, db.subjects]
  );

  const nonAggTerms = useMemo(() => EXAM_TERMS.filter((t) => !t.isAggregate), []);
  const lockedTerms = useMemo(() => db.config.lockedTerms ?? [], [db.config.lockedTerms]);
  const lockedTermsKey = lockedTerms.join('|');

  const isTermEntryLocked = (t: (typeof nonAggTerms)[number], locked: string[]) =>
    locked.includes(t.id) ||
    (t.semester === 1 && locked.includes('SEM_1')) ||
    (t.semester === 2 && locked.includes('SEM_2'));

  const firstUnlockedTerm = useMemo(
    () => nonAggTerms.find((t) => !isTermEntryLocked(t, lockedTerms)) ?? null,
    [nonAggTerms, lockedTerms]
  );

  const [classCode, setClassCode] = useState(scope.allowedClasses[0]?.classCode ?? '');
  const [termId, setTermId] = useState(
    () => (nonAggTerms.find((t) => !isTermEntryLocked(t, lockedTerms)) ?? nonAggTerms[0])?.id ?? 'nov'
  );
  const [subjectCode, setSubjectCode] = useState(scope.allowedSubjects[0] ?? '');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Auto-catch unlocked Month/Semester whenever locked terms change
  useEffect(() => {
    const cur = nonAggTerms.find((t) => t.id === termId);
    if ((!cur || isTermEntryLocked(cur, lockedTerms)) && firstUnlockedTerm) {
      setTermId(firstUnlockedTerm.id);
    }
    // Intentionally re-run when lock configuration changes, without overriding manual dropdown selection
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockedTermsKey, firstUnlockedTerm?.id]);

  // Keep selections valid when role/teacher sync scope updates
  useEffect(() => {
    if (!scope.allowedClasses.some((c) => c.classCode === classCode)) {
      setClassCode(scope.allowedClasses[0]?.classCode ?? '');
    }
  }, [scope.allowedClasses, classCode]);

  const selectedClass = scope.allowedClasses.find((c) => c.classCode === classCode) ?? null;
  const activeTermObj = nonAggTerms.find((t) => t.id === termId) ?? null;
  const isTermLocked = activeTermObj ? isTermEntryLocked(activeTermObj, lockedTerms) : false;

  const availableSubjects = useMemo(() => {
    if (!selectedClass) return [];
    const curr = getClassCurriculum(selectedClass, db.curriculum, db.subjects);
    const hasSubjectMap = Object.keys(scope.subjectClassMap).length > 0;
    return curr.filter((entry) => {
      const code = entry.subject.code;
      if (!scope.allowedSubjects.includes(code)) return false;
      if (scope.isScopedTeacher && hasSubjectMap) {
        const mappedClasses = scope.subjectClassMap[code];
        if (mappedClasses && mappedClasses.length > 0) {
          return mappedClasses.includes(selectedClass.classCode);
        }
      }
      return true;
    });
  }, [selectedClass, db.curriculum, db.subjects, scope.allowedSubjects, scope.subjectClassMap, scope.isScopedTeacher]);

  useEffect(() => {
    if (!availableSubjects.some((e) => e.subject.code === subjectCode)) {
      setSubjectCode(availableSubjects[0]?.subject.code ?? '');
    }
  }, [availableSubjects, subjectCode]);

  const activeSubjectEntry = availableSubjects.find((e) => e.subject.code === subjectCode) ?? null;
  const maxScore = activeSubjectEntry?.maxScore ?? 50;

  const classStudents = useMemo(
    () =>
      db.students
        .filter((s) => s.status === 'ACTIVE' && s.classCode === classCode)
        .sort((a, b) => a.khmerName.localeCompare(b.khmerName)),
    [db.students, classCode]
  );

  // Hydrate input drafts from Sheets Scores table whenever selection changes
  useEffect(() => {
    const next: Record<string, string> = {};
    for (const st of classStudents) {
      const existing = db.scores.find(
        (sc) =>
          sc.academicYear === db.config.activeAcademicYear &&
          sc.classCode === classCode &&
          sc.termId === termId &&
          sc.studentId === st.studentId &&
          sc.subjectCode === subjectCode
      );
      next[st.studentId] = existing !== undefined ? String(existing.score) : '';
    }
    setDrafts(next);
  }, [classStudents, db.scores, db.config.activeAcademicYear, classCode, termId, subjectCode]);

  const dirtyCount = useMemo(() => {
    let count = 0;
    for (const st of classStudents) {
      const existing = db.scores.find(
        (sc) =>
          sc.academicYear === db.config.activeAcademicYear &&
          sc.classCode === classCode &&
          sc.termId === termId &&
          sc.studentId === st.studentId &&
          sc.subjectCode === subjectCode
      );
      const origStr = existing !== undefined ? String(existing.score) : '';
      if ((drafts[st.studentId] ?? '').trim() !== origStr) count++;
    }
    return count;
  }, [classStudents, db.scores, db.config.activeAcademicYear, classCode, termId, subjectCode, drafts]);

  const invalidCount = useMemo(() => {
    let bad = 0;
    for (const st of classStudents) {
      const raw = (drafts[st.studentId] ?? '').trim();
      if (!raw) continue;
      const num = Number(raw);
      if (Number.isNaN(num) || num < 0 || num > maxScore) bad++;
    }
    return bad;
  }, [classStudents, drafts, maxScore]);

  const handleConfirmSave = async () => {
    if (!selectedClass || !activeSubjectEntry) return;
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const targetKey = (sid: string) =>
        `${db.config.activeAcademicYear}|${classCode}|${termId}|${sid}|${subjectCode}`;
      const studentSet = new Set(classStudents.map((s) => targetKey(s.studentId)));

      const kept = db.scores.filter(
        (sc) =>
          !studentSet.has(
            `${sc.academicYear}|${sc.classCode}|${sc.termId}|${sc.studentId}|${sc.subjectCode}`
          )
      );

      const newRecords: ScoreRecord[] = [];
      for (const st of classStudents) {
        const raw = (drafts[st.studentId] ?? '').trim();
        if (!raw) continue;
        const val = Number(raw);
        if (Number.isNaN(val) || val < 0 || val > maxScore) continue;
        newRecords.push({
          academicYear: db.config.activeAcademicYear,
          classCode,
          termId,
          studentId: st.studentId,
          subjectCode,
          score: val,
          updatedAt: nowIso,
          updatedBy: userEmail,
        });
      }

      const termLabel = EXAM_TERMS.find((t) => t.id === termId)?.labelEn ?? termId;
      await onSaveScores(
        [...kept, ...newRecords],
        `Saved ${newRecords.length} score(s) for ${classCode} · ${activeSubjectEntry.subject.englishName} · ${termLabel}`
      );
      setConfirmOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const activeTeacher = activeTeacherId
    ? db.teachers.find((t) => t.teacherId === activeTeacherId)
    : null;

  const activeTermLabel = activeTermObj ? getTermLabel(activeTermObj, lang) : termId;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-medium text-emerald-700">{t.menu.score_input}</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {pick('Score Input', 'បញ្ចូលពិន្ទុ', '录入成绩')}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {pick(
            'Enter and update student scores directly in the Google Sheets Scores tab.',
            'បញ្ចូល និងកែប្រែពិន្ទុសិស្សផ្ទាល់ទៅក្នុងផ្ទាំង Scores នៃ Google Sheets។',
            '直接在 Google Sheets 的 Scores 工作表中录入和更新学生成绩。'
          )}
        </p>
      </div>

      {isTermLocked && (
        <div className="flex items-center gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            {pick(
              `This exam period (${activeTermLabel}) is locked by Super Admin. Score editing is disabled until unlocked in Settings.`,
              `សម័យប្រឡងនេះ (${activeTermLabel}) ត្រូវបានចាក់សោដោយអ្នកគ្រប់គ្រងជាន់ខ្ពស់។ មិនអាចកែប្រែពិន្ទុបានទេរហូតដល់បើកសោវិញ។`,
              `该考试期间 (${activeTermLabel}) 已被超级管理员锁定，请在设置中解锁后再编辑成绩。`
            )}
          </span>
        </div>
      )}

      {scope.isScopedTeacher && (
        <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <div>
            <span className="font-semibold text-slate-900">
              {pick(
                `Strict Synced Scope (${activeTeacher ? `${activeTeacher.khmerName} · ${activeTeacher.teacherId}` : 'Teacher'}):`,
                `វិសាលភាពសមកាលកម្មតឹងរ៉ឹង (${activeTeacher ? `${activeTeacher.khmerName} · ${activeTeacher.teacherId}` : 'គ្រូបង្រៀន'})៖`,
                `严格同步权限范围 (${activeTeacher ? `${activeTeacher.khmerName} · ${activeTeacher.teacherId}` : '教师'})：`
              )}
            </span>{' '}
            {pick(
              `Showing only your synced assigned classes (${scope.allowedClasses.map((c) => c.classCode).join(', ') || 'none'}) and subject(s) (${scope.allowedSubjects.join(', ') || 'none'}).`,
              `បង្ហាញតែថ្នាក់ (${scope.allowedClasses.map((c) => c.classCode).join(', ') || 'គ្មាន'}) និងមុខវិជ្ជា (${scope.allowedSubjects.join(', ') || 'គ្មាន'}) ដែលបានកំណត់ឱ្យអ្នកប៉ុណ្ណោះ។`,
              `仅显示已分配给您的班级 (${scope.allowedClasses.map((c) => c.classCode).join(', ') || '无'}) 与科目 (${scope.allowedSubjects.join(', ') || '无'})。`
            )}
          </div>
        </div>
      )}

      {/* Selector Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">
            {pick('Class', 'ថ្នាក់រៀន', '班级')}
          </span>
          <select
            value={classCode}
            onChange={(e) => setClassCode(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            {scope.allowedClasses.length === 0 && (
              <option value="">{pick('No assigned classes', 'គ្មានថ្នាក់ដែលបានកំណត់', '暂无分配班级')}</option>
            )}
            {scope.allowedClasses.map((c) => (
              <option key={c.classCode} value={c.classCode}>
                {c.classCode} · {pick(`Grade ${c.grade}`, `ថ្នាក់ទី ${c.grade}`, `${c.grade}年级`)} · {getTrackLabel(c.track, lang)}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">
            {pick('Exam Period', 'សម័យប្រឡង', '考试期间')}
          </span>
          <select
            value={termId}
            onChange={(e) => setTermId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            {nonAggTerms.map((tItem) => {
              const locked = isTermEntryLocked(tItem, lockedTerms);
              return (
                <option key={tItem.id} value={tItem.id}>
                  {getTermLabel(tItem, lang)}
                  {locked ? ` · ${t.status.locked}` : ''}
                </option>
              );
            })}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">
            {pick(`Subject (Max ${maxScore})`, `មុខវិជ្ជា (អតិបរមា ${maxScore})`, `科目 (满分 ${maxScore})`)}
          </span>
          <select
            value={subjectCode}
            onChange={(e) => setSubjectCode(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            {availableSubjects.length === 0 && (
              <option value="">{pick('No assigned subjects', 'គ្មានមុខវិជ្ជាដែលបានកំណត់', '暂无分配科目')}</option>
            )}
            {availableSubjects.map((entry) => (
              <option key={entry.subject.code} value={entry.subject.code}>
                {getLocalizedSubjectName(entry.subject, lang)} (/{entry.maxScore})
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Entry Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {!selectedClass || !activeSubjectEntry ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            {pick(
              'No matching class or subject is currently assigned under your active scope.',
              'មិនមានថ្នាក់ ឬមុខវិជ្ជាត្រូវគ្នាក្នុងវិសាលភាពរបស់អ្នកទេ។',
              '当前权限范围内没有匹配的班级或科目。'
            )}
          </div>
        ) : classStudents.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            {pick(
              `No active students in ${classCode} yet. Add students in Menu 3 (Students & Classes).`,
              `មិនទាន់មានសិស្សសកម្មក្នុងថ្នាក់ ${classCode} ទេ។ សូមបន្ថែមសិស្សក្នុងម៉ឺនុយទី ៣។`,
              `${classCode} 班暂无在读学生，请在菜单 3（学生与班级）中添加。`
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3 w-14">#</th>
                  <th className="px-4 py-3">{pick('Student ID', 'អត្តលេខ', '学号')}</th>
                  <th className="px-4 py-3">{pick('Khmer Name', 'គោត្តនាម និងនាម', '学生姓名')}</th>
                  <th className="px-4 py-3 w-16">{pick('Gender', 'ភេទ', '性别')}</th>
                  <th className="px-4 py-3 w-40">
                    {pick(`Score (0–${maxScore})`, `ពិន្ទុ (0–${maxScore})`, `成绩 (0–${maxScore})`)}
                  </th>
                  <th className="px-4 py-3 w-36">{pick('Mention', 'និទ្ទេស', '等级')}</th>
                  <th className="px-4 py-3 w-28">{pick('Result', 'លទ្ធផល', '结果')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {classStudents.map((st, idx) => {
                  const raw = drafts[st.studentId] ?? '';
                  const num = raw.trim() === '' ? null : Number(raw);
                  const invalid = num !== null && (Number.isNaN(num) || num < 0 || num > maxScore);
                  const mention = num !== null && !invalid ? getSubjectMention(num, maxScore) : null;
                  const passed = mention !== null && mention !== 'F';
                  return (
                    <tr key={st.studentId} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-2.5 font-mono tabular-nums text-xs text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-xs text-slate-700">
                        {st.studentId}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        {st.khmerName}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">
                        {st.gender === 'F' ? t.status.femaleShort : t.status.maleShort}
                      </td>
                      <td className="px-4 py-2">
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max={maxScore}
                          disabled={isTermLocked}
                          value={raw}
                          onChange={(e) =>
                            setDrafts((prev) => ({ ...prev, [st.studentId]: e.target.value }))
                          }
                          placeholder="—"
                          className={`w-28 rounded-md border px-2.5 py-1.5 font-mono tabular-nums text-sm focus:outline-none focus:ring-2 disabled:bg-slate-100 disabled:text-slate-500 ${
                            invalid
                              ? 'border-rose-400 bg-rose-50 text-rose-800 focus:ring-rose-500/20'
                              : 'border-slate-200 bg-white text-slate-900 focus:border-emerald-500 focus:ring-emerald-500/20'
                          }`}
                        />
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium">
                        {invalid ? (
                          <span className="text-rose-600">
                            {pick('Out of range', 'លើសកំណត់', '超出范围')}
                          </span>
                        ) : mention ? (
                          <span className={MENTION_META[mention].textClass}>
                            {mention} · {getMentionLabel(mention, lang)}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium">
                        {mention ? (
                          <span className={passed ? 'text-emerald-700' : 'text-rose-700'}>
                            {passed ? t.status.pass : t.status.fail}
                          </span>
                        ) : (
                          <span className="text-slate-400">{t.status.noScore}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bottom Save Bar */}
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur">
        <div className="text-xs text-slate-600">
          {isTermLocked ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-rose-700">
              <Lock className="h-3.5 w-3.5" />
              {pick(`Term locked (${activeTermLabel})`, `បានចាក់សោ (${activeTermLabel})`, `已锁定 (${activeTermLabel})`)}
            </span>
          ) : invalidCount > 0 ? (
            <span className="font-medium text-rose-700">
              {pick(
                `${invalidCount} score(s) out of range (0–${maxScore}). Fix before saving.`,
                `ពិន្ទុ ${invalidCount} លើសកំណត់ (0–${maxScore})។ សូមកែមុនរក្សាទុក។`,
                `有 ${invalidCount} 个成绩超出范围 (0–${maxScore})，请先修正。`
              )}
            </span>
          ) : dirtyCount > 0 ? (
            <span className="font-medium text-emerald-700">
              {pick(
                `${dirtyCount} unsaved change(s) ready to save to Google Sheets.`,
                `មានការកែប្រែ ${dirtyCount} រួចរាល់សម្រាប់រក្សាទុកទៅ Google Sheets។`,
                `有 ${dirtyCount} 项未保存更改，可保存至 Google Sheets。`
              )}
            </span>
          ) : (
            <span>
              {pick(
                `Showing ${classStudents.length} student(s) · ${activeTermLabel}`,
                `បង្ហាញសិស្ស ${classStudents.length} នាក់ · ${activeTermLabel}`,
                `显示 ${classStudents.length} 名学生 · ${activeTermLabel}`
              )}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          disabled={isTermLocked || !selectedClass || !activeSubjectEntry || dirtyCount === 0 || invalidCount > 0}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {isTermLocked ? <Lock className="h-4 w-4" /> : <Save className="h-4 w-4" />}
          {isTermLocked
            ? t.status.locked
            : `${pick('Save to Sheets', 'រក្សាទុកទៅ Sheets', '保存到表格')}${dirtyCount > 0 ? ` (${dirtyCount})` : ''}`}
        </button>
      </div>

      <ConfirmModal
        open={confirmOpen}
        title={pick(
          'Save Scores to Google Sheets?',
          'រក្សាទុកពិន្ទុទៅ Google Sheets?',
          '保存成绩到 Google Sheets？'
        )}
        description={pick(
          `This will update the Scores tab in "${db.spreadsheetTitle}" for ${classCode} — ${activeSubjectEntry?.subject.englishName ?? ''}.`,
          `វានឹងធ្វើបច្ចុប្បន្នភាពផ្ទាំង Scores ក្នុង "${db.spreadsheetTitle}" សម្រាប់ថ្នាក់ ${classCode} — ${activeSubjectEntry?.subject.khmerName ?? ''}។`,
          `这将更新“${db.spreadsheetTitle}”中 ${classCode} 班 — ${activeSubjectEntry ? getLocalizedSubjectName(activeSubjectEntry.subject, lang) : ''} 的 Scores 工作表。`
        )}
        details={[
          `${pick('Exam Period', 'សម័យប្រឡង', '考试期间')}: ${activeTermLabel}`,
          `${pick('Modified rows', 'ជួរដែលបានកែប្រែ', '修改行数')}: ${dirtyCount}`,
          `${pick('Academic Year', 'ឆ្នាំសិក្សា', '学年')}: ${db.config.activeAcademicYear}`,
        ]}
        confirmLabel={pick('Save to Sheets', 'រក្សាទុកទៅ Sheets', '保存到表格')}
        busy={saving}
        onConfirm={handleConfirmSave}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
