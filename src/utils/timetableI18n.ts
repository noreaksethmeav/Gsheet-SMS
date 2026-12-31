import type { AppLang } from '../i18n/translations';
import type { DayOfWeek, FeasibilityIssue, TimetableRunResult } from '../types/school';

export const DAY_LABELS: Record<DayOfWeek, { en: string; km: string; zh: string }> = {
  Mon: { en: 'Mon', km: 'ច័ន្ទ', zh: '周一' },
  Tue: { en: 'Tue', km: 'អង្គារ', zh: '周二' },
  Wed: { en: 'Wed', km: 'ពុធ', zh: '周三' },
  Thu: { en: 'Thu', km: 'ព្រហស្បតិ៍', zh: '周四' },
  Fri: { en: 'Fri', km: 'សុក្រ', zh: '周五' },
  Sat: { en: 'Sat', km: 'សៅរ៍', zh: '周六' },
};

export function getDayLabel(day: DayOfWeek, lang: AppLang): string {
  return DAY_LABELS[day]?.[lang] ?? day;
}

export const TIMETABLE_COPY = {
  en: {
    eyebrow: '8. Auto-Timetable',
    title: 'Smart Auto-Timetable',
    subtitle:
      'Morning 07:00–11:00 (M1–M4) · Afternoon 14:00–17:00 (A1–A2, A3 last resort) · Sat M1–M4 (3–4h) · 2h can split 1+1 · Teacher overtime OK.',
    semester1: 'Semester 1',
    semester2: 'Semester 2',
    runSolver: 'Run Smart Scheduler',
    saveTimetable: 'Save Timetable',
    print: 'Print',
    tabGrid: (blocks: number) => `Timetable Grid (${blocks} blocks)`,
    tabAudit: (errs: number, warns: number) => `Feasibility Audit (${errs} err · ${warns} warn)`,
    tabCurriculum: 'Curriculum Profiles (G7–12)',
    feasible: 'Feasible',
    capacityIssues: (n: number) => `${n} capacity issue(s)`,
    labsLabel: (demand: number, supply: number) => `Labs: ${demand}h / ${supply}h`,
    autoSyncedBadge: (pairs: number, teachers: number) =>
      `Auto-synced: ${pairs} class-subject links (${teachers} active teachers)`,
    saveRulesToSheets: 'Save Rules to Sheets',
    placedBlocks: 'Placed Blocks',
    placedHours: 'Placed Hours',
    lastResortA3: 'A3 (4–5 PM)',
    lastResortTag: 'Last resort',
    hardConflicts: 'Hard Conflicts',
    swapRecoveries: 'Swap Recoveries',
    splitFallbacks: '2h → 1+1 Splits',
    teacherIdleGaps: 'Teacher Idle Gaps',
    solverTime: 'Solver Time',
    viewClass: 'By Class',
    viewTeacher: 'By Teacher',
    viewRoom: 'By Room',
    clearUnpinned: 'Clear Unpinned',
    periodCol: 'Period',
    satPmFree: 'Sat PM Closed',
    satM5Closed: 'Sat M5 Closed',
    computerLab: (rm: string) => `Computer Lab: ${rm}`,
    contSuffix: '(cont.)',
    pinSlot: 'Pin slot',
    unpinSlot: 'Unpin slot',
    removeSlot: 'Remove slot',
    dailyLoadTitle: 'Daily Load Balance (School-Wide Hours)',
    scheduledHours: 'Scheduled hrs',
    dailyComplianceTitle: 'Class Daily Hours Check (Mon–Fri: 4–6h · Sat: 3–4h)',
    dailyComplianceEmpty:
      'Run the scheduler or load a saved timetable to check per-class daily hour compliance.',
    dailyAllOk: (n: number) => `All ${n} active classes meet daily targets (4–6h Mon–Fri, 3–4h Sat).`,
    dailyUnderLabel: 'Below min',
    dailyOverLabel: 'Over max',
    dailyOkLabel: 'On target',
    colClass: 'Class',
    colWeek: 'Week',
    unplacedTitle: 'Unplaced Blocks',
    unplacedPrompt:
      'Click "Run Smart Scheduler" to execute the Dynamic MRV solver and inspect placement diagnostics.',
    unplacedZero: '100% of assigned teacher blocks were placed with 0 hard conflicts.',
    policyTitle: 'Capacity Policy Controls (Mon–Fri 4–6h · Sat M1–M4: 3–4h)',
    morningPeriodsLabel: 'Weekday Morning Periods (Mon–Fri)',
    morningOption4: '4 periods — 07:00–11:00 (Official, 24h/wk AM)',
    morningOption5: '5 periods — 07:00–11:50 (Legacy M5, 29h/wk AM)',
    satPolicyHint: 'Sat: M1–M4 only · PM: 14:00–17:00 (A3 16–17h last resort).',
    computerLabsLabel: 'Computer Labs',
    labsOption: (n: number, total: number) => `${n} Labs (${total}h/wk)`,
    ictHighSchoolOnly: 'ICT High School Only',
    ictHighSchoolDesc: 'Restrict computer lab demand to Grades 10–12.',
    allowSplitTitle: 'Split 2h → 1h + 1h',
    allowSplitDesc: 'Split 2h subjects into single hours across days to fill afternoon slots and avoid A3.',
    auditReportTitle: 'Pre-Schedule Feasibility Report',
    auditAllPassed: 'All capacity, weekly target (23–34h), lab, and teacher checks passed.',
    suggestionLabel: 'Suggestion',
    severityError: 'ERROR',
    severityWarning: 'WARNING',
    severityInfo: 'INFO',
    categoryLabels: {
      SHIFT_CAPACITY: 'SHIFT CAPACITY',
      LAB_CAPACITY: 'LAB CAPACITY',
      TEACHER_DAYS: 'TEACHER DAYS',
      TEACHER_CAP: 'TEACHER OVERTIME',
      CURRICULUM: 'CURRICULUM',
    },
    currTitle: 'Base Weekly Hours by Grade & Stream (MoEYS Fidelity)',
    currDesc:
      'Edits base Grade + Track hours safely without overwriting CL1/CL2/CL3 overrides. Target: 23–34h/week.',
    saveProfilesToSheets: 'Save Profiles to Sheets',
    subjectCol: 'Subject',
    totalHoursRow: 'Total Hours / Week (Base)',
    profileLabels: {
      '7_general': 'G7 General',
      '8_general': 'G8 General',
      '9_general': 'G9 General',
      '10_general': 'G10 General',
      '11_science': 'G11 Science',
      '11_social': 'G11 Social',
      '12_science': 'G12 Science',
      '12_social': 'G12 Social',
    },
    confirmSaveTimetableTitle: (sem: number) =>
      `Save Semester ${sem} Timetable to Google Sheets?`,
    confirmSaveTimetableDesc:
      'Updates the Timetable tab in your connected Google Sheets database while keeping the other semester intact.',
    confirmSaveTimetableDetails: (sem: number, semBlocks: number, pinned: number, total: number) => [
      `Semester ${sem} blocks: ${semBlocks}`,
      `Pinned blocks preserved: ${pinned}`,
      `Total blocks across both semesters: ${total}`,
    ],
    confirmSaveRulesTitle: 'Save Scheduling Policy & Curriculum Profiles?',
    confirmSaveRulesDesc:
      'Updates both Config and CurriculumProfiles tabs in your Google Sheets database.',
    confirmSaveRulesDetails: (mp: number, labs: string, rows: number) => [
      `Weekday morning shift: ${mp} periods/day (Sat locked to M1–M4)`,
      `Computer Labs: ${labs}`,
      `Curriculum rows: ${rows}`,
    ],
    saveRulesConfirmBtn: 'Save Rules',
  },
  km: {
    eyebrow: '៨. កាលវិភាគស្វ័យប្រវត្តិ',
    title: 'កាលវិភាគស្វ័យប្រវត្តិឆ្លាតវៃ',
    subtitle:
      'ព្រឹក 07:00–11:00 (M1–M4) · រសៀល 14:00–17:00 (A1–A2, A3 ចុងក្រោយ) · សៅរ៍ M1–M4 (៣–៤ម៉) · ២ម៉ អាចបំបែក ១+១ · គ្រូលើសម៉ោងបាន។',
    semester1: 'ឆមាសទី ១',
    semester2: 'ឆមាសទី ២',
    runSolver: 'បង្កើតកាលវិភាគស្វ័យប្រវត្តិ',
    saveTimetable: 'រក្សាទុកកាលវិភាគ',
    print: 'បោះពុម្ព',
    tabGrid: (blocks: number) => `តារាងកាលវិភាគ (${blocks} មុខម៉ោង)`,
    tabAudit: (errs: number, warns: number) => `ត្រួតពិនិត្យលទ្ធភាព (${errs} កំហុស · ${warns} ព្រមាន)`,
    tabCurriculum: 'កម្មវិធីសិក្សា (ថ្នាក់ ៧–១២)',
    feasible: 'អាចរៀបចំបាន',
    capacityIssues: (n: number) => `មានបញ្ហាសមត្ថភាព ${n}`,
    labsLabel: (demand: number, supply: number) => `បន្ទប់កុំព្យូទ័រ៖ ${demand}ម៉ / ${supply}ម៉`,
    autoSyncedBadge: (pairs: number, teachers: number) =>
      `សមកាលកម្មស្វ័យប្រវត្តិ៖ ${pairs} ថ្នាក់-មុខវិជ្ជា (គ្រូសកម្ម ${teachers} នាក់)`,
    saveRulesToSheets: 'រក្សាទុកច្បាប់ទៅ Sheet',
    placedBlocks: 'ប្លុកបានដាក់',
    placedHours: 'ម៉ោងបានដាក់',
    lastResortA3: 'A3 (4–5 ល្ងាច)',
    lastResortTag: 'ជម្រើសចុងក្រោយ',
    hardConflicts: 'ការប៉ះទង្គិច',
    swapRecoveries: 'ការប្តូរជួសជុល',
    splitFallbacks: 'បំបែក 2ម៉ → 1+1',
    teacherIdleGaps: 'ម៉ោងទំនេរគ្រូ',
    solverTime: 'រយៈពេលគណនា',
    viewClass: 'តាមថ្នាក់',
    viewTeacher: 'តាមគ្រូ',
    viewRoom: 'តាមបន្ទប់',
    clearUnpinned: 'សម្អាតដែលមិនចាក់សោ',
    periodCol: 'ម៉ោងសិក្សា',
    satPmFree: 'រសៀលសៅរ៍ឈប់',
    satM5Closed: 'សៅរ៍ M5 បិទ',
    computerLab: (rm: string) => `បន្ទប់កុំព្យូទ័រ៖ ${rm}`,
    contSuffix: '(បន្ត)',
    pinSlot: 'ចាក់សោម៉ោង',
    unpinSlot: 'ដោះសោម៉ោង',
    removeSlot: 'លុបម៉ោង',
    dailyLoadTitle: 'តុល្យភាពម៉ោងសិក្សាប្រចាំថ្ងៃ (ទូទាំងសាលា)',
    scheduledHours: 'ម៉ោងបានរៀបចំ',
    dailyComplianceTitle: 'ត្រួតពិនិត្យម៉ោងប្រចាំថ្ងៃតាមថ្នាក់ (ច័ន្ទ–សុក្រ៖ ៤–៦ម៉ · សៅរ៍៖ ៣–៤ម៉)',
    dailyComplianceEmpty:
      'សូមចុច "បង្កើតកាលវិភាគស្វ័យប្រវត្តិ" ឬផ្ទុកកាលវិភាគដែលបានរក្សាទុក ដើម្បីពិនិត្យម៉ោងប្រចាំថ្ងៃ។',
    dailyAllOk: (n: number) => `ថ្នាក់សកម្មទាំង ${n} បំពេញតាមគោលដៅ (៤–៦ម៉ ច័ន្ទ–សុក្រ, ៣–៤ម៉ សៅរ៍)។`,
    dailyUnderLabel: 'ខ្វះម៉ោង',
    dailyOverLabel: 'លើសម៉ោង',
    dailyOkLabel: 'គ្រប់គោលដៅ',
    colClass: 'ថ្នាក់',
    colWeek: 'សប្តាហ៍',
    unplacedTitle: 'ប្លុកមិនទាន់បានដាក់',
    unplacedPrompt:
      'ចុច "បង្កើតកាលវិភាគស្វ័យប្រវត្តិ" ដើម្បីដំណើរការប្រព័ន្ធរៀបចំ និងពិនិត្យបញ្ហា។',
    unplacedZero: 'បានដាក់ម៉ោងបង្រៀនគ្រប់ ១០០% ដោយគ្មានការប៉ះទង្គិច។',
    policyTitle: 'ការកំណត់សមត្ថភាព (ច័ន្ទ–សុក្រ ៤–៦ម៉ · សៅរ៍ M1–M4៖ ៣–៤ម៉)',
    morningPeriodsLabel: 'ម៉ោងវេនព្រឹកថ្ងៃធម្មតា (ច័ន្ទ–សុក្រ)',
    morningOption4: '៤ ម៉ោង — 07:00–11:00 (ផ្លូវការ, ២៤ម៉/សប្តាហ៍)',
    morningOption5: '៥ ម៉ោង — 07:00–11:50 (M5 ចាស់, ២៩ម៉/សប្តាហ៍)',
    satPolicyHint: 'សៅរ៍៖ M1–M4 ប៉ុណ្ណោះ · រសៀល៖ 14:00–17:00 (A3 16–17h ចុងក្រោយ)។',
    computerLabsLabel: 'បន្ទប់កុំព្យូទ័រ',
    labsOption: (n: number, total: number) => `${n} បន្ទប់ (${total}ម៉/សប្តាហ៍)`,
    ictHighSchoolOnly: 'ព័ត៌មានវិទ្យាសម្រាប់វិទ្យាល័យប៉ុណ្ណោះ',
    ictHighSchoolDesc: 'កំណត់តម្រូវការបន្ទប់កុំព្យូទ័រត្រឹមតែថ្នាក់ទី ១០–១២។',
    allowSplitTitle: 'បំបែក 2ម៉ → 1ម៉ + 1ម៉',
    allowSplitDesc: 'អាចបំបែកមុខវិជ្ជា ២ម៉ោង ជា ១ម៉ោងៗនៅថ្ងៃផ្សេងគ្នា ដើម្បីរៀបចំរសៀល និងជៀសវាង A3។',
    auditReportTitle: 'របាយការណ៍ត្រួតពិនិត្យលទ្ធភាពមុនរៀបចំ',
    auditAllPassed: 'ការពិនិត្យសមត្ថភាព គោលដៅ ២៣–៣៤ម៉/សប្តាហ៍ បន្ទប់កុំព្យូទ័រ និងគ្រូ ឆ្លងកាត់ទាំងអស់។',
    suggestionLabel: 'សំណូមពរ',
    severityError: 'កំហុស',
    severityWarning: 'ព្រមាន',
    severityInfo: 'ព័ត៌មាន',
    categoryLabels: {
      SHIFT_CAPACITY: 'សមត្ថភាពវេន',
      LAB_CAPACITY: 'បន្ទប់ពិសោធន៍',
      TEACHER_DAYS: 'ថ្ងៃបង្រៀនគ្រូ',
      TEACHER_CAP: 'ម៉ោងលើសគ្រូ',
      CURRICULUM: 'កម្មវិធីសិក្សា',
    },
    currTitle: 'ម៉ោងសិក្សាមូលដ្ឋានប្រចាំសប្តាហ៍តាមកម្រិត និងផ្នែក (MoEYS)',
    currDesc:
      'កែប្រែម៉ោងមូលដ្ឋានដោយសុវត្ថិភាព មិនប៉ះពាល់ការកំណត់ពិសេស CL1/CL2/CL3 ទេ។ គោលដៅ៖ ២៣–៣៤ម៉/សប្តាហ៍។',
    saveProfilesToSheets: 'រក្សាទុកកម្មវិធីទៅ Sheet',
    subjectCol: 'មុខវិជ្ជា',
    totalHoursRow: 'ម៉ោងសរុប / សប្តាហ៍ (មូលដ្ឋាន)',
    profileLabels: {
      '7_general': 'ថ្នាក់ ៧ ទូទៅ',
      '8_general': 'ថ្នាក់ ៨ ទូទៅ',
      '9_general': 'ថ្នាក់ ៩ ទូទៅ',
      '10_general': 'ថ្នាក់ ១០ ទូទៅ',
      '11_science': 'ថ្នាក់ ១១ វិទ្យា',
      '11_social': 'ថ្នាក់ ១១ សង្គម',
      '12_science': 'ថ្នាក់ ១២ វិទ្យា',
      '12_social': 'ថ្នាក់ ១២ សង្គម',
    },
    confirmSaveTimetableTitle: (sem: number) =>
      `រក្សាទុកកាលវិភាគឆមាសទី ${sem} ទៅ Google Sheets?`,
    confirmSaveTimetableDesc:
      'ធ្វើបច្ចុប្បន្នភាពតារាង Timetable ក្នុង Google Sheets ដោយរក្សាឆមាសផ្សេងទៀតឱ្យនៅដដែល។',
    confirmSaveTimetableDetails: (sem: number, semBlocks: number, pinned: number, total: number) => [
      `ចំនួនប្លុកឆមាសទី ${sem}៖ ${semBlocks}`,
      `ប្លុកបានចាក់សោ៖ ${pinned}`,
      `សរុបឆមាសទាំងពីរ៖ ${total}`,
    ],
    confirmSaveRulesTitle: 'រក្សាទុកច្បាប់កាលវិភាគ និងកម្មវិធីសិក្សា?',
    confirmSaveRulesDesc:
      'ធ្វើបច្ចុប្បន្នភាពតារាង Config និង CurriculumProfiles ក្នុង Google Sheets។',
    confirmSaveRulesDetails: (mp: number, labs: string, rows: number) => [
      `វេនព្រឹកថ្ងៃធម្មតា៖ ${mp} ម៉ោង/ថ្ងៃ (ថ្ងៃសៅរ៍កំណត់ M1–M4)`,
      `បន្ទប់កុំព្យូទ័រ៖ ${labs}`,
      `ជួរកម្មវិធីសិក្សា៖ ${rows}`,
    ],
    saveRulesConfirmBtn: 'រក្សាទុកច្បាប់',
  },
  zh: {
    eyebrow: '8. 自动课表',
    title: '智能自动排课',
    subtitle: '上午 07:00–11:00 (M1–M4) · 下午 14:00–17:00（A1–A2，A3 备用）· 周六 M1–M4 (3–4h) · 2h 可拆 1+1 · 允许超课时。',
    semester1: '第一学期',
    semester2: '第二学期',
    runSolver: '运行智能排课',
    saveTimetable: '保存课表',
    print: '打印',
    tabGrid: (blocks: number) => `课表视图 (${blocks} 节块)`,
    tabAudit: (errs: number, warns: number) => `可行性审核 (${errs} 错误 · ${warns} 警告)`,
    tabCurriculum: '课程课时配置 (7–12年级)',
    feasible: '可行',
    capacityIssues: (n: number) => `${n} 项容量问题`,
    labsLabel: (demand: number, supply: number) => `机房：${demand}h / ${supply}h`,
    autoSyncedBadge: (pairs: number, teachers: number) =>
      `已自动同步：${pairs} 项班级-科目 (${teachers} 位在职教师)`,
    saveRulesToSheets: '保存规则到表格',
    placedBlocks: '已排节块',
    placedHours: '已排课时',
    lastResortA3: 'A3 (16–17点)',
    lastResortTag: '备用时段',
    hardConflicts: '硬性冲突',
    swapRecoveries: '交换修复',
    splitFallbacks: '2h → 1+1 拆分',
    teacherIdleGaps: '教师空堂',
    solverTime: '计算耗时',
    viewClass: '按班级',
    viewTeacher: '按教师',
    viewRoom: '按教室',
    clearUnpinned: '清空未锁定',
    periodCol: '节次',
    satPmFree: '周六下午停课',
    satM5Closed: '周六 M5 关闭',
    computerLab: (rm: string) => `计算机房：${rm}`,
    contSuffix: '（连）',
    pinSlot: '锁定节次',
    unpinSlot: '取消锁定',
    removeSlot: '移除节次',
    dailyLoadTitle: '每日课时均衡（全校总课时）',
    scheduledHours: '已排课时',
    dailyComplianceTitle: '班级每日课时检查（周一至周五：4–6h · 周六：3–4h）',
    dailyComplianceEmpty: '运行排课或加载已保存课表后，可查看各班每日课时达标情况。',
    dailyAllOk: (n: number) => `全部 ${n} 个启用班级均达标（周一至周五 4–6h，周六 3–4h）。`,
    dailyUnderLabel: '不足',
    dailyOverLabel: '超限',
    dailyOkLabel: '达标',
    colClass: '班级',
    colWeek: '周总计',
    unplacedTitle: '未排节块',
    unplacedPrompt: '点击“运行智能排课”执行动态 MRV 排课并查看诊断信息。',
    unplacedZero: '已分配教师的全部节块均已 100% 排入，0 项硬冲突。',
    policyTitle: '容量策略控制（周一至周五 4–6h · 周六 M1–M4：3–4h）',
    morningPeriodsLabel: '工作日早班节数（周一至周五）',
    morningOption4: '4 节 — 07:00–11:00（官方，早班 24h/周）',
    morningOption5: '5 节 — 07:00–11:50（旧版 M5，早班 29h/周）',
    satPolicyHint: '周六仅限 M1–M4 · 下午 14:00–17:00（A3 16–17点仅在无其他选择时使用）。',
    computerLabsLabel: '计算机房数量',
    labsOption: (n: number, total: number) => `${n} 间机房 (${total}h/周)`,
    ictHighSchoolOnly: '仅限高中部使用机房',
    ictHighSchoolDesc: '仅 10–12 年级计入计算机房需求。',
    allowSplitTitle: '拆分 2h → 1h + 1h',
    allowSplitDesc: '可将 2 小时连堂拆为跨天单节课时，以便排入下午时段并避免 A3。',
    auditReportTitle: '排课前可行性报告',
    auditAllPassed: '容量、周课时目标（23–34h）、机房及教师检查全部通过。',
    suggestionLabel: '建议',
    severityError: '错误',
    severityWarning: '警告',
    severityInfo: '提示',
    categoryLabels: {
      SHIFT_CAPACITY: '班次容量',
      LAB_CAPACITY: '机房容量',
      TEACHER_DAYS: '教师工作日',
      TEACHER_CAP: '教师超课时',
      CURRICULUM: '课程设置',
    },
    currTitle: '各年级与分科基础周课时 (MoEYS)',
    currDesc: '仅编辑基础配置，不会覆盖 CL1/CL2/CL3 特殊班设置。目标：23–34 小时/周。',
    saveProfilesToSheets: '保存课程配置',
    subjectCol: '科目',
    totalHoursRow: '每周总课时（基础）',
    profileLabels: {
      '7_general': '7年级 普通',
      '8_general': '8年级 普通',
      '9_general': '9年级 普通',
      '10_general': '10年级 普通',
      '11_science': '11年级 理科',
      '11_social': '11年级 文科',
      '12_science': '12年级 理科',
      '12_social': '12年级 文科',
    },
    confirmSaveTimetableTitle: (sem: number) => `将第 ${sem} 学期课表保存到 Google Sheets？`,
    confirmSaveTimetableDesc: '更新 Google Sheets 中的 Timetable 工作表，同时保留另一学期数据。',
    confirmSaveTimetableDetails: (sem: number, semBlocks: number, pinned: number, total: number) => [
      `第 ${sem} 学期节块：${semBlocks}`,
      `已保留锁定节块：${pinned}`,
      `两学期总节块：${total}`,
    ],
    confirmSaveRulesTitle: '保存排课规则与课程配置？',
    confirmSaveRulesDesc: '更新 Google Sheets 中的 Config 与 CurriculumProfiles 工作表。',
    confirmSaveRulesDetails: (mp: number, labs: string, rows: number) => [
      `工作日早班：${mp} 节/天（周六仅限 M1–M4）`,
      `计算机房：${labs}`,
      `课程配置行数：${rows}`,
    ],
    saveRulesConfirmBtn: '保存规则',
  },
} as const;

export function formatIssueText(
  issue: FeasibilityIssue,
  lang: AppLang
): { title: string; detail: string; suggestion: string } {
  const p = issue.params ?? {};
  switch (issue.code) {
    case 'SHIFT_CAPACITY':
      if (lang === 'km') {
        return {
          title: `ថ្នាក់ ${p.classCode} ខ្វះម៉ោងវេន (${p.demand}ម៉ > ${p.supply}ម៉)`,
          detail: `វេន ${p.shift} (${p.morningPeriods} ម៉ោងព្រឹក/ថ្ងៃ, សៅរ៍ M1–M4) អាចទទួលបានត្រឹមតែ ${p.supply} ម៉ោង/សប្តាហ៍។`,
          suggestion: 'ប្តូរវេនព្រឹកទៅ ៥ ម៉ោង/ថ្ងៃ ប្តូរថ្នាក់ទៅ BOTH ឬកាត់បន្ថយម៉ោងមុខវិជ្ជា។',
        };
      }
      if (lang === 'zh') {
        return {
          title: `${p.classCode} 班次容量不足 (${p.demand}h > ${p.supply}h)`,
          detail: `${p.shift} 班次（工作日早班 ${p.morningPeriods} 节，周六仅 M1–M4）每周仅提供 ${p.supply} 小时。`,
          suggestion: '将早班调至 5 节/天、将班级改为 BOTH 全天班，或适当减少科目周课时。',
        };
      }
      break;

    case 'WEEKLY_DEFICIT':
      if (lang === 'km') {
        return {
          title: `ថ្នាក់ ${p.classCode} ម៉ោងសប្តាហ៍តិចជាងគោលដៅ (${p.demand}ម៉ < 23ម៉ · ខ្វះ ${p.diff}ម៉)`,
          detail: `ដើម្បីបំពេញ ៤–៦ម៉ (ច័ន្ទ–សុក្រ) និង ៣–៤ម៉ (សៅរ៍) ថ្នាក់ត្រូវការយ៉ាងតិច ២៣ម៉/សប្តាហ៍។`,
          suggestion: `បន្ថែម ${p.diff} ម៉ោង/សប្តាហ៍ នៅក្នុងផ្ទាំងកម្មវិធីសិក្សា។`,
        };
      }
      if (lang === 'zh') {
        return {
          title: `${p.classCode} 周课时低于目标 (${p.demand}h < 23h · 缺 ${p.diff}h)`,
          detail: '要满足周一至周五 4–6h 且周六 3–4h，每周至少需要 23 小时。',
          suggestion: `在“课程课时配置”中为该年级/分科增加 ${p.diff} 小时。`,
        };
      }
      break;

    case 'WEEKLY_SURPLUS':
      if (lang === 'km') {
        return {
          title: `ថ្នាក់ ${p.classCode} ម៉ោងសប្តាហ៍លើសគោលដៅ (${p.demand}ម៉ > 34ម៉ · លើស ${p.diff}ម៉)`,
          detail: `ច្បាប់អតិបរមា ៦ម៉/ថ្ងៃ (ច័ន្ទ–សុក្រ) និង ៤ម៉ (សៅរ៍) អនុញ្ញាតត្រឹមតែ ៣៤ម៉/សប្តាហ៍។`,
          suggestion: `កាត់បន្ថយ ${p.diff} ម៉ោង/សប្តាហ៍ នៅក្នុងផ្ទាំងកម្មវិធីសិក្សា។`,
        };
      }
      if (lang === 'zh') {
        return {
          title: `${p.classCode} 周课时超出上限 (${p.demand}h > 34h · 超 ${p.diff}h)`,
          detail: '按周一至周五最多 6h、周六最多 4h 计算，每周上限为 34 小时。',
          suggestion: `在“课程课时配置”中减少 ${p.diff} 小时。`,
        };
      }
      break;

    case 'LAB_CAPACITY':
      if (lang === 'km') {
        return {
          title: `បន្ទប់កុំព្យូទ័រមិនគ្រប់គ្រាន់ (${p.demand}ម៉ ត្រូវការ > ${p.supply}ម៉ ទំនេរ)`,
          detail: `${p.labs} បន្ទប់ × ${p.perRoom} ម៉ោង/សប្តាហ៍ (សៅរ៍ M1–M4) = ${p.supply} ម៉ោងអតិបរមា។`,
          suggestion: 'បើក "ព័ត៌មានវិទ្យាសម្រាប់វិទ្យាល័យប៉ុណ្ណោះ" ឬបន្ថែមបន្ទប់កុំព្យូទ័រទី ៣។',
        };
      }
      if (lang === 'zh') {
        return {
          title: `计算机房容量瓶颈 (${p.demand}h 需求 > ${p.supply}h 可用)`,
          detail: `${p.labs} 间机房 × ${p.perRoom}h/周（周六 M1–M4）= 最多 ${p.supply}h。`,
          suggestion: '启用“仅限高中部使用机房”或增加第 3 间机房。',
        };
      }
      break;

    case 'TEACHER_DAYS':
      if (lang === 'km') {
        return {
          title: `${p.name} (${p.teacherId}) ថ្ងៃបង្រៀនមិនគ្រប់គ្រាន់`,
          detail: `ធ្វើការ ${p.days} ថ្ងៃ/សប្តាហ៍ (${p.availHours}ម៉ ទំនេរ) ប៉ុន្តែត្រូវការ ${p.blocks} ប្លុកផ្សេងថ្ងៃ ឬ ${p.assignedHours}ម៉/សប្តាហ៍។`,
          suggestion: 'បន្ថែមថ្ងៃបង្រៀន ឬចែកថ្នាក់ឡើងវិញនៅម៉ឺនុយគ្រូបង្រៀន។',
        };
      }
      if (lang === 'zh') {
        return {
          title: `${p.name} (${p.teacherId}) 工作日冲突`,
          detail: `每周出勤 ${p.days} 天（可用 ${p.availHours}h），但需安排 ${p.blocks} 个跨天节块或共 ${p.assignedHours}h。`,
          suggestion: '请在教师管理中增加工作日或重新分配部分班级。',
        };
      }
      break;

    case 'TEACHER_CAP':
      if (lang === 'km') {
        return {
          title: `${p.name} បង្រៀនលើសម៉ោងគោល (${p.assignedHours}ម៉ / ${p.cap}ម៉)`,
          detail: `ថ្នាក់ដែលបានចាត់តាំងសរុប ${p.assignedHours} ម៉ោង/សប្តាហ៍ (លើសម៉ោងត្រូវបានអនុញ្ញាត)។`,
          suggestion: 'មិនចាំបាច់កែប្រែទេ ប្រសិនបើសាលាអនុញ្ញាតឱ្យលើសម៉ោង។',
        };
      }
      if (lang === 'zh') {
        return {
          title: `${p.name} 超过基础周课时 (${p.assignedHours}h / ${p.cap}h)`,
          detail: `所任教班级合计 ${p.assignedHours} 小时/周（允许超课时）。`,
          suggestion: '如学校允许教师超课时，则无需调整。',
        };
      }
      break;

    case 'TEACHER_OVERTIME_INFO':
      if (lang === 'km') {
        return {
          title: `អនុញ្ញាតឱ្យគ្រូលើសម៉ោង (គ្រូ ${p.count} នាក់លើសម៉ោងគោលប្រចាំសប្តាហ៍)`,
          detail:
            'គ្រូបង្រៀនលើសកម្រិតម៉ោងគោល (ឧ. ១៨ម៉/សប្តាហ៍) មិនមែនជាបញ្ហាទេ ហើយមិនរារាំងការរៀបចំកាលវិភាគឡើយ។',
          suggestion:
            'មិនចាំបាច់កែប្រែទេ — ប្រព័ន្ធនឹងរៀបចំគ្រប់ម៉ោងដែលបានចាត់តាំងតាមវេនទំនេររបស់គ្រូ។',
        };
      }
      if (lang === 'zh') {
        return {
          title: `允许教师超课时（${p.count} 位教师超过基础周课时）`,
          detail: '按学校政策，教师超过基础周课时（如 18h/周）不属于问题，也不会阻止排课。',
          suggestion: '无需调整 — 系统会在教师可用班次内安排全部已分配课时。',
        };
      }
      break;

    case 'UNASSIGNED_SINGLE':
      if (lang === 'km') {
        return {
          title: `មិនទាន់មានគ្រូសម្រាប់ ${p.classCode} — ${p.subject}`,
          detail: `ត្រូវការ ${p.hours}ម៉/សប្តាហ៍ តាមកម្មវិធីថ្នាក់ទី ${p.grade} ប៉ុន្តែគ្មានគ្រូទទួលបន្ទុកទេ។`,
          suggestion: 'សូមចាត់តាំងគ្រូនៅម៉ឺនុយគ្រូបង្រៀន និងគណនី។',
        };
      }
      if (lang === 'zh') {
        return {
          title: `${p.classCode} — ${p.subject} 尚未分配教师`,
          detail: `${p.grade} 年级课程需要 ${p.hours}h/周，但无对应教师或账号分配。`,
          suggestion: '请在教师与账号管理中分配任课教师。',
        };
      }
      break;

    case 'UNASSIGNED_SUMMARY':
      if (lang === 'km') {
        return {
          title: `មាន ${p.count} ថ្នាក់-មុខវិជ្ជា មិនទាន់មានគ្រូចាត់តាំង`,
          detail: 'ប្រព័ន្ធនឹងរៀបចំគ្រប់ម៉ោងដែលមានគ្រូចាត់តាំង និងទុកមុខវិជ្ជាគ្មានគ្រូនៅទំនេរ។',
          suggestion: 'បំពេញការចាត់តាំងគ្រូនៅម៉ឺនុយគ្រូបង្រៀន ដើម្បីគ្របដណ្តប់គ្រប់ថ្នាក់។',
        };
      }
      if (lang === 'zh') {
        return {
          title: `共有 ${p.count} 项班级-科目尚未分配教师`,
          detail: '系统会先排入所有已分配教师的课时，未分配项留空。',
          suggestion: '请在教师管理中补全任课分配以覆盖全部班级。',
        };
      }
      break;

    case 'DAILY_PINNED_VIOLATION':
      if (lang === 'km') {
        return {
          title: `ម៉ោងចាក់សោថ្នាក់ ${p.classCode} (${getDayLabel(String(p.day) as DayOfWeek, 'km')}) លើសកម្រិត (${p.hours}ម៉ > ${p.max}ម៉)`,
          detail: `ម៉ោងដែលបានចាក់សោបច្ចុប្បន្នលើសកម្រិតប្រចាំថ្ងៃ (${p.max}ម៉)។`,
          suggestion: 'ដោះសោ ឬផ្លាស់ទីម៉ោងខ្លះទៅថ្ងៃផ្សេង។',
        };
      }
      if (lang === 'zh') {
        return {
          title: `${p.classCode} 在${getDayLabel(String(p.day) as DayOfWeek, 'zh')}的锁定课时超限 (${p.hours}h > ${p.max}h)`,
          detail: `当前已锁定节次超过了每日上限（${p.max}h）。`,
          suggestion: '请取消锁定或将部分节次移至其他日期。',
        };
      }
      break;

    case 'SAT_CLOSED_VIOLATION':
      if (lang === 'km') {
        return {
          title: `មានម៉ោងចាក់សោខុសច្បាប់ថ្ងៃសៅរ៍ (${p.classCode} · ${p.period})`,
          detail: 'ថ្ងៃសៅរ៍អនុញ្ញាតត្រឹមតែ M1–M4 ប៉ុណ្ណោះ (M5 និងពេលរសៀលត្រូវបិទ)។',
          suggestion: 'ដោះសោ ឬលុបម៉ោងថ្ងៃសៅរ៍ M5/រសៀល។',
        };
      }
      if (lang === 'zh') {
        return {
          title: `周六存在违规锁定节次 (${p.classCode} · ${p.period})`,
          detail: '周六仅允许 M1–M4（M5 与下午时段已关闭）。',
          suggestion: '请取消锁定或删除周六 M5/下午节次。',
        };
      }
      break;

    case 'SUBJECT_DAILY_MAX_VIOLATION':
      if (lang === 'km') {
        return {
          title: `មុខវិជ្ជា ${p.subject} ថ្នាក់ ${p.classCode} (${getDayLabel(String(p.day) as DayOfWeek, 'km')}) លើស ២ម៉/ថ្ងៃ (${p.hours}ម៉)`,
          detail: 'មុខវិជ្ជានីមួយៗត្រូវរៀនត្រឹមតែ ១ម៉ ឬ ២ម៉ ប៉ុណ្ណោះក្នុងមួយថ្ងៃ។',
          suggestion: 'ដោះសោ ឬផ្លាស់ទីម៉ោងមុខវិជ្ជានេះទៅថ្ងៃផ្សេង។',
        };
      }
      if (lang === 'zh') {
        return {
          title: `${p.classCode} · ${p.subject} 在${getDayLabel(String(p.day) as DayOfWeek, 'zh')}超过 2 小时 (${p.hours}h)`,
          detail: '每门科目每天只能安排 1 小时或 2 小时。',
          suggestion: '请取消锁定或将该科部分节次移至其他日期。',
        };
      }
      break;

    default:
      break;
  }

  return {
    title: issue.title,
    detail: issue.detail,
    suggestion: issue.suggestion,
  };
}

export function formatUnplacedReason(
  u: TimetableRunResult['unplaced'][number],
  lang: AppLang
): string {
  const tLabel = u.teacherName ? `${u.teacherName} (${u.teacherId})` : u.teacherId;
  const shiftStr = u.teacherShift ?? '—';
  const daysStr = u.teacherDaysCount ?? 0;
  const assignedH = u.teacherAssignedHours ?? 0;
  const openH = u.teacherOpenHours ?? 0;
  const diag = u.diagDetail ? ` [${u.diagDetail}]` : '';

  if (u.reasonCode === 'NO_LAB_SLOT') {
    if (lang === 'km') return `គ្មានបន្ទប់កុំព្យូទ័រ គ្រូ (${tLabel}) និងថ្នាក់ទំនេរព្រមគ្នា${diag}`;
    if (lang === 'zh') return `没有同时空闲的机房、教师 (${tLabel}) 与班级时段${diag}`;
    return `No free Computer Lab + teacher (${tLabel}) + class slot available${diag}`;
  }
  if (u.reasonCode === 'TEACHER_OVER_OPEN_HOURS') {
    if (lang === 'km') {
      return `គ្រូ ${tLabel} មាន ${assignedH}ម៉/សប្តាហ៍ លើសម៉ោងទំនេរ ${openH}ម៉ (វេន ${shiftStr}, ${daysStr}ថ្ងៃ) — សូមប្តូរវេនទៅ BOTH បន្ថែមថ្ងៃសៅរ៍ ឬចែកថ្នាក់ឱ្យគ្រូផ្សេង${diag}`;
    }
    if (lang === 'zh') {
      return `教师 ${tLabel} 已分配 ${assignedH}h/周，超过可用时段 ${openH}h（${shiftStr} 班次，${daysStr} 天）— 请改为 BOTH、增加周六或分担部分班级${diag}`;
    }
    return `${tLabel} has ${assignedH}h/wk assigned but only ${openH}h open (${shiftStr}, ${daysStr}d) — switch shift to BOTH, add Sat, or reassign a class${diag}`;
  }
  if (u.reasonCode === 'TEACHER_SHIFT_LIMITED') {
    if (lang === 'km') {
      return `គ្រូ ${tLabel} ជាប់វេន ${shiftStr} (${daysStr}ថ្ងៃ · ${assignedH}/${openH}ម៉) — សូមប្តូរវេនគ្រូទៅ BOTH${diag}`;
    }
    if (lang === 'zh') {
      return `教师 ${tLabel} 仅限 ${shiftStr} 班次（${daysStr} 天 · ${assignedH}/${openH}h）— 请将教师班次改为 BOTH${diag}`;
    }
    return `${tLabel} is limited to ${shiftStr} shift (${daysStr}d · ${assignedH}/${openH}h) — switch teacher shift to BOTH${diag}`;
  }
  if (u.reasonCode === 'DAILY_MAX') {
    if (lang === 'km') return `គ្រប់ថ្ងៃឈានដល់កម្រិតអតិបរមា (៦ម៉ ច័ន្ទ–សុក្រ · ៤ម៉ សៅរ៍)${diag}`;
    if (lang === 'zh') return `各天均已达到每日上限（周一至周五 6h · 周六 4h）${diag}`;
    return `All allowed days reached daily cap (6h Mon–Fri, 4h Sat)${diag}`;
  }
  if (lang === 'km') {
    return `កាលវិភាគគ្រូ ${tLabel} (${shiftStr}, ${daysStr}ថ្ងៃ, ${assignedH}/${openH}ម៉) ឬថ្នាក់ពេញ — សូមពិនិត្យថ្ងៃធ្វើការ និងវេន${diag}`;
  }
  if (lang === 'zh') {
    return `教师 ${tLabel}（${shiftStr}，${daysStr} 天，${assignedH}/${openH}h）或班级时段已满 — 请检查工作日与班次${diag}`;
  }
  return (
    (u.reason ||
      `${tLabel} (${shiftStr}, ${daysStr}d, ${assignedH}/${openH}h) or class schedule saturated`) +
    diag
  );
}
