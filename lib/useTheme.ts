"use client";
import { useEffect, useState } from "react";
import { THEMES, type ThemeId } from "./themes";

function read(): ThemeId {
  const t = typeof document !== "undefined" ? document.documentElement.dataset.theme : undefined;
  return THEMES.some((x) => x.id === t) ? (t as ThemeId) : "gold";
}

/** The active theme, kept in step with the <html data-theme> attribute the theme switcher sets. */
export function useThemeId(): ThemeId {
  const [theme, setTheme] = useState<ThemeId>("gold");
  useEffect(() => {
    setTheme(read());
    const watcher = new MutationObserver(() => setTheme(read()));
    watcher.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => watcher.disconnect();
  }, []);
  return theme;
}
