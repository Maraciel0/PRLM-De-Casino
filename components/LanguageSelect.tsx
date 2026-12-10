"use client";
import { LANGUAGES, type Lang } from "@/lib/i18n";
import { useLang } from "./LanguageProvider";

/** Compact inline language picker for settings and the sign-up screen. */
export default function LanguageSelect({ className = "" }: { className?: string }) {
  const { lang, setLang, t } = useLang();
  return (
    <select
      value={lang}
      onChange={(e) => setLang(e.target.value as Lang)}
      className={`language-select ${className}`.trim()}
      aria-label={t("languageSite", "Site language")}
      title={t("languageSite", "Site language")}
    >
      {LANGUAGES.map((l) => (
        <option key={l.id} value={l.id}>{l.native} ({l.code})</option>
      ))}
    </select>
  );
}
