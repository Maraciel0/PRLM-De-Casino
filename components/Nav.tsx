"use client";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useSession } from "./Client";
import UtcClock from "./UtcClock";
import ThemeSwitcher from "./ThemeSwitcher";
import LanguageMenu from "./LanguageMenu";
import { useMyStatus } from "@/lib/useMyStatus";

const svg = (children: ReactNode) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const icons = {
  games: svg(<><rect x="3" y="3" width="18" height="18" rx="4" /><circle cx="8.5" cy="8.5" r="1" /><circle cx="15.5" cy="15.5" r="1" /><circle cx="12" cy="12" r="1" /></>),
  wallet: svg(<path d="M6 3h12l4 6-10 12L2 9z" />),
  info: svg(<><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>),
  profile: svg(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c2 .7 3.2 2.4 3.5 5.2" /></>),
  admin: svg(<><path d="M12 3v18M7 21h10M5 7h14" /><path d="M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z" /></>),
  signin: svg(<><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /><path d="M10 17l5-5-5-5M15 12H3" /></>),
  mail: svg(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>),
  shield: svg(<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z" />),
  leaderboard: svg(<><path d="M8 21h8M12 17v4" /><path d="M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3" /></>),
};

function Brand({ name }: { name: string }) {
  return (
    <a href="/" className="flex items-center gap-2.5">
      {/* Four-point star logo. It takes the theme's accent colour, with a lighter centre and a soft glow. */}
      <span className="brand-mark grid h-8 w-8 place-items-center text-gold">
        <svg className="brand-star" width="30" height="30" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="currentColor" d="M12 .8Q13.7 10.3 23.2 12 13.7 13.7 12 23.2 10.3 13.7.8 12 10.3 10.3 12 .8Z" />
          <path style={{ fill: "var(--color-gold-bright)" }} opacity="0.75" d="M12 5.2Q13 11 18.8 12 13 13 12 18.8 11 13 5.2 12 11 11 12 5.2Z" />
          <path fill="#fff" opacity="0.7" d="M12 8.8Q12.5 11.5 15.2 12 12.5 12.5 12 15.2 11.5 12.5 8.8 12 11.5 11.5 12 8.8Z" />
        </svg>
      </span>
      <span className="brand-name font-[family-name:var(--font-display)] text-lg font-semibold uppercase tracking-[0.12em] text-gold-bright">{name}</span>
    </a>
  );
}

export default function Nav() {
  const { user, loading, text } = useSession();
  const status = useMyStatus();
  const path = usePathname() ?? "/";
  const brand = text.brand ?? "Chroma Noir";

  if (loading) return <><Brand name={brand} /><div className="flex items-center gap-3"><LanguageMenu /><ThemeSwitcher /></div></>;

  const links: { href: string; label: string; icon: ReactNode; badge?: number }[] = [
    { href: "/games", label: text.navGames ?? "Games", icon: icons.games },
    { href: "/wallet", label: text.navWallet ?? "Wallet", icon: icons.wallet },
    { href: "/leaderboard", label: text.navLeaderboard ?? "Leaderboard", icon: icons.leaderboard },
    ...(user ? [{ href: "/messages", label: text.navMessages ?? "Messages", icon: icons.mail, badge: status?.unread ?? 0 }] : []),
    ...(user ? [{ href: "/profile", label: text.navProfile ?? "Profile", icon: icons.profile }] : []),
    { href: "/about", label: text.navInfo ?? "Info", icon: icons.info },
    ...(user && user.role !== "operator" && status?.moderator ? [{ href: "/moderation", label: text.navModeration ?? "Moderation", icon: icons.shield, badge: status?.staffUnread ?? 0 }] : []),
    ...(user?.role === "operator" ? [{ href: "/admin", label: text.navAdmin ?? "Admin", icon: icons.admin }] : []),
    ...(!user ? [{ href: "/login", label: text.navSignIn ?? "Sign in", icon: icons.signin }] : []),
  ];

  return (
    <>
      <Brand name={brand} />
      <div className="flex items-center gap-3">
        <nav className="gap-1">
          {links.map((l) => {
            const active = path === l.href || path.startsWith(l.href + "/");
            return (
              <a
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                title={l.label}
                aria-label={l.label}
                className={`relative flex items-center gap-2 rounded-lg px-3 py-2 transition-colors ${
                  active ? "text-gold-bright" : "text-neutral-400 hover:text-gold-bright"
                }`}
              >
                {l.icon}
                <span className="nav-label hidden font-[family-name:var(--font-display)] text-xs font-medium uppercase tracking-[0.12em]">{l.label}</span>
                {!!l.badge && <span className="nav-badge" aria-label={`${l.badge} unread`}>{l.badge > 9 ? "9+" : l.badge}</span>}
                {active && (
                  <span className="absolute inset-x-3 -bottom-[0.8rem] h-px bg-gradient-to-r from-transparent via-gold to-transparent shadow-[0_0_10px_1px_rgb(var(--accent-rgb)/0.7)]" />
                )}
              </a>
            );
          })}
        </nav>
        <LanguageMenu />
        <ThemeSwitcher />
        <UtcClock className="hidden lg:flex" />
      </div>
    </>
  );
}
