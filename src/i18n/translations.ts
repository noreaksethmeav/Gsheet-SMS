export type AppLang = 'en' | 'km' | 'zh';

export const LANG_META: Record<
  AppLang,
  { code: string; nativeLabel: string; htmlLang: string }
> = {
  en: { code: 'EN', nativeLabel: 'English', htmlLang: 'en' },
  km: { code: 'KH', nativeLabel: 'ខ្មែរ', htmlLang: 'km' },
  zh: { code: 'CH', nativeLabel: '中文', htmlLang: 'zh-CN' },
};

export interface MenuTranslations {
  home: string;
  teachers_staff: string;
  students_roster: string;
  student_stats: string;
  student_cards: string;
  school_committees: string;
  score_input: string;
  checking_scores: string;
  score_audit: string;
  ranking_report: string;
  summary_af: string;
  score_transcript: string;
  exam_attendance: string;
  tracking_book: string;
  honor_certificates: string;
  evaluation_decisions: string;
  classes_curriculum_accounts: string;
  attendance: string;
  auto_timetable: string;
  ai_assistant: string;
  change_password: string;
  import_export: string;
  settings_locks: string;
  settings_curriculum: string;
  settings_years: string;
  settings_promotion: string;
  database_manager: string;
}

export interface TranslationDict {
  appSubtitle: string;
  schoolName: string;
  groups: {
    students: string;
    exams: string;
    settings: string;
  };
  menu: MenuTranslations;
  actions: {
    installMobile: string;
    syncSheet: string;
    syncing: string;
    reloadSheets: string;
    signOut: string;
    roleView: string;
    aiAssistant: string;
    gotIt: string;
    close: string;
    cancel: string;
    confirm: string;
    save: string;
    print: string;
    exportCsv: string;
    exportExcel: string;
    exportSheets: string;
    resetFilters: string;
    search: string;
    changePassword: string;
    viewAll: string;
    details: string;
    openNav: string;
    closeNav: string;
  };
  status: {
    checkingSession: string;
    loadingSheets: string;
    sessionExpired: string;
    pass: string;
    fail: string;
    noScore: string;
    maleShort: string;
    femaleShort: string;
    male: string;
    female: string;
    active: string;
    inactive: string;
    locked: string;
    present: string;
    late: string;
    excused: string;
    absent: string;
    notRecorded: string;
  };
  installModal: {
    title: string;
    iosTitle: string;
    iosSteps: [string, string, string];
    androidTitle: string;
    androidSteps: [string, string, string];
  };
  qrModal: {
    title: string;
    notFoundPrefix: string;
    notFoundSuffix: string;
    attendanceToday: string;
  };
  reconcileModal: {
    title: string;
    description: string;
    confirm: string;
    primary: string;
    targetClasses: string;
    none: string;
  };
  teacherBanner: {
    title: string;
    defaultPwdNote: string;
    liveActive: string;
    noUrl: string;
    cachedSnapshot: string;
  };
}

export const TRANSLATIONS: Record<AppLang, TranslationDict> = {
  en: {
    appSubtitle: 'School Management System',
    schoolName: 'Sok An Tram Knar High School',
    groups: {
      students: 'Student Management',
      exams: 'Exams & Scores',
      settings: 'Settings',
    },
    menu: {
      home: 'Home',
      teachers_staff: 'Staff & Teachers',
      students_roster: 'Student Roster',
      student_stats: 'Class Statistics',
      student_cards: 'Student ID Cards',
      school_committees: 'School & Class Committees',
      score_input: '1. Score Input',
      checking_scores: '2. Checking Scores',
      score_audit: '3. Score Audit',
      ranking_report: '4. Ranking Report',
      summary_af: '5. Summary A–F',
      score_transcript: '6. Score Transcript',
      exam_attendance: '7. Exam Attendance',
      tracking_book: '8. Tracking Book',
      honor_certificates: '9. Honor Certificates (Top 1–5)',
      evaluation_decisions: '10. Evaluation & Decisions',
      classes_curriculum_accounts: 'Classes, Curriculum & Accounts',
      attendance: 'Daily Attendance',
      auto_timetable: 'Academic Timetable',
      ai_assistant: 'AI Assistant',
      change_password: 'Change Password',
      import_export: 'Import / Export CSV',
      settings_locks: 'Lock / Unlock Terms',
      settings_curriculum: 'Curriculum',
      settings_years: 'Academic Years',
      settings_promotion: 'Annual Promotion',
      database_manager: 'Google Sheet Database',
    },
    actions: {
      installMobile: 'Install App on Phone',
      syncSheet: 'Sync Sheet',
      syncing: 'Syncing...',
      reloadSheets: 'Reload Sheets',
      signOut: 'Sign Out',
      roleView: 'Role View:',
      aiAssistant: 'AI Assistant',
      gotIt: 'Got it',
      close: 'Close',
      cancel: 'Cancel',
      confirm: 'Confirm',
      save: 'Save',
      print: 'Print',
      exportCsv: 'Export CSV',
      exportExcel: 'Export Excel',
      exportSheets: 'Google Sheets',
      resetFilters: 'Reset Filters',
      search: 'Search',
      changePassword: 'Change Password',
      viewAll: 'View All',
      details: 'Details',
      openNav: 'Open navigation',
      closeNav: 'Close navigation',
    },
    status: {
      checkingSession: 'Checking Google session...',
      loadingSheets: 'Loading school tables from Google Sheets...',
      sessionExpired: 'Your Google session expired. Please sign in again to continue syncing with Google Sheets.',
      pass: 'Pass',
      fail: 'Fail',
      noScore: 'No Score',
      maleShort: 'M',
      femaleShort: 'F',
      male: 'Male',
      female: 'Female',
      active: 'Active',
      inactive: 'Inactive',
      locked: 'Locked',
      present: 'Present',
      late: 'Late',
      excused: 'Excused',
      absent: 'Absent',
      notRecorded: 'NOT RECORDED',
    },
    installModal: {
      title: 'Install App on Home Screen',
      iosTitle: 'iOS (iPhone / iPad - Safari)',
      iosSteps: [
        'Open this website in Safari.',
        'Tap the Share button (arrow pointing up).',
        'Choose "Add to Home Screen", then tap "Add".',
      ],
      androidTitle: 'Android (Chrome)',
      androidSteps: [
        'Open this website in Google Chrome.',
        'Tap the menu button (⋮) in the top-right corner.',
        'Choose "Install app" or "Add to Home screen".',
      ],
    },
    qrModal: {
      title: 'QR Student Verification',
      notFoundPrefix: 'No student with ID',
      notFoundSuffix: 'was found in the synced Google Sheet Students tab.',
      attendanceToday: 'Attendance Today',
    },
    reconcileModal: {
      title: 'Sync {count} Teacher Account(s)?',
      description: 'Reconciles all mismatched Teacher Profiles and User Accounts in Google Sheets. Teacher Profile classes/subjects serve as primary source whenever explicitly listed.',
      confirm: 'Sync All ({count})',
      primary: 'primary',
      targetClasses: 'Target classes',
      none: 'none',
    },
    teacherBanner: {
      title: 'Teacher Portal — Signed in with phone',
      defaultPwdNote: '(still using default password 123)',
      liveActive: 'Live Google Sheet sync active ({students} students, {scores} scores). Every edit saves directly to Google Sheets.',
      noUrl: 'No Google Sheet Web App URL configured on this device yet. Ask your school admin to share the Web App URL or sign in with Google.',
      cachedSnapshot: 'Viewing cached Google Sheet snapshot ({students} students, {scores} scores). Connect Google Sheets or Apps Script URL to save live edits.',
    },
  },
  km: {
    appSubtitle: 'ប្រព័ន្ធគ្រប់គ្រងសាលារៀន',
    schoolName: 'វិទ្យាល័យ សុខអាន ត្រាំខ្នារ',
    groups: {
      students: 'គ្រប់គ្រងសិស្ស',
      exams: 'ការប្រឡង និងពិន្ទុ',
      settings: 'ការកំណត់ (Settings)',
    },
    menu: {
      home: 'ទំព័រដើម',
      teachers_staff: 'បុគ្គលិក និងគ្រូបង្រៀន',
      students_roster: 'បញ្ជីឈ្មោះសិស្ស',
      student_stats: 'ស្ថិតិសិស្សតាមថ្នាក់',
      student_cards: 'បណ្ណសម្គាល់ខ្លួនសិស្ស',
      school_committees: 'គ.គ.ស និង គ.គ.ថ',
      score_input: '១. បញ្ចូលពិន្ទុ',
      checking_scores: '២. ផ្ទៀងផ្ទាត់ពិន្ទុ',
      score_audit: '៣. សវនកម្មពិន្ទុ',
      ranking_report: '៤. របាយការណ៍ចំណាត់ថ្នាក់',
      summary_af: '៥. បូកសរុបនិទ្ទេស',
      score_transcript: '៦. បញ្ជីសម្រង់ពិន្ទុ',
      exam_attendance: '៧. បញ្ជីវត្តមានប្រឡង',
      tracking_book: '៨. សៀវភៅតាមដាន',
      honor_certificates: '៩. ប័ណ្ណសរសើរ (Top 1–5)',
      evaluation_decisions: '១០. វាយតម្លៃ និងសម្រេចចិត្ត',
      classes_curriculum_accounts: 'ថ្នាក់ កម្មវិធីសិក្សា និងគណនី',
      attendance: 'វត្តមានប្រចាំថ្ងៃ',
      auto_timetable: 'កាលវិភាគសិក្សា',
      ai_assistant: 'ជំនួយការ AI',
      change_password: 'ផ្លាស់ប្តូរពាក្យសម្ងាត់',
      import_export: 'នាំចូល និងនាំចេញ CSV',
      settings_locks: 'ចាក់សោ / បើកខែ និងឆមាស',
      settings_curriculum: 'កម្មវិធីសិក្សា',
      settings_years: 'គ្រប់គ្រងឆ្នាំសិក្សា',
      settings_promotion: 'ឡើងថ្នាក់ប្រចាំឆ្នាំ',
      database_manager: 'មូលដ្ឋានទិន្នន័យ Sheet',
    },
    actions: {
      installMobile: 'ដំឡើងកម្មវិធីលើទូរស័ព្ទ',
      syncSheet: 'ទាញទិន្នន័យ',
      syncing: 'កំពុងទាញ...',
      reloadSheets: 'ផ្ទុកឡើងវិញ',
      signOut: 'ចាកចេញ',
      roleView: 'មើលក្នុងតួនាទី៖',
      aiAssistant: 'ជំនួយការ AI',
      gotIt: 'យល់ព្រម',
      close: 'បិទ',
      cancel: 'បោះបង់',
      confirm: 'បញ្ជាក់',
      save: 'រក្សាទុក',
      print: 'បោះពុម្ព',
      exportCsv: 'នាំចេញ CSV',
      exportExcel: 'នាំចេញ Excel',
      exportSheets: 'Google Sheets',
      resetFilters: 'កំណត់ឡើងវិញ',
      search: 'ស្វែងរក',
      changePassword: 'ប្តូរពាក្យសម្ងាត់',
      viewAll: 'មើលទាំងអស់',
      details: 'ព័ត៌មានលម្អិត',
      openNav: 'បើកម៉ឺនុយ',
      closeNav: 'បិទម៉ឺនុយ',
    },
    status: {
      checkingSession: 'កំពុងពិនិត្យគណនី Google...',
      loadingSheets: 'កំពុងទាញទិន្នន័យពី Google Sheets...',
      sessionExpired: 'គណនី Google របស់អ្នកបានផុតកំណត់។ សូមចូលម្តងទៀតដើម្បីបន្តភ្ជាប់ជាមួយ Google Sheets។',
      pass: 'ជាប់',
      fail: 'ធ្លាក់',
      noScore: 'គ្មានពិន្ទុ',
      maleShort: 'ប',
      femaleShort: 'ស',
      male: 'ប្រុស',
      female: 'ស្រី',
      active: 'សកម្ម',
      inactive: 'អសកម្ម',
      locked: 'ចាក់សោ',
      present: 'មានវត្តមាន',
      late: 'យឺត',
      excused: 'ច្បាប់',
      absent: 'អវត្តមាន',
      notRecorded: 'មិនទាន់កត់ត្រា',
    },
    installModal: {
      title: 'ដំឡើងកម្មវិធីលើអេក្រង់ទូរស័ព្ទ',
      iosTitle: 'iOS (iPhone / iPad - Safari)',
      iosSteps: [
        'បើកគេហទំព័រនេះតាមកម្មវិធី Safari',
        'ចុចប៊ូតុង Share (រូបសញ្ញាព្រួញឡើងលើ)',
        'ជ្រើសរើស «Add to Home Screen» រួចចុច «Add»',
      ],
      androidTitle: 'Android (Chrome)',
      androidSteps: [
        'បើកគេហទំព័រនេះតាមកម្មវិធី Chrome',
        'ចុចម៉ឺនុយ (⋮) នៅជ្រុងខាងស្តាំលើ',
        'ជ្រើសរើស «Install app» ឬ «Add to Home screen»',
      ],
    },
    qrModal: {
      title: 'ផ្ទៀងផ្ទាត់សិស្សតាម QR',
      notFoundPrefix: 'រកមិនឃើញសិស្សដែលមានអត្តលេខ',
      notFoundSuffix: 'នៅក្នុងបញ្ជី Students នៃ Google Sheet ទេ។',
      attendanceToday: 'វត្តមានថ្ងៃនេះ',
    },
    reconcileModal: {
      title: 'ធ្វើសមកាលកម្មគណនីគ្រូ {count}?',
      description: 'ផ្គូផ្គងទិន្នន័យគ្រូ និងគណនីដែលមិនត្រូវគ្នានៅក្នុង Google Sheets ឡើងវិញ។ ថ្នាក់ និងមុខវិជ្ជាក្នុងប្រវត្តិគ្រូត្រូវបានចាត់ទុកជាប្រភពដើម។',
      confirm: 'ធ្វើសមកាលកម្ម ({count})',
      primary: 'ប្រភពដើម',
      targetClasses: 'ថ្នាក់គោលដៅ',
      none: 'គ្មាន',
    },
    teacherBanner: {
      title: 'ទំព័រគ្រូបង្រៀន — បានចូលដោយលេខទូរស័ព្ទ',
      defaultPwdNote: '(នៅប្រើពាក្យសម្ងាត់ដើម 123)',
      liveActive: 'ភ្ជាប់ Google Sheet ផ្ទាល់កំពុងដំណើរការ ({students} សិស្ស, {scores} ពិន្ទុ)។ រាល់ការកែប្រែនឹងរក្សាទុកទៅ Google Sheets។',
      noUrl: 'មិនទាន់មាន Google Sheet Web App URL លើឧបករណ៍នេះទេ។ សូមទាក់ទងអ្នកគ្រប់គ្រងសាលា។',
      cachedSnapshot: 'កំពុងមើលទិន្នន័យបណ្ដោះអាសន្ន ({students} សិស្ស, {scores} ពិន្ទុ)។ សូមភ្ជាប់ Google Sheet ដើម្បីរក្សាទុកផ្ទាល់។',
    },
  },
  zh: {
    appSubtitle: '学校管理系统',
    schoolName: '森安特朗克纳高中',
    groups: {
      students: '学生管理',
      exams: '考试与成绩',
      settings: '系统设置',
    },
    menu: {
      home: '首页',
      teachers_staff: '教职员工与教师',
      students_roster: '学生名册',
      student_stats: '班级人数统计',
      student_cards: '学生证与二维码',
      school_committees: '校务与班级委员会',
      score_input: '1. 成绩录入',
      checking_scores: '2. 成绩核对',
      score_audit: '3. 成绩审计',
      ranking_report: '4. 排名报告',
      summary_af: '5. A–F 等级汇总',
      score_transcript: '6. 成绩单',
      exam_attendance: '7. 考试签到表',
      tracking_book: '8. 学习跟踪手册',
      honor_certificates: '9. 荣誉证书 (前1–5名)',
      evaluation_decisions: '10. 评估与决策',
      classes_curriculum_accounts: '班级、课程与账号',
      attendance: '每日考勤',
      auto_timetable: '课程表管理',
      ai_assistant: 'AI 助手',
      change_password: '修改密码',
      import_export: '导入 / 导出 CSV',
      settings_locks: '锁定 / 开放月份与学期',
      settings_curriculum: '课程设置',
      settings_years: '学年管理',
      settings_promotion: '年度升班',
      database_manager: 'Google Sheet 数据库',
    },
    actions: {
      installMobile: '安装到手机桌面',
      syncSheet: '同步表格',
      syncing: '同步中...',
      reloadSheets: '刷新表格',
      signOut: '退出登录',
      roleView: '查看角色：',
      aiAssistant: 'AI 助手',
      gotIt: '知道了',
      close: '关闭',
      cancel: '取消',
      confirm: '确认',
      save: '保存',
      print: '打印',
      exportCsv: '导出 CSV',
      exportExcel: '导出 Excel',
      exportSheets: 'Google Sheets',
      resetFilters: '重置筛选',
      search: '搜索',
      changePassword: '修改密码',
      viewAll: '查看全部',
      details: '详情',
      openNav: '打开菜单',
      closeNav: '关闭菜单',
    },
    status: {
      checkingSession: '正在检查 Google 登录状态...',
      loadingSheets: '正在从 Google Sheets 加载数据...',
      sessionExpired: '您的 Google 登录已过期，请重新登录以继续同步 Google Sheets。',
      pass: '及格',
      fail: '不及格',
      noScore: '无成绩',
      maleShort: '男',
      femaleShort: '女',
      male: '男',
      female: '女',
      active: '在读/启用',
      inactive: '停用',
      locked: '已锁定',
      present: '出勤',
      late: '迟到',
      excused: '请假',
      absent: '缺勤',
      notRecorded: '未记录',
    },
    installModal: {
      title: '将应用安装到手机主屏幕',
      iosTitle: 'iOS (iPhone / iPad - Safari)',
      iosSteps: [
        '在 Safari 浏览器中打开本网站。',
        '点击底部的“分享”按钮（向上箭头图标）。',
        '选择“添加到主屏幕”，然后点击“添加”。',
      ],
      androidTitle: 'Android (Chrome)',
      androidSteps: [
        '在 Chrome 浏览器中打开本网站。',
        '点击右上角菜单图标 (⋮)。',
        '选择“安装应用”或“添加到主屏幕”。',
      ],
    },
    qrModal: {
      title: '学生二维码核验',
      notFoundPrefix: '未在已同步的学生表中找到学号',
      notFoundSuffix: '。',
      attendanceToday: '今日考勤',
    },
    reconcileModal: {
      title: '同步 {count} 个教师账号？',
      description: '将 Google Sheets 中不一致的教师档案与用户账号进行对齐，并以教师档案中的班级与科目为主。',
      confirm: '全部同步 ({count})',
      primary: '主数据源',
      targetClasses: '目标班级',
      none: '无',
    },
    teacherBanner: {
      title: '教师门户 — 已使用手机号登录',
      defaultPwdNote: '（仍在使用默认密码 123）',
      liveActive: 'Google Sheet 实时同步已启用（{students} 名学生，{scores} 条成绩）。所有修改将直接保存至 Google Sheets。',
      noUrl: '此设备尚未配置 Google Sheet Web App URL，请联系学校管理员或使用 Google 登录。',
      cachedSnapshot: '正在查看缓存快照（{students} 名学生，{scores} 条成绩）。连接 Google Sheets 后即可实时保存修改。',
    },
  },
};
