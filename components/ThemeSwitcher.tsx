"use client";
import { useEffect, useRef, useState } from "react";
import { THEMES, THEME_KEY, type ThemeId } from "@/lib/themes";

function current(): ThemeId {
  const t = typeof document !== "undefined" ? document.documentElement.dataset.theme : undefined;
  return THEMES.some((x) => x.id === t) ? (t as ThemeId) : "gold";
}

export default function ThemeSwitcher() {
  const [theme, setTheme] = useState<ThemeId>("gold");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // The boot script in <head> has already applied the saved theme; just mirror it into state.
  useEffect(() => setTheme(current()), []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  function choose(id: ThemeId) {
    setTheme(id);
    if (id === "gold") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", id);
    try { localStorage.setItem(THEME_KEY, id); } catch { /* private mode: the choice just won't persist */ }
    setOpen(false);
  }

  const active = THEMES.find((t) => t.id === theme) ?? THEMES[0];

  return (
    <div className="relative" ref={box}>
      <button
        className="ghost flex items-center gap-2 px-2.5 py-2"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Theme: ${active.name}. Change theme`}
        title="Change theme"
      >
        <span className="swatch" style={{ background: active.swatch }} />
        <span className="hidden sm:inline">Theme</span>
      </button>
      {open && (
        <div className="theme-menu" role="radiogroup" aria-label="Theme">
          {THEMES.map((t) => (
            <button
              key={t.id}
              role="radio"
              aria-checked={t.id === theme}
              className="themeopt"
              onClick={() => choose(t.id)}
            >
              <span className="swatch" style={{ background: t.swatch }} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{t.name}</span>
                <span className="block text-xs text-neutral-400">{t.blurb}</span>
              </span>
              {t.id === theme && (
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
