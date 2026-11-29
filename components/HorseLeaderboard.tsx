"use client";
import { useCallback, useEffect, useState } from "react";
import { api, useSession } from "./Client";
import { formatAmount } from "@/lib/money";

type Result = { position: number; horseId: string; horseName: string; won: boolean };
type Rate = { horseId: string; horseName: string; starts: number; wins: number; winRate: number };
type LastRace = { raceDate: string | null; winnerName: string | null; totalPool: number; results: Result[] } | null;
type TrackBoard = { trackId: string; trackName: string; lastRace: LastRace; horses: Rate[] };
type Data = { generatedAt: string; weekStart: string; weekEnd: string; tracks: TrackBoard[]; overall: Rate[] };

const byRate = (a: Rate, b: Rate) =>
  b.winRate - a.winRate || b.wins - a.wins || a.horseName.localeCompare(b.horseName);

function weekLabel(start: string, end: string) {
  const fmt = (key: string) => new Date(`${key}T00:00:00.000Z`).toLocaleDateString(undefined, { timeZone: "UTC" });
  return `${fmt(start)} – ${fmt(end)}`;
}

function RateTable({ rows, text }: { rows: Rate[]; text: Record<string, string> }) {
  if (rows.length === 0) return <p className="text-sm text-neutral-500">No runners.</p>;
  return (
    <table className="w-full text-left text-sm">
      <thead className="text-xs uppercase tracking-wide text-neutral-500">
        <tr><th className="py-1 pr-2 w-8">#</th><th className="py-1">Horse</th>
          <th className="py-1 text-right">{text.horseStarts ?? "Races"}</th>
          <th className="py-1 text-right">{text.horseWins ?? "Wins"}</th>
          <th className="py-1 text-right">{text.horseWinRate ?? "Win rate"}</th></tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.horseId} className="border-t border-neutral-800">
            <td className="py-1.5 pr-2 tabular-nums text-neutral-500">{i + 1}</td>
            <td className="py-1.5">{r.horseName}</td>
            <td className="py-1.5 text-right tabular-nums">{r.starts}</td>
            <td className="py-1.5 text-right tabular-nums">{r.wins}</td>
            <td className="py-1.5 text-right tabular-nums text-gold-bright">{r.winRate}%</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function LastRace({ race, text }: { race: LastRace; text: Record<string, string> }) {
  if (!race) return <p className="text-sm text-neutral-500">{text.horseNoLastRace ?? "No completed race on this track yet."}</p>;
  const winner = race.results.find((r) => r.won)?.horseName ?? race.winnerName;
  return (
    <div className="space-y-2">
      <p className="text-sm text-neutral-400">
        {race.raceDate} · {text.horseWinner ?? "Winner"}: <span className="text-gold-bright">{winner ?? "—"}</span>
      </p>
      <p className="text-xs text-neutral-500">{text.horsePool ?? "Race pool"}: {formatAmount(race.totalPool)}</p>
      {race.results.length > 0 && (
        <div className="horse-results">
          {race.results.slice(0, 3).map((r) => (
            <div key={r.horseId} className={`horse-result-row horse-result-row-compact ${r.won ? "horse-winner" : ""}`}>
              <span className="tabular-nums">{r.position}</span>
              <span className="truncate">{r.horseName}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function HorseLeaderboard() {
  const { text } = useSession();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<Data>("/api/horses/leaderboard"));
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
    const i = setInterval(() => void load(), 30_000);
    return () => clearInterval(i);
  }, [load]);

  return (
    <section className="card space-y-4">
      <div>
        <p className="eyebrow">Parlamentum · Records</p>
        <h2 className="text-lg font-semibold">{text.horseLeaderboardTitle ?? "Horse records"}</h2>
        <p className="mt-1 text-sm text-neutral-400">
          {text.horseLeaderboardIntro ?? "Last race on each track, win rates on that track, and win rates across every track for the current UTC week."}
        </p>
        {data && (
          <div className="mt-1 text-xs text-neutral-500">
            <p>{text.leaderboardWeek ?? "Ranking week"}: {weekLabel(data.weekStart, data.weekEnd)}</p>
            <p>{text.horseWeekReset ?? "Records reset Sunday 00:00 UTC"}</p>
            <p>Updated {new Date(data.generatedAt).toLocaleTimeString()}</p>
          </div>
        )}
      </div>

      {err && <p className="text-sm text-red-400">{err}</p>}
      {!data && !err && <p className="text-sm text-neutral-500">Loading records…</p>}

      {data && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            {data.tracks.map((track) => (
              <div key={track.trackId} className="space-y-3 rounded-xl border border-[var(--color-line)] bg-[var(--inset-bg)] p-3">
                <h3 className="text-base font-semibold text-gold-bright">{track.trackName}</h3>
                <LastRace race={track.lastRace} text={text} />
                <RateTable rows={track.horses.slice().sort(byRate)} text={text} />
              </div>
            ))}
          </div>
          <div className="space-y-3 rounded-xl border border-[var(--color-gold-dim)] bg-[var(--inset-bg-2)] p-3">
            <h3 className="text-base font-semibold text-gold-bright">{text.horseOverall ?? "All tracks"}</h3>
            <RateTable rows={data.overall} text={text} />
          </div>
        </div>
      )}
    </section>
  );
}
