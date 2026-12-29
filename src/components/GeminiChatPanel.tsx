import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { SCHOOL_NAME_EN, SCHOOL_NAME_KM } from '../constants/moeys';
import { useLanguage } from '../i18n/LanguageContext';
import type { SchoolDatabase } from '../types/school';

export type GeminiModelId = 'gemini-helium' | 'gemini-3.5-flash-lite';

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  model?: GeminiModelId;
  timestamp: string;
}

interface RolePreset {
  id: string;
  labelKm: string;
  labelEn: string;
  labelZh: string;
  instruction: string;
  starters: { en: string[]; km: string[]; zh: string[] };
}

const ROLE_PRESETS: RolePreset[] = [
  {
    id: 'admin',
    labelKm: 'ជំនួយការរដ្ឋបាលសាលា',
    labelEn: 'School Admin Assistant',
    labelZh: '学校行政助理',
    instruction: `You are an experienced multilingual (Khmer, English, and Chinese) school administration assistant for ${SCHOOL_NAME_KM} (${SCHOOL_NAME_EN}) following Cambodian Ministry of Education, Youth and Sport (MoEYS) standards. Respond clearly and politely in the user's language, using structured steps when helpful.`,
    starters: {
      en: [
        'Write a short parent announcement in Khmer about monthly exams.',
        'Summarize our school stats briefly in Khmer and English.',
        'Draft a teacher meeting agenda for semester review.',
      ],
      km: [
        'សរសេរសេចក្តីជូនដំណឹងខ្លីដល់អាណាព្យាបាលអំពីការប្រឡងប្រចាំខែ។',
        'សង្ខេបស្ថិតិសាលារបស់យើងជាភាសាខ្មែរ និងអង់គ្លេស។',
        'ព្រាងរបៀបវារៈប្រជុំគ្រូសម្រាប់ការវាយតម្លៃឆមាស។',
      ],
      zh: [
        '用高棉语写一份简短的月考家长通知。',
        '用中英双语简要总结我校统计数据。',
        '起草一份学期复盘教师会议议程。',
      ],
    },
  },
  {
    id: 'lesson',
    labelKm: 'អ្នករៀបចំមេរៀន និងសំណួរ',
    labelEn: 'Lesson & Quiz Planner',
    labelZh: '备课与测验助手',
    instruction: `You are a secondary-school pedagogy and curriculum specialist for ${SCHOOL_NAME_EN} (Grades 7–12). Help teachers write clear lesson plans, practice exercises, quizzes with answer keys, and differentiated teaching tips in Khmer, English, or Chinese.`,
    starters: {
      en: [
        'Create a 45-minute Grade 10 Math lesson outline on quadratic equations.',
        'Generate 5 multiple-choice review questions for Grade 9 Physics.',
        'Suggest ways to help struggling students improve in Khmer Literature.',
      ],
      km: [
        'បង្កើតកិច្ចតែងការបង្រៀនគណិតវិទ្យាថ្នាក់ទី ១០ រយៈពេល ៤៥ នាទី។',
        'បង្កើតសំណួរពហុជ្រើសរើស ៥ សម្រាប់រូបវិទ្យាថ្នាក់ទី ៩។',
        'ណែនាំវិធីជួយសិស្សខ្សោយឱ្យប្រសើរឡើងលើអក្សរសាស្ត្រខ្មែរ។',
      ],
      zh: [
        '编写一份 45 分钟的高一数学二次方程教案大纲。',
        '生成 5 道九年级物理选择题复习题。',
        '为薄弱学生提供提高高棉语文学成绩的建议。',
      ],
    },
  },
  {
    id: 'analyst',
    labelKm: 'អ្នកវិភាគទិន្នន័យសាលា',
    labelEn: 'School Data Analyst',
    labelZh: '学校数据分析师',
    instruction: `You are an academic data analyst for ${SCHOOL_NAME_EN}. Interpret aggregate MoEYS exam statistics (A–F mention scale on 0–50 average), pass rates, class loads, and attendance summaries objectively. Give practical, actionable recommendations without inventing numbers that are not provided.`,
    starters: {
      en: [
        'What actions should a school prioritize when many students score D or E?',
        'How should we structure remedial classes using our current class count?',
        'Explain MoEYS A–F grading thresholds clearly for parents.',
      ],
      km: [
        'តើសាលាគួរអនុវត្តវិធានការអ្វីខ្លះនៅពេលសិស្សច្រើនទទួលបាននិទ្ទេស D ឬ E?',
        'តើគួររៀបចំថ្នាក់បំប៉នយ៉ាងដូចម្តេចតាមចំនួនថ្នាក់បច្ចុប្បន្ន?',
        'ពន្យល់អំពីកម្រិតនិទ្ទេស A–F របស់ MoEYS ឱ្យងាយយល់សម្រាប់អាណាព្យាបាល។',
      ],
      zh: [
        '当较多学生得分在 D 或 E 时，学校应优先采取哪些措施？',
        '如何根据当前班级数量安排补习课程？',
        '用通俗方式向家长解释 MoEYS A–F 等级标准。',
      ],
    },
  },
  {
    id: 'translator',
    labelKm: 'អ្នកបកប្រែ ខ្មែរ ↔ EN ↔ 中文',
    labelEn: 'Translator (KH ↔ EN ↔ CH)',
    labelZh: '翻译助手 (高棉 ↔ 英 ↔ 中)',
    instruction:
      'You are an accurate, formal translator specializing in Cambodian education documents (Khmer, English, and Simplified Chinese). Translate the user text faithfully while preserving MoEYS terminology, tone, and formatting.',
    starters: {
      en: [
        'Translate to formal Khmer: Please submit monthly exam scores before Friday.',
        'Translate to English: សូមអាណាព្យាបាលចូលរួមប្រជុំនៅថ្ងៃសៅរ៍។',
      ],
      km: [
        'បកប្រែទៅជាភាសាអង់គ្លេសផ្លូវការ៖ សូមអាណាព្យាបាលចូលរួមប្រជុំនៅថ្ងៃសៅរ៍។',
        'បកប្រែទៅជាភាសាចិន៖ សូមបញ្ជូនពិន្ទុប្រឡងប្រចាំខែមុនថ្ងៃសុក្រ។',
      ],
      zh: [
        '翻译为正式高棉语：请在周五前提交月考成绩。',
        '翻译为中文：សូមអាណាព្យាបាលចូលរួមប្រជុំនៅថ្ងៃសៅរ៍។',
      ],
    },
  },
  {
    id: 'custom',
    labelKm: 'កំណត់តួនាទីផ្ទាល់ខ្លួន',
    labelEn: 'Custom Role',
    labelZh: '自定义角色',
    instruction: `You are a helpful multilingual assistant for ${SCHOOL_NAME_EN}.`,
    starters: { en: [], km: [], zh: [] },
  },
];

const MODEL_OPTIONS: Array<{
  id: GeminiModelId;
  label: string;
  descEn: string;
  descKm: string;
  descZh: string;
}> = [
  {
    id: 'gemini-helium',
    label: 'Gemini Helium',
    descEn: 'General & balanced reasoning',
    descKm: 'ឆ្លាតវៃ និងមានតុល្យភាព',
    descZh: '通用均衡推理',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    descEn: 'Fast, lightweight replies',
    descKm: 'ឆ្លើយតបរហ័ស និងស្រាល',
    descZh: '快速轻量回复',
  },
];

function buildAggregateSchoolContext(db: SchoolDatabase): string {
  const activeClasses = db.classes.filter((c) => c.status === 'ACTIVE');
  const activeStudents = db.students.filter((s) => s.status === 'ACTIVE');
  const femaleStudents = activeStudents.filter((s) => s.gender === 'F').length;
  const activeTeachers = db.teachers.filter((t) => t.status === 'active');
  const activeSubjects = db.subjects.filter((s) => s.isActive).map((s) => `${s.englishName} (${s.khmerName})`);
  const gradeCounts = new Map<number, number>();
  for (const c of activeClasses) {
    gradeCounts.set(c.grade, (gradeCounts.get(c.grade) || 0) + 1);
  }
  const gradeSummary = Array.from(gradeCounts.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([g, n]) => `Grade ${g}: ${n} classes`)
    .join(', ');

  return [
    `School: ${SCHOOL_NAME_EN} (${SCHOOL_NAME_KM})`,
    `Academic Year: ${db.config.activeAcademicYear}, Active Semester: ${db.config.activeSemester}`,
    `Active Classes: ${activeClasses.length} (${gradeSummary || 'none'})`,
    `Active Students: ${activeStudents.length} (Female: ${femaleStudents})`,
    `Active Teachers: ${activeTeachers.length}`,
    `Score Records Stored: ${db.scores.length}, Attendance Records Stored: ${db.attendance.length}`,
    `Subjects: ${activeSubjects.join(', ') || 'none'}`,
    `Locked Terms: ${(db.config.lockedTerms ?? []).join(', ') || 'none'}`,
  ].join('\n');
}

export function GeminiChatPanel({
  db,
  compact = false,
  onClose,
}: {
  db: SchoolDatabase;
  compact?: boolean;
  onClose?: () => void;
}) {
  const { lang, pick } = useLanguage();
  const [roleId, setRoleId] = useState<string>('admin');
  const [customInstruction, setCustomInstruction] = useState<string>(ROLE_PRESETS[0].instruction);
  const [model, setModel] = useState<GeminiModelId>('gemini-helium');
  const [includeContext, setIncludeContext] = useState<boolean>(true);
  const [showSettings, setShowSettings] = useState<boolean>(!compact);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const activePreset = useMemo(
    () => ROLE_PRESETS.find((r) => r.id === roleId) ?? ROLE_PRESETS[0],
    [roleId]
  );

  const schoolContext = useMemo(
    () => (includeContext ? buildAggregateSchoolContext(db) : ''),
    [includeContext, db]
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy]);

  const handleSelectRole = (nextRoleId: string) => {
    setRoleId(nextRoleId);
    const preset = ROLE_PRESETS.find((r) => r.id === nextRoleId);
    if (preset) {
      setCustomInstruction(preset.instruction);
    }
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim();
    if (!text || busy) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const historyPayload = messages.slice(-20).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setDraft('');
    setError(null);
    setBusy(true);

    try {
      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          systemInstruction: customInstruction,
          schoolContext,
          history: historyPayload,
          message: text,
        }),
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          'The AI chat server endpoint is unavailable on static hosting. Open the hosted app server to chat.'
        );
      }

      const data = (await resp.json()) as { reply?: string; error?: string; model?: GeminiModelId };
      if (!resp.ok || !data.reply) {
        throw new Error(data.error || `Request failed (${resp.status}).`);
      }

      const modelMsg: ChatMessage = {
        id: `m_${Date.now()}`,
        role: 'model',
        text: data.reply,
        model: data.model ?? model,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, modelMsg]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI chat service.');
    } finally {
      setBusy(false);
      textareaRef.current?.focus();
    }
  };

  const handleCopy = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId((cur) => (cur === msg.id ? null : cur)), 1800);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  };

  const presetLabel = (r: RolePreset) => pick(r.labelEn, r.labelKm, r.labelZh);
  const activeStarters = activePreset.starters[lang];

  return (
    <div
      className={`flex flex-col bg-white overflow-hidden ${
        compact
          ? 'h-[600px] max-h-[82vh] rounded-2xl border border-[#E0CAA9] shadow-2xl'
          : 'h-[calc(100vh-140px)] min-h-[540px] rounded-xl border border-[#E7DAC6] shadow-sm'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[#7B2830] bg-[#59131A] px-4 py-3 text-white shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#7A2D28] border border-[#C89B62]/60 text-[#FBE6BE]">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-[#FBE6BE]">
              {pick('School AI Assistant', 'ជំនួយការ AI សាលារៀន', '学校 AI 助手')}
            </h2>
            <p className="truncate text-[11px] text-[#E8CEC2]">
              {presetLabel(activePreset)} · {model}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowSettings((s) => !s)}
            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors inline-flex items-center gap-1 ${
              showSettings
                ? 'border-[#E0B073] bg-[#7A2D28] text-[#FBE6BE]'
                : 'border-[#8D4A48] bg-transparent text-[#F5E6DC] hover:bg-[#6E1A22]'
            }`}
            title={pick('Role & model settings', 'ការកំណត់តួនាទី និងម៉ូដែល', '角色与模型设置')}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {pick('Role & Model', 'តួនាទី និងម៉ូដែល', '角色与模型')}
            </span>
          </button>
          <button
            type="button"
            disabled={messages.length === 0 && !error}
            onClick={() => {
              setMessages([]);
              setError(null);
            }}
            className="rounded-lg border border-[#8D4A48] p-1.5 text-[#F5E6DC] hover:bg-[#6E1A22] disabled:opacity-40"
            title={pick('New conversation', 'ការសន្ទនាថ្មី', '新对话')}
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#8D4A48] p-1.5 text-[#F5E6DC] hover:bg-[#6E1A22]"
              aria-label={pick('Close chat', 'បិទផ្ទាំងជជែក', '关闭对话')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Role & Model Configuration */}
      {showSettings && (
        <div className="border-b border-[#E7DAC6] bg-[#FAF5EC] px-4 py-3 space-y-3 text-xs shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#59131A] mb-1">
                {pick('Assistant Role', 'តួនាទីជំនួយការ', '助手角色')}
              </label>
              <select
                value={roleId}
                onChange={(e) => handleSelectRole(e.target.value)}
                className="w-full rounded-lg border border-[#D8C6AA] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none"
              >
                {ROLE_PRESETS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {presetLabel(r)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#59131A] mb-1">
                {pick('Model', 'ម៉ូដែល', '模型')}
              </label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value as GeminiModelId)}
                className="w-full rounded-lg border border-[#D8C6AA] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-[#721821] focus:outline-none"
              >
                {MODEL_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} — {pick(opt.descEn, opt.descKm, opt.descZh)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#59131A] mb-1">
              {pick('System Instruction', 'សេចក្តីណែនាំប្រព័ន្ធ', '系统提示词')}
            </label>
            <textarea
              rows={2}
              value={customInstruction}
              onChange={(e) => {
                setCustomInstruction(e.target.value);
                if (roleId !== 'custom') setRoleId('custom');
              }}
              className="w-full rounded-lg border border-[#D8C6AA] bg-white px-2.5 py-1.5 text-[11px] text-slate-700 leading-relaxed focus:border-[#721821] focus:outline-none resize-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeContext}
                onChange={(e) => setIncludeContext(e.target.checked)}
                className="rounded border-slate-300 text-[#721821] focus:ring-[#721821]"
              />
              {pick(
                'Include aggregate school counts (no student names/phones)',
                'រួមបញ្ចូលស្ថិតិសរុបសាលា (គ្មានឈ្មោះ ឬលេខទូរស័ព្ទសិស្ស)',
                '包含学校汇总统计（不含学生姓名/电话）'
              )}
            </label>
            <span className="text-[10px] text-slate-500">
              {pick('Free-tier models active', 'ប្រើម៉ូដែលឥតគិតថ្លៃ', '使用免费版模型')}
            </span>
          </div>
        </div>
      )}

      {/* Scrollable Message Thread */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-[#FBF8F3]">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center px-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FAF0DC] border border-[#E0CAA9] text-[#721821] mb-3">
              <MessageSquare className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-bold text-[#4A0F14]">
              {pick('Hello! How can I help you today?', 'សួស្តី! តើខ្ញុំអាចជួយអ្វីបានខ្លះ?', '您好！有什么我可以帮您的？')}
            </h3>
            <p className="mt-1 text-xs text-slate-600 max-w-sm">
              {pick(
                'Ask in English, Khmer, or Chinese. Choose a role above to draft notices, plan lessons, analyze stats, or translate.',
                'សួរជាភាសាខ្មែរ អង់គ្លេស ឬចិន។ ជ្រើសតួនាទីខាងលើដើម្បីសរសេរសេចក្តីជូនដំណឹង រៀបចំមេរៀន វិភាគស្ថិតិ ឬបកប្រែ។',
                '支持英文、高棉语或中文提问。请在上方选择角色以起草通知、备课、分析数据或翻译文档。'
              )}
            </p>

            {activeStarters.length > 0 && (
              <div className="mt-4 flex flex-col gap-2 w-full max-w-md">
                {activeStarters.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void handleSend(prompt)}
                    className="rounded-lg border border-[#E0CAA9] bg-white px-3 py-2 text-left text-xs text-[#4A322A] hover:border-[#721821] hover:bg-[#FAF5EC] transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex gap-2.5 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
              >
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${
                    isUser
                      ? 'bg-[#721821] border-[#59131A] text-white'
                      : 'bg-[#FAF0DC] border-[#D4A56A] text-[#59131A]'
                  }`}
                >
                  {isUser ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                </div>
                <div
                  className={`group max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed shadow-sm ${
                    isUser
                      ? 'bg-[#721821] text-white rounded-tr-sm'
                      : 'bg-white border border-[#E7DAC6] text-slate-800 rounded-tl-sm'
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                  <div
                    className={`mt-1.5 flex items-center justify-between gap-3 text-[10px] ${
                      isUser ? 'text-[#F5DCD2]' : 'text-slate-400'
                    }`}
                  >
                    <span>
                      {msg.timestamp}
                      {!isUser && msg.model ? ` · ${msg.model}` : ''}
                    </span>
                    {!isUser && (
                      <button
                        type="button"
                        onClick={() => void handleCopy(msg)}
                        className="inline-flex items-center gap-1 hover:text-[#721821] transition-colors"
                        title={pick('Copy reply', 'ចម្លងចម្លើយ', '复制回复')}
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" />
                            <span className="text-emerald-700">{pick('Copied', 'បានចម្លង', '已复制')}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>{pick('Copy', 'ចម្លង', '复制')}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}

        {busy && (
          <div className="flex gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border bg-[#FAF0DC] border-[#D4A56A] text-[#59131A]">
              <Bot className="h-4 w-4" />
            </div>
            <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-sm border border-[#E7DAC6] bg-white px-4 py-2.5 text-xs text-slate-600 shadow-sm">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#721821]" />
              <span>{pick(`Thinking with ${model}...`, `កំពុងគិតជាមួយ ${model}...`, `正在使用 ${model} 思考...`)}</span>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="border-t border-[#E7DAC6] bg-white p-3 shrink-0"
      >
        <div className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            rows={1}
            value={draft}
            disabled={busy}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder={pick(
              'Type a message in English, Khmer, or Chinese... (Enter to send)',
              'សរសេរសំណួរជាភាសាខ្មែរ អង់គ្លេស ឬចិន... (Enter ដើម្បីផ្ញើ)',
              '输入英文、高棉语或中文消息... (按 Enter 发送)'
            )}
            className="flex-1 max-h-32 min-h-[40px] rounded-xl border border-[#D8C6AA] bg-[#FBF8F3] px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 focus:border-[#721821] focus:bg-white focus:outline-none resize-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#721821] text-white hover:bg-[#59131A] transition-colors disabled:opacity-40"
            aria-label={pick('Send message', 'ផ្ញើសារ', '发送消息')}
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
