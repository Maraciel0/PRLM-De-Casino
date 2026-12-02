"use client";
import { useEffect, useState } from "react";
import { api } from "@/components/Client";
import { formatAmount } from "@/lib/money";

type GameStat = {
  game: string; label: string; rounds: number; wagered: number; returned: number; profit: number;
};

type Stats = {
  treasury: number; owed: number; held: number; profit: number;
  shortfall: number; stopLoss: number; bankroll: number; paused: boolean;
  games: GameStat[];
  playMoney?: number;
  feesCollected?: number; exportTax?: number; depositFee?: number; exportTaxBps?: number;
};

export default function Page() {
  const [s, setS] = useState<Stats | null>(null);

  useEffect(() => {
    const tick = () => api<Stats>("/api/admin/stats").then(setS).catch(() => {});
    tick();
    const i = setInterval(tick, 15_000);
    return () => clearInterval(i);
  }, []);

  if (!s) return <p className="text-neutral-500">Operator access required.</p>;

  const games = s.games ?? [];
  const totals = games.reduce((a, g) => ({
    rounds: a.rounds + g.rounds,
    wagered: a.wagered + g.wagered,
    returned: a.returned + g.returned,
    profit: a.profit + g.profit,
  }), { rounds: 0, wagered: 0, returned: 0, profit: 0 });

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
        <div className={`card ${s.profit < 0 ? "border-red-800" : "border-emerald-800"}`}>
          <p className="text-xs text-neutral-500">Profit / loss</p>
          <p className={`text-xl tabular-nums ${s.profit < 0 ? "text-red-400" : "text-emerald-400"}`}>
            {s.profit > 0 ? "+" : ""}{formatAmount(s.profit)}
          </p>
        </div>
      </div>
      <p className="text-sm text-neutral-400">
        Profit includes deposit fees of <span className="text-emerald-400">+{formatAmount(s.feesCollected ?? 0)}</span> less
        export tax of <span className="text-red-400">−{formatAmount(s.exportTax ?? 0)}</span>
        {" "}(now {formatAmount(s.depositFee ?? 0)} gold per deposit, {(s.exportTaxBps ?? 0) / 100}% tax; change these in{" "}
        <a href="/admin/settings" className="underline">Settings</a>).
      </p>
      <p className="text-xs text-neutral-500">
        Players&rsquo; gold only. Operator gold is play money and is left out of every figure on this page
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
        <h2 className="font-medium">Game results</h2>
        <p className="mt-1 text-sm text-neutral-500">
          Finished rounds only. Profit is gold staked minus gold paid back to players.
        </p>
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
              {games.map((g) => (
                <tr key={g.game} className="border-t border-neutral-800">
                  <td className="py-2 pr-3">{g.label}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{g.rounds.toLocaleString()}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{formatAmount(g.wagered)}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{formatAmount(g.returned)}</td>
                  <td className={`py-2 pl-3 text-right tabular-nums ${g.profit < 0 ? "text-red-400" : "text-emerald-400"}`}>
                    {g.profit > 0 ? "+" : ""}{formatAmount(g.profit)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-neutral-700 font-medium">
              <tr>
                <td className="py-2 pr-3">All games</td>
                <td className="py-2 px-3 text-right tabular-nums">{totals.rounds.toLocaleString()}</td>
                <td className="py-2 px-3 text-right tabular-nums">{formatAmount(totals.wagered)}</td>
                <td className="py-2 px-3 text-right tabular-nums">{formatAmount(totals.returned)}</td>
                <td className={`py-2 pl-3 text-right tabular-nums ${totals.profit < 0 ? "text-red-400" : "text-emerald-400"}`}>
                  {totals.profit > 0 ? "+" : ""}{formatAmount(totals.profit)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
