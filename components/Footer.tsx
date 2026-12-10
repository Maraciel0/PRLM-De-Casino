"use client";
import UtcClock from "./UtcClock";
import { useSession } from "./Client";

export default function Footer() {
  const { text } = useSession();
  return (
    <footer className="mt-12 border-t border-line px-6 py-6">
      <div className="mx-auto flex max-w-[52rem] flex-wrap items-center gap-5 text-xs text-neutral-500">
        <a href="/odds" className="hover:text-gold-bright">{text.footerOdds ?? "Odds & rules"}</a>
        <a href="/games" className="hover:text-gold-bright">{text.navGames ?? "Games"}</a>
        <a href="/leaderboard" className="hover:text-gold-bright">{text.navLeaderboard ?? "Leaderboard"}</a>
        <a href="/about" className="hover:text-gold-bright">{text.footerSupport ?? "Support"}</a>
        <div className="ml-auto"><UtcClock className="lg:hidden" /></div>
      </div>
    </footer>
  );
}
