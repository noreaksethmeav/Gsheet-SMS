import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { LANG_META, TRANSLATIONS, type AppLang, type TranslationDict } from './translations';

const LANG_STORAGE_KEY = 'satkhs_language';

interface LanguageContextValue {
  lang: AppLang;
  setLang: (next: AppLang) => void;
  t: TranslationDict;
  pick: <T>(en: T, km: T, zh: T) => T;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'km',
  setLang: () => {},
  t: TRANSLATIONS.km,
  pick: (_en, km) => km,
});

function getInitialLang(): AppLang {
  if (typeof window === 'undefined') return 'km';
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'km' || saved === 'zh') return saved;
  } catch {
    // ignore storage errors
  }
  return 'km';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLang>(getInitialLang);

  const setLang = useCallback((next: AppLang) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = LANG_META[lang].htmlLang;
    }
  }, [lang]);

  const pick = useCallback(
    <T,>(en: T, km: T, zh: T): T => {
      if (lang === 'en') return en;
      if (lang === 'zh') return zh;
      return km;
    },
    [lang]
  );

  const value = useMemo(
    () => ({
      lang,
      setLang,
      t: TRANSLATIONS[lang],
      pick,
    }),
    [lang, setLang, pick]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

export function LanguageSwitcher({
  variant = 'light',
  className = '',
}: {
  variant?: 'light' | 'dark';
  className?: string;
}) {
  const { lang, setLang } = useLanguage();
  const options: AppLang[] = ['en', 'km', 'zh'];

  const containerCls =
    variant === 'dark'
      ? 'inline-flex items-center rounded-lg border border-[#C89B62]/60 bg-[#460E14]/90 p-0.5'
      : 'inline-flex items-center rounded-lg border border-[#DFCEB8] bg-[#F5EFE4] p-0.5';

  return (
    <div
      className={`${containerCls} shrink-0 ${className}`}
      role="group"
      aria-label="Language switcher"
    >
      {options.map((opt) => {
        const active = lang === opt;
        const activeCls =
          variant === 'dark'
            ? 'bg-[#E0B073] text-[#3B0F14] font-bold shadow-sm'
            : 'bg-white text-[#721821] font-bold shadow-sm';
        const idleCls =
          variant === 'dark'
            ? 'text-[#F5E6DC]/85 hover:text-white font-medium'
            : 'text-[#6A5248] hover:text-[#2B1512] font-medium';

        return (
          <button
            key={opt}
            type="button"
            onClick={() => setLang(opt)}
            title={LANG_META[opt].nativeLabel}
            aria-pressed={active}
            className={`rounded-md px-2 py-1 text-[11px] leading-none transition-colors whitespace-nowrap ${
              active ? activeCls : idleCls
            }`}
          >
            {LANG_META[opt].code}
          </button>
        );
      })}
    </div>
  );
}
