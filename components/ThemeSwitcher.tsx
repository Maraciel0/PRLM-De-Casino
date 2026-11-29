"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { THEMES, THEME_KEY, type ThemeId } from "@/lib/themes";
import { useSession } from "./Client";

function current(): ThemeId {
  const t = typeof document !== "undefined" ? document.documentElement.dataset.theme : undefined;
  return THEMES.some((x) => x.id === t) ? (t as ThemeId) : "gold";
}

export default function ThemeSwitcher() {
  const { user, loading, vip } = useSession();
  const [theme, setTheme] = useState<ThemeId>("gold");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const canUseVip = user?.role === "operator" || vip;
  const allowed = THEMES.filter((t) => t.id !== "vip" || canUseVip);

  const apply = useCallback((id: ThemeId) => {
    setTheme(id);
    if (id === "gold") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", id);
    try { localStorage.setItem(THEME_KEY, id); } catch { /* private mode: the choice just won't persist */ }
  }, []);

  // The boot script has already applied ordinary saved themes; just mirror it into state.
  useEffect(() => setTheme(current()), []);

  // VIP is deliberately skipped by the boot script. Restore it only while unlocked,
  // and clear it if a player no longer holds a leaderboard top spot.
  useEffect(() => {
    if (loading) return;
    let saved: string | null = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch { /* private mode */ }
    if (saved === "vip") apply(canUseVip ? "vip" : "gold");
  }, [loading, canUseVip, apply]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  function choose(id: ThemeId) {
    if (id === "vip" && !canUseVip) return;
    apply(id);
    setOpen(false);
  }

  const active = allowed.find((t) => t.id === theme) ?? allowed[0];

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
        <span className="swatch" data-deco={active.id !== "chroma" ? "true" : undefined} style={{ background: active.swatch }} />
        <span className="theme-label hidden sm:inline">Theme</span>
      </button>
      {open && (
        <div className="theme-menu" role="radiogroup" aria-label="Theme">
          {allowed.map((t) => (
            <button
              key={t.id}
              role="radio"
              aria-checked={t.id === theme}
              className="themeopt"
              onClick={() => choose(t.id)}
            >
              <span className="swatch" data-deco={t.id !== "chroma" ? "true" : undefined} style={{ background: t.swatch }} />
              <span className="min-w-0 flex-1">
                <span className="theme-name block text-sm">{t.name}</span>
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
