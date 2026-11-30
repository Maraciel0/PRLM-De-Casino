"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, useSession } from "@/components/Client";
import { formatAmount } from "@/lib/money";

type Entry = { rank: number; userId: string; handle: string; value: number; rounds: number; isOperator?: boolean };
type Boards = {
  wagered: Entry[]; returned: Entry[]; wins: Entry[]; best: Entry[]; rounds: Entry[];
};
type Data = {
  generatedAt: string; weekStart: string; weekEnd: string; boards: Boards;
  warnings?: string[]; activity?: { ranked: number; excluded: number; rounds: number };
  operatorsShown?: boolean;
};

const REFRESH_MS = 10_000;
const TIMEOUT_MS = 15_000;

const CARDS: { key: keyof Boards; title: string; textKey: string; kind: "gold" | "count" }[] = [
  { key: "wagered", title: "Most gold wagered", textKey: "leaderboardWagered", kind: "gold" },
  { key: "returned", title: "Most gold won", textKey: "leaderboardReturned", kind: "gold" },
  { key: "wins", title: "Most winning rounds", textKey: "leaderboardWins", kind: "count" },
  { key: "best", title: "Biggest single win", textKey: "leaderboardBest", kind: "gold" },
  { key: "rounds", title: "Most rounds played", textKey: "leaderboardRounds", kind: "count" },
];

export default function Page() {
  const { text, user } = useSession();
  const [data, setData] = useState<Data | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const busy = useRef(false);
  const seq = useRef(0); // numbers each request so a slow, older reply can't overwrite a newer one

  const load = useCallback(async (force = false) => {
    if (busy.current && !force) return;
    busy.current = true;
    const mine = ++seq.current;
    setRefreshing(true);
    // A request that never answers must not freeze the page: give up after a while so the next poll can run.
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const next = await api<Data>("/api/leaderboard", { cache: "no-store", signal: ctrl.signal });
      if (mine !== seq.current) return; // a newer request has already answered
      setData(next);
      setErr(null);
    } catch (e) {
      setErr((e as Error).name === "AbortError" ? "The leaderboard took too long to answer. Retrying…" : (e as Error).message);
    } finally {
      clearTimeout(timer);
      busy.current = false;
      setRefreshing(false);
    }
  }, []);

  async function setShowOperators(next: boolean) {
    setSwitching(true);
    try {
      await api("/api/admin/leaderboard", { method: "POST", body: JSON.stringify({ showOperators: next }) });
      await load(true);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSwitching(false);
    }
  }

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    const onFocus = () => void load();
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      clearInterval(clock);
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
          {text.leaderboardIntro ?? "Records across every table for the current UTC week."}
        </p>
        {data && (
          <p className="mt-1 text-xs text-neutral-500">
            {text.leaderboardWeek ?? "Ranking week"}: {new Date(`${data.weekStart}T00:00:00.000Z`).toLocaleDateString(undefined, { timeZone: "UTC" })} – {new Date(`${data.weekEnd}T00:00:00.000Z`).toLocaleDateString(undefined, { timeZone: "UTC" })} · {text.leaderboardWeekReset ?? "Resets Sunday 00:00 UTC"}
          </p>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-500">
          {data && (
            <span>
              Updated {new Date(data.generatedAt).toLocaleTimeString()} ({Math.max(0, Math.round((now - new Date(data.generatedAt).getTime()) / 1000))}s ago)
              {data.activity && <> · {data.activity.ranked} ranked player{data.activity.ranked === 1 ? "" : "s"}, {data.activity.rounds.toLocaleString()} rounds</>}
            </span>
          )}
          <button className="ghost px-2.5 py-1" onClick={() => void load(true)} disabled={refreshing}>
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {user?.role === "operator" && (
        <div className="card flex flex-wrap items-center justify-between gap-3 py-3">
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 w-auto"
              checked={Boolean(data?.operatorsShown)}
              disabled={!data || switching}
              onChange={(e) => void setShowOperators(e.target.checked)}
            />
            <span>
              <span className="font-medium">{text.leaderboardShowOperators ?? "Show operators on the leaderboard"}</span>
              <span className="block text-xs text-neutral-500">
                Applies to everyone and only you can change it. Operators are marked “{text.leaderboardOperator ?? "House"}”, and never count towards the VIP theme.
              </span>
            </span>
          </label>
          {switching && <span className="text-xs text-neutral-500">Saving…</span>}
        </div>
      )}
      {user && user.role !== "operator" && !user.handle && (
        <p className="rounded-lg border border-line px-3 py-2 text-xs text-neutral-400">
          Your account has no handle yet, so you are not ranked. Link your account to appear here.
        </p>
      )}
      {data?.activity && data.activity.excluded > 0 && (
        <p className="text-xs text-neutral-500">
          {data.activity.excluded} active account{data.activity.excluded === 1 ? " is" : "s are"} not ranked ({data.operatorsShown ? "accounts without a handle" : "operators and accounts without a handle"}).
        </p>
      )}
      {data?.warnings && data.warnings.length > 0 && (
        <p className="rounded-lg border border-line px-3 py-2 text-xs text-amber-500">
          Some games could not be loaded just now ({data.warnings.join(", ")}), so their rounds are missing from these boards.
        </p>
      )}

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
                          <td className="py-1.5">
                            {r.handle}
                            {r.isOperator && <span className="pill ml-2">{text.leaderboardOperator ?? "House"}</span>}
                          </td>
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
