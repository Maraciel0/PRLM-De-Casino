import UtcClock from "./UtcClock";

export default function Footer() {
  return (
    <footer className="mt-12 border-t border-line px-6 py-6">
      <div className="mx-auto flex max-w-[52rem] flex-wrap items-center gap-5 font-[family-name:var(--font-body)] text-[0.8rem] font-medium text-neutral-400">
        <a href="/odds" className="hover:text-gold-bright">Odds &amp; rules</a>
        <a href="/games" className="hover:text-gold-bright">Games</a>
        <a href="/leaderboard" className="hover:text-gold-bright">Leaderboard</a>
        <a href="/about" className="hover:text-gold-bright">Support</a>
        <div className="ml-auto"><UtcClock className="lg:hidden" /></div>
      </div>
    </footer>
  );
}
