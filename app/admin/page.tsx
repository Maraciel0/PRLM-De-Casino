"use client";
import { useEffect, useState } from "react";
import { api } from "@/components/Client";
import { formatAmount } from "@/lib/money";

type GameStat = {
  game: string; label: string; rounds: number; wagered: number; returned: number; profit: number;
};
type Week = { games: GameStat[]; fees: number; tax: number; profit: number };

type Stats = {
  treasury: number; owed: number; held: number; allTimeProfit: number;
  shortfall: number; stopLoss: number; bankroll: number; paused: boolean;
  playMoney?: number;
  depositFeeBps?: number; exportTaxBps?: number;
  weekStart: string; weekEnd: string;
  thisWeek: Week; lastWeek: Week;
};

const signed = (n: number) => `${n > 0 ? "+" : ""}${formatAmount(n)}`;
const tone = (n: number) => (n < 0 ? "text-red-400" : "text-emerald-400");
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });

/** One week's results: every game, then deposit fees and export tax, then the week's profit. */
function WeekTable({ week }: { week: Week }) {
  const totals = week.games.reduce((a, g) => ({
    rounds: a.rounds + g.rounds, wagered: a.wagered + g.wagered, returned: a.returned + g.returned,
  }), { rounds: 0, wagered: 0, returned: 0 });
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-neutral-500">
          <tr>
            <th className="py-2 pr-3">Game</th>
            <th className="py-2 px-3 text-right">Rounds</th>
            <th className="py-2 px-3 text-right">Staked</th>
            <th className="py-2 px-3 text-right">Paid back</th>
            <th className="py-2 pl-3 text-right">House profit</th>
          </tr>
        </thead>
        <tbody>
          {week.games.map((g) => (
            <tr key={g.game} className="border-t border-neutral-800">
              <td className="py-2 pr-3">{g.label}</td>
              <td className="py-2 px-3 text-right tabular-nums">{g.rounds.toLocaleString()}</td>
              <td className="py-2 px-3 text-right tabular-nums">{formatAmount(g.wagered)}</td>
              <td className="py-2 px-3 text-right tabular-nums">{formatAmount(g.returned)}</td>
              <td className={`py-2 pl-3 text-right tabular-nums ${tone(g.profit)}`}>{signed(g.profit)}</td>
            </tr>
          ))}
          <tr className="border-t border-neutral-800 text-neutral-400">
            <td className="py-2 pr-3" colSpan={4}>Deposit fees</td>
            <td className="py-2 pl-3 text-right tabular-nums text-emerald-400">{signed(week.fees)}</td>
          </tr>
          <tr className="border-t border-neutral-800 text-neutral-400">
            <td className="py-2 pr-3" colSpan={4}>Export tax</td>
            <td className="py-2 pl-3 text-right tabular-nums text-red-400">{week.tax ? `−${formatAmount(week.tax)}` : formatAmount(0)}</td>
          </tr>
        </tbody>
        <tfoot className="border-t border-neutral-700 font-medium">
          <tr>
            <td className="py-2 pr-3">Week total</td>
            <td className="py-2 px-3 text-right tabular-nums">{totals.rounds.toLocaleString()}</td>
            <td className="py-2 px-3 text-right tabular-nums">{formatAmount(totals.wagered)}</td>
            <td className="py-2 px-3 text-right tabular-nums">{formatAmount(totals.returned)}</td>
            <td className={`py-2 pl-3 text-right tabular-nums ${tone(week.profit)}`}>{signed(week.profit)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export default function Page() {
  const [s, setS] = useState<Stats | null>(null);

  useEffect(() => {
    const tick = () => api<Stats>("/api/admin/stats").then(setS).catch(() => {});
    tick();
    const i = setInterval(tick, 15_000);
    return () => clearInterval(i);
  }, []);

  if (!s) return <p className="text-neutral-500">Operator access required.</p>;
  const lastStart = new Date(Date.parse(s.weekStart) - 7 * 86_400_000).toISOString();
  const lastEnd = new Date(Date.parse(s.weekStart) - 1).toISOString();

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Treasury</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card">
          <p className="text-xs text-neutral-500">Gold on hand</p>
          <p className="text-xl tabular-nums">{formatAmount(s.treasury)}</p>
        </div>
        <div className="card">
          <p className="text-xs text-neutral-500">Owed to players</p>
          <p className="text-xl tabular-nums">{formatAmount(s.owed + s.held)}</p>
        </div>
        <div className={`card ${s.thisWeek.profit < 0 ? "border-red-800" : "border-emerald-800"}`}>
          <p className="text-xs text-neutral-500">Profit this week</p>
          <p className={`text-xl tabular-nums ${tone(s.thisWeek.profit)}`}>{signed(s.thisWeek.profit)}</p>
          <p className="mt-1 text-xs text-neutral-500">Last week {signed(s.lastWeek.profit)}</p>
        </div>
      </div>
      <p className="text-sm text-neutral-400">
        Profit resets every Sunday at 00:00 UTC. Gold on hand and owed are running balances and don&rsquo;t reset.
        All-time profit / loss: <span className={tone(s.allTimeProfit)}>{signed(s.allTimeProfit)}</span>.
      </p>
      <p className="text-xs text-neutral-500">
        Deposit fee {(s.depositFeeBps ?? 0) / 100}% of each deposit, export tax {(s.exportTaxBps ?? 0) / 100}% (change these in{" "}
        <a href="/admin/settings" className="underline">Settings</a>). Players&rsquo; gold only: operator play gold is left out
        {(s.playMoney ?? 0) > 0 && <> (operators currently hold {formatAmount(s.playMoney ?? 0)} play gold)</>}.
      </p>
      <p className="text-sm text-neutral-400">
        Declared bankroll {formatAmount(s.bankroll)} · stop-loss at {formatAmount(s.stopLoss)} shortfall
        {s.paused && <span className="text-red-400"> · TABLES PAUSED</span>}
      </p>
      {s.shortfall > 0 && (
        <p className="text-sm text-amber-400">
          Shortfall {formatAmount(s.shortfall)} — you owe more than you hold.
        </p>
      )}

      <div className="card">
        <h2 className="font-medium">This week · since {day(s.weekStart)}</h2>
        <p className="mt-1 text-sm text-neutral-500">
          Finished rounds only. Profit is gold staked minus gold paid back to players, plus deposit fees less export tax.
          Resets Sunday 00:00 UTC.
        </p>
        <WeekTable week={s.thisWeek} />
      </div>

      <div className="card">
        <h2 className="font-medium">Last week · {day(lastStart)} – {day(lastEnd)}</h2>
        <WeekTable week={s.lastWeek} />
      </div>
    </div>
  );
}
