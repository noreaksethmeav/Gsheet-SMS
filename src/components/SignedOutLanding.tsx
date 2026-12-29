import { useState } from 'react';
import { Eye, EyeOff, LogIn, QrCode, RefreshCw, Smartphone, UserPlus, X } from 'lucide-react';
import angkorSunrise from '../assets/images/angkor_sunrise_1798209723320.jpg';
import { SCHOOL_LOGO_URL, SCHOOL_NAME_EN, getSchoolName } from '../constants/moeys';
import { LanguageSwitcher, useLanguage } from '../i18n/LanguageContext';
import { generateAutoUserId } from '../utils/teacherAuth';

export function SignedOutLanding({
  onSignIn,
  onTeacherSignIn,
  onStudentRegister,
  isSigningIn,
  notice,
  initialStudentId,
}: {
  onSignIn: () => void;
  onTeacherSignIn: (identifier: string, password: string) => Promise<string | null>;
  onStudentRegister: (params: {
    studentId: string;
    fullName: string;
    phone: string;
    classCode: string;
    password: string;
  }) => Promise<string | null>;
  isSigningIn: boolean;
  notice: string | null;
  initialStudentId?: string;
}) {
  const { lang, t, pick } = useLanguage();
  const schoolName = getSchoolName(lang);
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState(initialStudentId || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Student / user self-registration fields (auto-generated User ID)
  const [regStudentId, setRegStudentId] = useState(() => generateAutoUserId());
  const [regFullName, setRegFullName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regClass, setRegClass] = useState('');
  const [regPassword, setRegPassword] = useState('');

  const [formNotice, setFormNotice] = useState<{ tone: 'error' | 'info'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);

  const canSubmitLogin = identifier.trim().length > 0 && password.length > 0;
  const canSubmitRegister =
    regFullName.trim().length > 0 &&
    regStudentId.trim().length > 0 &&
    regPassword.length >= 4;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormNotice(null);
    setSubmitting(true);
    try {
      const err = await onTeacherSignIn(identifier, password);
      if (err) {
        setFormNotice({ tone: 'error', text: err });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormNotice(null);
    setSubmitting(true);
    try {
      const autoId = regStudentId.trim() || generateAutoUserId();
      if (!regStudentId.trim()) setRegStudentId(autoId);
      const err = await onStudentRegister({
        studentId: autoId,
        fullName: regFullName,
        phone: regPhone,
        classCode: regClass,
        password: regPassword,
      });
      if (err) {
        setFormNotice({ tone: 'error', text: err });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF7F0] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[1040px] overflow-hidden rounded-2xl border border-[#E7DAC6] bg-white shadow-[0_18px_50px_-24px_rgba(89,19,26,0.25)] grid grid-cols-1 lg:grid-cols-12">
        {/* Left Hero Panel: Angkor Wat Sunrise + School Identity */}
        <section className="relative lg:col-span-6 min-h-[340px] lg:min-h-[660px] flex flex-col justify-between overflow-hidden bg-[#3B0F14]">
          <img
            src={angkorSunrise}
            alt="Angkor Wat sunrise reflection"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(61,13,18,0.68) 0%, rgba(61,13,18,0.18) 38%, rgba(56,12,17,0.45) 68%, rgba(45,9,13,0.94) 100%)',
            }}
          />

          {/* Top Bar: School Emblem + Angkor Gold Mark */}
          <div className="relative z-10 flex items-start justify-between p-6 sm:p-7">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#E3C89B] bg-white p-0.5 shadow-md overflow-hidden">
              <img
                src={SCHOOL_LOGO_URL}
                alt={SCHOOL_NAME_EN}
                className="h-full w-full rounded-full object-contain"
              />
            </div>

            {/* Subtle 5-tower Angkor Silhouette Mark */}
            <svg
              viewBox="0 0 120 44"
              className="h-8 w-auto text-[#E6BD82]/90"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M10 38h100v3H10zM18 33h84v3H18zM24 33v-6l4-5 4 5v6zm14 0V20l6-9 6 9v13zm16 0V13l6-10 6 10v20zm16 0V20l6-9 6 9v13zm14 0v-6l4-5 4 5v6z" />
            </svg>
          </div>

          {/* Bottom School Lockup */}
          <div className="relative z-10 px-6 pb-5 pt-20 sm:px-8 sm:pb-6">
            <p className="text-xs sm:text-[13px] font-medium text-[#F4D4A4]">
              {pick(
                'Kingdom of Cambodia · Ministry of Education, Youth and Sport',
                'ព្រះរាជាណាចក្រកម្ពុជា · ក្រសួងអប់រំ យុវជន និងកីឡា',
                '柬埔寨王国 · 教育、青年与体育部'
              )}
            </p>
            <h2 className="mt-1.5 text-2xl sm:text-[32px] font-bold leading-snug text-white drop-shadow-sm">
              {schoolName}
            </h2>
            <p className="mt-1 text-sm sm:text-[15px] font-medium text-[#F4EAE0]">
              {lang === 'en' ? t.appSubtitle : SCHOOL_NAME_EN}
            </p>

            <div className="mt-5 border-t border-[#D9B178]/40 pt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-[13px] text-[#EEDEC9]">
              <span>{pick('Grades 7–12', 'ថ្នាក់ទី ៧–១២', '7–12年级')}</span>
              <span className="text-[#D9B178]" aria-hidden="true">•</span>
              <span>{pick('39 Classrooms', '៣៩ បន្ទប់រៀន', '39个班级')}</span>
              <span className="text-[#D9B178]" aria-hidden="true">•</span>
              <span>{pick('Academic Year 2026-2027', 'ឆ្នាំសិក្សា 2026-2027', '2026-2027学年')}</span>
            </div>
          </div>

          {/* Bottom Decorative Khmer Gold Diamond Strip */}
          <div
            className="relative z-10 h-3 w-full border-t border-[#C89B62]/60 shrink-0"
            style={{
              backgroundColor: '#4B1117',
              backgroundImage:
                'repeating-linear-gradient(90deg, transparent 0 10px, rgba(224,176,115,0.65) 10px 13px, transparent 13px 24px)',
            }}
          />
        </section>

        {/* Right Form Panel */}
        <section className="lg:col-span-6 flex flex-col justify-center bg-white px-6 py-8 sm:px-10 sm:py-10 lg:px-12">
          <div className="mx-auto w-full max-w-[410px] space-y-5">
            {/* Heading + Language Switcher */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#C89448]">
                  {t.appSubtitle}
                </p>
                <LanguageSwitcher variant="light" />
              </div>
              <h1 className="mt-1.5 text-[24px] sm:text-[28px] font-bold leading-[1.35] text-[#6B1821]">
                {pick(
                  `Welcome to ${schoolName}`,
                  `ប្រព័ន្ធគ្រប់គ្រង ${schoolName}`,
                  `${schoolName}管理系统`
                )}
              </h1>
              <p className="mt-2.5 text-[13px] leading-relaxed text-[#6E5C54]">
                {pick(
                  'Sign in with your username, phone number, student ID, or email and password. New students can create an account.',
                  'ចូលប្រើប្រាស់ដោយឈ្មោះអ្នកប្រើប្រាស់ / លេខទូរស័ព្ទ / អត្តលេខសិស្ស ឬ Email និងពាក្យសម្ងាត់។ សិស្សថ្មីអាចបង្កើតគណនីបានដោយខ្លួនឯង។',
                  '使用用户名、手机号、学号或邮箱和密码登录。新生可自行注册学生账号。'
                )}
              </p>
            </div>

            {/* 2-Tab Segmented Switch */}
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#E6DAC8] bg-[#F2ECE2] p-1">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setFormNotice(null);
                }}
                className={`rounded-lg py-2 text-xs sm:text-[13px] font-semibold transition-all whitespace-nowrap ${
                  tab === 'login'
                    ? 'bg-white text-[#59131A] shadow-sm'
                    : 'text-[#6A564D] hover:text-[#3E1F1A]'
                }`}
              >
                {pick('Sign In', 'ចូលប្រព័ន្ធ', '登录')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  setFormNotice(null);
                }}
                className={`rounded-lg py-2 text-xs sm:text-[13px] font-semibold transition-all whitespace-nowrap ${
                  tab === 'register'
                    ? 'bg-white text-[#59131A] shadow-sm'
                    : 'text-[#6A564D] hover:text-[#3E1F1A]'
                }`}
              >
                {pick('Create Student Account', 'បង្កើតគណនីសិស្ស', '注册学生账号')}
              </button>
            </div>

            {/* Scanned Student ID QR Banner */}
            {initialStudentId && tab === 'login' && (
              <div className="rounded-lg border border-[#D4A56A] bg-[#FAF3E8] px-3.5 py-2.5 text-xs text-[#59131A] flex items-start gap-2.5">
                <QrCode className="h-4 w-4 shrink-0 mt-0.5 text-[#721821]" />
                <div className="leading-relaxed">
                  <p className="font-bold">
                    {pick('Scanned ID Card:', 'បានស្កេនកាតសិស្ស:', '已扫描学生证：')}{' '}
                    <span className="font-mono">{initialStudentId}</span>
                  </p>
                  <p className="text-[#6A423A]">
                    {pick(
                      'Sign in with your password (default 123) to view your exam report, digital ID card, and profile.',
                      'ចូលដោយពាក្យសម្ងាត់ (ដើម 123) ដើម្បីមើលរបាយការណ៍ប្រឡង កាតសិស្សឌីជីថល និងប្រវត្តិរូប។',
                      '请使用密码（默认 123）登录查看成绩报告、电子学生证和个人资料。'
                    )}
                  </p>
                </div>
              </div>
            )}

            {/* Error / Auth Notice */}
            {(notice || formNotice) && (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                  formNotice?.tone === 'error'
                    ? 'border-rose-200 bg-rose-50 text-rose-800'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                {formNotice?.text || notice}
              </div>
            )}

            {tab === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#3F2A24]">
                    {pick('Student ID / Phone or Gmail', 'អត្តលេខសិស្ស / លេខទូរស័ព្ទ ឬ Gmail', '学号 / 手机号或 Gmail')}
                  </span>
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={pick('e.g. CTCTK0001 or 086508607', 'ឧ. CTCTK0001 ឬ 086508607', '例如 CTCTK0001 或 086508607')}
                    className="w-full rounded-lg border border-[#DDD0BC] bg-white px-3.5 py-2.5 text-sm text-[#2B1512] placeholder:text-[#A39287] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#3F2A24]">
                    {pick('Password', 'ពាក្យសម្ងាត់', '密码')}
                  </span>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border border-[#DDD0BC] bg-white pl-3.5 pr-10 py-2.5 text-sm text-[#2B1512] placeholder:text-[#A39287] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-2.5 text-[#8A766B] hover:text-[#4A2520]"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className={`flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-60 ${
                    canSubmitLogin
                      ? 'bg-[#721821] hover:bg-[#5B1118]'
                      : 'bg-[#BA848A] hover:bg-[#A66F76]'
                  }`}
                >
                  <LogIn className="h-4 w-4" />
                  <span>
                    {submitting
                      ? pick('Verifying...', 'កំពុងផ្ទៀងផ្ទាត់...', '验证中...')
                      : pick('Sign In', 'ចូលប្រព័ន្ធ', '登录')}
                  </span>
                </button>
                <p className="text-[11px] leading-relaxed text-[#7A6258] text-center">
                  {pick(
                    'Teachers: Phone number (with or without 0) · Students: Student ID or phone · Default password:',
                    'គ្រូបង្រៀន៖ លេខទូរស័ព្ទ (មាន ឬគ្មាន 0) · សិស្ស៖ អត្តលេខសិស្ស ឬលេខទូរស័ព្ទ · ពាក្យសម្ងាត់ដើម',
                    '教师：手机号（含或不含0）· 学生：学号或手机号 · 默认密码：'
                  )}{' '}
                  <span className="font-mono font-semibold text-[#59131A]">123</span>
                </p>
              </form>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 flex items-center justify-between text-xs font-semibold text-[#3F2A24]">
                      <span>{pick('User ID (Auto)', 'អត្តលេខ (ស្វ័យប្រវត្តិ)', '用户ID（自动生成）')}</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        readOnly
                        type="text"
                        value={regStudentId}
                        aria-label={pick('Auto-generated User ID', 'អត្តលេខស្វ័យប្រវត្តិ', '自动生成的用户ID')}
                        className="w-full rounded-lg border border-[#DDD0BC] bg-[#FAF5EC] px-3 py-2 text-sm font-mono font-semibold text-[#59131A] focus:outline-none cursor-default"
                      />
                      <button
                        type="button"
                        onClick={() => setRegStudentId(generateAutoUserId())}
                        className="shrink-0 rounded-lg border border-[#DDD0BC] bg-white p-2 text-[#7A6258] hover:bg-[#FAF5EC] hover:text-[#721821]"
                        title={pick('Generate new ID', 'បង្កើតអត្តលេខថ្មី', '重新生成ID')}
                        aria-label={pick('Generate new ID', 'បង្កើតអត្តលេខថ្មី', '重新生成ID')}
                      >
                        <RefreshCw className="h-4 w-4" />
                      </button>
                    </div>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-[#3F2A24]">
                      {pick('Class (Optional)', 'ថ្នាក់រៀន (ស្រេចចិត្ត)', '班级（选填）')}
                    </span>
                    <input
                      type="text"
                      value={regClass}
                      onChange={(e) => setRegClass(e.target.value.toUpperCase())}
                      placeholder={pick('e.g. 10A', 'ឧ. 10A', '例如 10A')}
                      className="w-full rounded-lg border border-[#DDD0BC] bg-white px-3 py-2 text-sm font-mono text-[#2B1512] placeholder:text-[#A39287] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#3F2A24]">
                    {pick('Full Name', 'គោត្តនាម និងនាម', '姓名')}
                  </span>
                  <input
                    required
                    type="text"
                    value={regFullName}
                    onChange={(e) => setRegFullName(e.target.value)}
                    placeholder={pick('e.g. Sok Chanthon', 'ឧ. សុខ ចាន់ថន', '例如 Sok Chanthon')}
                    className="w-full rounded-lg border border-[#DDD0BC] bg-white px-3 py-2 text-sm text-[#2B1512] placeholder:text-[#A39287] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
                  />
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-[#3F2A24]">
                      {pick('Phone Number', 'លេខទូរស័ព្ទ', '手机号')}
                    </span>
                    <input
                      type="tel"
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="012345678"
                      className="w-full rounded-lg border border-[#DDD0BC] bg-white px-3 py-2 text-sm text-[#2B1512] placeholder:text-[#A39287] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-[#3F2A24]">
                      {pick('Password', 'ពាក្យសម្ងាត់', '密码')}
                    </span>
                    <input
                      required
                      minLength={4}
                      type="password"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder={pick('Min. 4 chars', 'យ៉ាងតិច 4 តួ', '至少4位字符')}
                      className="w-full rounded-lg border border-[#DDD0BC] bg-white px-3 py-2 text-sm text-[#2B1512] placeholder:text-[#A39287] focus:border-[#721821] focus:outline-none focus:ring-2 focus:ring-[#721821]/15"
                    />
                  </label>
                </div>

                <p className="text-[11px] leading-relaxed text-[#7A6258]">
                  {pick(
                    'Your auto User ID will be saved to Google Sheets. Use it (or your phone) to sign in and view Checking Scores, Score Audit, Ranking Report, and Score Transcript.',
                    'អត្តលេខស្វ័យប្រវត្តិនេះនឹងត្រូវរក្សាទុកក្នុង Google Sheets។ អ្នកអាចចូលមើលបានតែ៖ ផ្ទៀងផ្ទាត់ពិន្ទុ, សវនកម្មពិន្ទុ, របាយការណ៍ចំណាត់ថ្នាក់ និងបញ្ជីសម្រង់ពិន្ទុ។',
                    '自动生成的用户ID将保存至 Google Sheets。登录后仅可查看：成绩核对、成绩审计、排名报告和成绩单。'
                  )}
                </p>

                <button
                  type="submit"
                  disabled={submitting}
                  className={`flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-60 ${
                    canSubmitRegister
                      ? 'bg-[#721821] hover:bg-[#5B1118]'
                      : 'bg-[#BA848A] hover:bg-[#A66F76]'
                  }`}
                >
                  <UserPlus className="h-4 w-4" />
                  <span>
                    {submitting
                      ? pick('Creating Account...', 'កំពុងបង្កើតគណនី...', '正在创建账号...')
                      : pick('Create Account', 'បង្កើតគណនីថ្មី', '创建账号')}
                  </span>
                </button>
              </form>
            )}

            {/* Divider */}
            <div className="flex items-center gap-3 text-xs text-[#9C897E]">
              <span className="h-px flex-1 bg-[#EAE0D2]" />
              <span>{pick('or', 'ឬ', '或')}</span>
              <span className="h-px flex-1 bg-[#EAE0D2]" />
            </div>

            {/* Real Google OAuth Sign-In Button */}
            <button
              type="button"
              onClick={onSignIn}
              disabled={isSigningIn}
              className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-[#DDD0BC] bg-white px-4 py-2.5 text-sm font-semibold text-[#3F2A24] hover:bg-[#FAF5EC] transition-colors disabled:opacity-60"
            >
              <svg
                version="1.1"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                className="h-4 w-4 shrink-0"
                aria-hidden="true"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>
                {isSigningIn
                  ? pick('Connecting to Google...', 'កំពុងភ្ជាប់ Google...', '正在连接 Google...')
                  : pick('Sign in with Google', 'ចូលប្រព័ន្ធដោយគណនី Google', '使用 Google 账号登录')}
              </span>
            </button>

            {/* Footer Switch Link */}
            <p className="text-center text-xs text-[#7B685E]">
              {tab === 'login' ? (
                <>
                  {pick('New student or user?', 'ជាសិស្ស ឬអ្នកប្រើប្រាស់ថ្មី?', '新学生或新用户？')}{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setTab('register');
                      setRegStudentId(generateAutoUserId());
                      setFormNotice(null);
                    }}
                    className="font-bold text-[#721821] underline decoration-[#721821]/40 underline-offset-2 hover:decoration-[#721821]"
                  >
                    {pick('Create Account', 'បង្កើតគណនីថ្មី', '创建账号')}
                  </button>
                </>
              ) : (
                <>
                  {pick('Already have an account?', 'មានគណនីរួចហើយ?', '已有账号？')}{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setTab('login');
                      setFormNotice(null);
                    }}
                    className="font-bold text-[#721821] underline decoration-[#721821]/40 underline-offset-2 hover:decoration-[#721821]"
                  >
                    {pick('Back to Sign In', 'ត្រឡប់ទៅចូលប្រព័ន្ធ', '返回登录')}
                  </button>
                </>
              )}
            </p>

            {/* Install App Button */}
            <button
              type="button"
              onClick={() => setInstallModalOpen(true)}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#E0CAA9] bg-[#FBF7F0] px-4 py-2.5 text-xs sm:text-[13px] font-semibold text-[#721821] hover:bg-[#F4ECE0] transition-colors"
            >
              <Smartphone className="h-4 w-4 shrink-0" />
              <span>{t.actions.installMobile} (iOS / Android)</span>
            </button>
          </div>
        </section>
      </div>

      {/* Inline Install Guide Modal (no window.alert) */}
      {installModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E7DAC6] bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E7DAC6] bg-[#FAF5EC] px-5 py-4">
              <h3 className="text-sm font-bold text-[#2B1512]">
                {t.installModal.title}
              </h3>
              <button
                type="button"
                onClick={() => setInstallModalOpen(false)}
                className="text-[#7A6258] hover:text-[#2B1512]"
                aria-label={t.actions.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5 text-xs sm:text-sm text-[#4A322A]">
              <div>
                <p className="font-bold text-[#721821]">{t.installModal.iosTitle}</p>
                <ol className="mt-1 list-decimal list-inside space-y-1 text-[#6A5248]">
                  {t.installModal.iosSteps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>
              <div>
                <p className="font-bold text-[#721821]">{t.installModal.androidTitle}</p>
                <ol className="mt-1 list-decimal list-inside space-y-1 text-[#6A5248]">
                  {t.installModal.androidSteps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>
            </div>
            <div className="flex justify-end border-t border-[#E7DAC6] bg-[#FAF5EC] px-5 py-3">
              <button
                type="button"
                onClick={() => setInstallModalOpen(false)}
                className="rounded-lg bg-[#721821] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#5B1118]"
              >
                {t.actions.gotIt}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
