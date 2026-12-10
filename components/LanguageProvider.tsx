"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { DICTS, LANGUAGES, LANG_KEY, type Lang } from "@/lib/i18n";

type LanguageState = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  /** Translate a key, falling back to the supplied English string (or English site copy). */
  t: (key: string, fallback: string) => string;
};

const Ctx = createContext<LanguageState>({
  lang: "en",
  setLang: () => {},
  t: (_key, fallback) => fallback,
});

export function useLang() {
  return useContext(Ctx);
}

function readSaved(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (LANGUAGES.some((l) => l.id === saved)) return saved as Lang;
  } catch { /* private mode: use the browser language, then English */ }
  const nav = typeof navigator !== "undefined" ? navigator.language.slice(0, 2).toLowerCase() : "en";
  return LANGUAGES.some((l) => l.id === nav) ? (nav as Lang) : "en";
}

export default function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  // Pick up the saved (or browser) language after mount so the server HTML and
  // the first client render agree.
  useEffect(() => { setLangState(readSaved()); }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try { localStorage.setItem(LANG_KEY, next); } catch { /* private mode: the choice just won't persist */ }
  }, []);

  const t = useCallback(
    (key: string, fallback: string) => (lang === "en" ? fallback : DICTS[lang][key] ?? fallback),
    [lang],
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
