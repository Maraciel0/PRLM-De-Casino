"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, useSession } from "@/components/Client";
import { formatAmount } from "@/lib/money";

type Entry = { rank: number; userId: string; handle: string; value: number; rounds: number };
type Boards = {
  wagered: Entry[]; returned: Entry[]; wins: Entry[]; best: Entry[]; rounds: Entry[];
};
type Data = { generatedAt: string; weekStart: string; weekEnd: string; boards: Boards };

const CARDS: { key: keyof Boards; title: string; textKey: string; kind: "gold" | "count" }[] = [
  { key: "wagered", title: "Most gold wagered", textKey: "leaderboardWagered", kind: "gold" },
  { key: "returned", title: "Most gold won", textKey: "leaderboardReturned", kind: "gold" },
  { key: "wins", title: "Most winning rounds", textKey: "leaderboardWins", kind: "count" },
  { key: "best", title: "Biggest single win", textKey: "leaderboardBest", kind: "gold" },
  { key: "rounds", title: "Most rounds played", textKey: "leaderboardRounds", kind: "count" },
];

export default function Page() {
  const { text } = useSession();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const next = await api<Data>("/api/leaderboard");
      setData(next);
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 10_000);
    const onFocus = () => void load();
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow">{text.memoryEyebrow ?? "Parlamentum"}</p>
        <h1 className="text-2xl font-semibold">{text.leaderboardTitle ?? "Leaderboard"}</h1>
        <p className="mt-1 text-sm text-neutral-400">
          {text.leaderboardIntro ?? "All-time records across every table, for players only."}
        </p>
        {data && (
          <p className="mt-1 text-xs text-neutral-500">
            {text.leaderboardWeek ?? "Ranking week"}: {new Date(`${data.weekStart}T00:00:00.000Z`).toLocaleDateString(undefined, { timeZone: "UTC" })} – {new Date(`${data.weekEnd}T00:00:00.000Z`).toLocaleDateString(undefined, { timeZone: "UTC" })} · {text.leaderboardWeekReset ?? "Resets Sunday 00:00 UTC"}
          </p>
        )}
        <p className="mt-1 text-xs text-neutral-500">
          {data ? `Updated ${new Date(data.generatedAt).toLocaleTimeString()}` : ""}
        </p>
      </div>

      {err && <p className="text-sm text-red-400">{err}</p>}
      {!data && !err && <p className="text-sm text-neutral-500">Loading records…</p>}

      {data && (
        <div className="grid gap-4 lg:grid-cols-2">
          {CARDS.map((card) => {
            const rows = data.boards[card.key] ?? [];
            return (
              <div key={card.key} className="card space-y-3">
                <h2 className="font-semibold text-gold-bright">{text[card.textKey] ?? card.title}</h2>
                {rows.length === 0 ? (
                  <p className="text-sm text-neutral-500">{text.leaderboardEmpty ?? "No results yet."}</p>
                ) : (
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs uppercase tracking-wide text-neutral-500">
                      <tr><th className="py-1 pr-2 w-8">#</th><th className="py-1">Player</th><th className="py-1 text-right">Result</th></tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.userId} className="border-t border-neutral-800">
                          <td className="py-1.5 pr-2 tabular-nums text-neutral-500">{r.rank}</td>
                          <td className="py-1.5">{r.handle}</td>
                          <td className="py-1.5 text-right tabular-nums text-gold-bright">
                            {card.kind === "gold" ? formatAmount(r.value) : r.value.toLocaleString()}
                            {card.key === "wins" && <span className="ml-1 text-xs text-neutral-500">wins</span>}
                            {card.key === "rounds" && <span className="ml-1 text-xs text-neutral-500">rounds</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
