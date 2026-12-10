"use client";
import { useEffect, useRef, useState } from "react";
import { LANGUAGES, type Lang } from "@/lib/i18n";
import { useLang } from "./LanguageProvider";

/** Header language picker. Same menu shape as the theme switcher. */
export default function LanguageMenu() {
  const { lang, setLang, t } = useLang();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const active = LANGUAGES.find((l) => l.id === lang) ?? LANGUAGES[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  function choose(id: Lang) {
    setLang(id);
    setOpen(false);
  }

  return (
    <div className="relative" ref={box}>
      <button
        className="ghost flex items-center gap-2 px-2.5 py-2"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`${t("languageTitle", "Language")}: ${active.native}`}
        title={t("languageTitle", "Language")}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.6 2.5 4 5.7 4 9s-1.4 6.5-4 9c-2.6-2.5-4-5.7-4-9s1.4-6.5 4-9z" />
        </svg>
        <span className="lang-code">{active.code}</span>
      </button>
      {open && (
        <div className="theme-menu lang-menu" role="radiogroup" aria-label={t("languageTitle", "Language")}>
          {LANGUAGES.map((l) => (
            <button
              key={l.id}
              role="radio"
              aria-checked={l.id === lang}
              className="themeopt"
              onClick={() => choose(l.id)}
            >
              <span className="lang-badge">{l.code}</span>
              <span className="min-w-0 flex-1 text-sm font-semibold">{l.native}</span>
              {l.id === lang && (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
                  strokeLinecap="round" strokeLinejoin="round" className="text-gold-bright" aria-hidden="true">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
