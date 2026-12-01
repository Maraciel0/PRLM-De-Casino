"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, useSession } from "./Client";
import { formatAmount, parseAmount } from "@/lib/money";
import { HORSE_RACE_MS } from "@/lib/horse-rules";
import HorseLeaderboard from "./HorseLeaderboard";
import RaceHorse, { silkColour } from "./RaceHorse";

const TEST_MS = 12_000;

type Result = { position: number; horseId: string; horseName: string; won: boolean };
type Race = {
  id: string; raceDate: string | null; status: string; isTest: boolean;
  startedAt: string | null; finishedAt: string | null;
  totalPool: number; winningPool: number; houseCut: number; results: Result[];
};
type Schedule = {
  now: string; focusedDate: string; targetDate: string; activeDate: string | null;
  phase: "betting" | "running" | "between"; bettingOpen: boolean;
  raceStartsAt: string; raceEndsAt: string; bettingOpensAt: string;
};
type State = {
  schedule: Schedule; minBet: number;
  track: { id: string; name: string; weekday: number; slope: string; surface: string; distance: string };
  horses: Array<{ id: string; name: string }>;
  race: Race | null;
  myBets: Array<{ id: string; horseId: string; horseName: string; amount: number }>;
  lastRace: (Race & { winnerName: string | null }) | null;
  testRace: Race | null;
};

function countdown(iso: string, now: number) {
  const ms = Math.max(0, Date.parse(iso) - now);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return h ? `${h}h ${m}m` : m ? `${m}m ${s}s` : `${s}s`;
}

function runnerLeft(index: number, progress: number, results: Result[], horseId: string) {
  if (progress >= 1 && results.length) {
    const r = results.find((x) => x.horseId === horseId);
    if (r) return r.won ? 100 : Math.max(55, 92 - r.position * 5);
  }
  const wave = Math.sin(progress * 22 + index * 1.9) * 0.04 + Math.sin(progress * 53 + index * 0.7) * 0.018;
  const base = progress * (0.86 + ((index * 3) % 5) * 0.025);
  return Math.max(0, Math.min(98, (base + wave * (1 - progress)) * 100));
}

function ResultTable({ results }: { results: Result[] }) {
  if (!results.length) return null;
  return (
    <div className="horse-results">
      <div className="horse-result-row horse-result-row-compact horse-result-head">
        <span>#</span><span>Horse</span>
      </div>
      {results.map((r) => (
        <div key={r.horseId} className={`horse-result-row horse-result-row-compact ${r.won ? "horse-winner" : ""}`}>
          <span className="tabular-nums">{r.position}</span>
          <span>{r.horseName}{r.won ? <span className="ml-2 text-xs text-gold-bright">Winner</span> : null}</span>
        </div>
      ))}
    </div>
  );
}

export default function HorseRacing() {
  const { user, loading, balance: sessionBalance, text } = useSession();
  const [data, setData] = useState<State | null>(null);
  const [now, setNow] = useState(Date.now());
  const [bet, setBet] = useState("5");
  const [selected, setSelected] = useState<string | null>(null);
  const [balance, setBalance] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<"live" | "test" | null>(null);
  const [animStart, setAnimStart] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);
  const seenTest = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api<State>("/api/games/horses");
      setData(d);
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
    const i = setInterval(() => void load(), 10_000);
    return () => clearInterval(i);
  }, [load]);

  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(i);
  }, []);

  useEffect(() => { if (!loading) setBalance(sessionBalance); }, [loading, sessionBalance]);
  useEffect(() => { if (!selected && data?.horses.length) setSelected(data.horses[0].id); }, [data?.horses, selected]);

  useEffect(() => {
    const id = data?.testRace?.id;
    if (!id || seenTest.current === id) return;
    seenTest.current = id;
    setView("test");
    setAnimStart(Date.now());
    setProgress(0);
  }, [data?.testRace?.id]);

  useEffect(() => {
    if (data?.race?.status !== "running") return;
    setView("live");
    setAnimStart(Date.parse(data.race.startedAt ?? data.schedule.now));
    setProgress(0);
  }, [data?.race?.id, data?.race?.status, data?.race?.startedAt, data?.schedule?.now]);

  useEffect(() => {
    if (!view || animStart === null) return;
    const duration = view === "live" ? HORSE_RACE_MS : TEST_MS;
    const tick = () => setProgress(Math.max(0, Math.min(1, (Date.now() - animStart) / duration)));
    tick();
    const i = setInterval(tick, 50);
    return () => clearInterval(i);
  }, [view, animStart]);

  if (loading || !data) return <p className="text-neutral-500">Loading…</p>;
  if (!user) return <p>Not signed in. <a className="underline" href="/login">{text.loginSignIn ?? "Sign in"}</a></p>;

  const schedule = data.schedule;
  const viewRace = view === "test" ? data.testRace : view === "live" ? data.race : null;
  const viewResults = viewRace?.results ?? [];
  const countdownTarget = schedule.bettingOpen ? schedule.raceStartsAt : schedule.bettingOpensAt;
  const phaseLabel = schedule.phase === "running"
    ? (text.horseRunning ?? "Race running")
    : schedule.bettingOpen ? (text.horseBetting ?? "Betting open") : (text.horseBetween ?? "Waiting for betting");
  let units = 0;
  try { units = parseAmount(bet); } catch { units = 0; }
  const betOk = units >= data.minBet && units <= balance && !!selected && schedule.bettingOpen && data.race?.status === "scheduled";

  async function placeBet(e: FormEvent) {
    e.preventDefault();
    if (!selected || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const out = await api<{ balance: number }>("/api/games/horses", {
        method: "POST",
        body: JSON.stringify({ horseId: selected, amount: bet, idempotencyKey: crypto.randomUUID() }),
      });
      setBalance(out.balance);
      setBet("5");
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function clearTest() {
    if (!user || user.role !== "operator" || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await api("/api/horses/admin", { method: "DELETE" });
      if (view === "test") {
        setView(null);
        setAnimStart(null);
        setProgress(0);
      }
      seenTest.current = null;
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="card space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="eyebrow">Parlamentum · Daily race</p>
            <h1 className="text-2xl font-semibold">{text.horseTitle ?? "Horse Racing"}</h1>
            <p className="mt-1 max-w-2xl text-sm text-neutral-400">{text.horseIntro ?? ""}</p>
          </div>
          <div className="stat text-right">
            <p className="stat-label">{text.horseBalance ?? "Balance"}</p>
            <p className="stat-value gold">{formatAmount(balance)}</p>
          </div>
        </div>

        <div className="horse-schedule">
          <div><p className="stat-label">{text.horseTrack ?? "Race track"}</p><p className="font-semibold">{data.track.name}</p></div>
          <div><p className="stat-label">{text.horseTraits ?? "Track conditions"}</p><p className="capitalize">{data.track.slope} · {data.track.surface} · {data.track.distance}</p></div>
          <div><p className="stat-label">Status</p><p className={schedule.bettingOpen ? "text-gold-bright" : ""}>{phaseLabel}</p></div>
          <div className="text-right"><p className="stat-label">{schedule.bettingOpen ? (text.horseRaceIn ?? "Race starts in") : (text.horseBettingOpensIn ?? "Betting opens in")}</p><p className="font-semibold tabular-nums">{countdown(countdownTarget, now)}</p></div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div>
            <p className="mb-2 text-xs uppercase tracking-widest text-neutral-500">Runners</p>
            <div className="horse-grid">
              {data.horses.map((h, i) => (
                <button
                  key={h.id}
                  type="button"
                  className={`horse-card ${selected === h.id ? "selected" : ""}`}
                  onClick={() => setSelected(h.id)}
                  disabled={!schedule.bettingOpen}
                >
                  <span className="horse-num">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-left">{h.name}</span>
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={placeBet} className="space-y-2">
            <label className="block text-xs uppercase tracking-widest text-neutral-500">Bet gold</label>
            <input value={bet} onChange={(e) => setBet(e.target.value)} inputMode="decimal" placeholder="Amount" aria-label="Bet amount" />
            <button type="submit" className="w-full" disabled={busy || !betOk}>
              {busy ? "…" : (text.horsePlaceBet ?? "Place bet")}
            </button>
            <p className="text-xs text-neutral-500">
              {text.horseMinBet ?? "Minimum bet"} {formatAmount(data.minBet)} · house takes 10% of the pool.
            </p>
            {!selected && <p className="text-xs text-amber-400">{text.horseSelectHorse ?? "Pick a horse first"}</p>}
            {err && <p className="text-sm text-red-400">{err}</p>}
          </form>
        </div>
      </section>

      {viewRace && (
        <section className="card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">{view === "test" ? (text.horseWatchTest ?? "Watch test race") : (text.horseTitle ?? "Horse Racing")}</h2>
            <div className="flex items-center gap-3 text-xs text-neutral-500">
              {view === "test" && <span className="pill">{text.horseTestBadge ?? "Test race"}</span>}
              <span>{text.horsePool ?? "Race pool"}: {formatAmount(viewRace.totalPool)}</span>
              <span>{text.horseHouseCut ?? "House cut (10%)"}: {formatAmount(viewRace.houseCut)}</span>
            </div>
          </div>
          {(() => {
            const finished = progress >= 1 && viewResults.length > 0;
            const running = progress > 0 && progress < 1;
            const lefts = data.horses.map((h, i) => runnerLeft(i, progress, viewResults, h.id));
            const leader = running ? lefts.indexOf(Math.max(...lefts)) : -1;
            const winnerId = finished ? viewResults.find((r) => r.won)?.horseId : undefined;
            return (
              <div
                className={`race-track ${running ? "is-running" : ""} ${finished ? "is-finished" : ""} ${progress === 0 ? "is-waiting" : ""}`}
                data-surface={data.track.surface}
              >
                {running && progress < 0.07 && <div className="race-banner" role="status">And they&rsquo;re off!</div>}
                {data.horses.map((h, i) => {
                  const won = h.id === winnerId;
                  return (
                    <div key={h.id} className={`race-lane ${won ? "is-winner" : ""}`}>
                      <span className="race-lane-name">
                        <span className="race-silk" style={{ background: silkColour(i) }} aria-hidden="true" />
                        {h.name}
                      </span>
                      <span className="race-lane-run">
                        <span className="race-gate" aria-hidden="true" />
                        <span
                          className={`race-runner ${i === leader ? "is-leading" : ""} ${won ? "is-winner" : ""}`}
                          style={{ ["--pos" as string]: lefts[i] / 100, ["--gait" as string]: `${0.34 + ((i * 7) % 5) * 0.02}s` }}
                          aria-label={`${i + 1}. ${h.name}`}
                        >
                          <RaceHorse index={i} />
                          <span className="race-num">{i + 1}</span>
                        </span>
                      </span>
                      {/* positions only once the race is over, so the result isn't given away mid-race */}
                      <span className="w-5 text-right text-xs tabular-nums">{finished ? `#${viewResults.find((r) => r.horseId === h.id)?.position}` : ""}</span>
                    </div>
                  );
                })}
                {finished && (
                  <div className="race-confetti" aria-hidden="true">
                    {Array.from({ length: 28 }, (_, k) => (
                      <span key={k} style={{ left: `${(k * 37) % 100}%`, animationDelay: `${(k % 7) * 0.18}s`, ["--drift" as string]: `${((k * 13) % 9) - 4}rem` }} />
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
          {progress >= 1 && viewResults.length > 0 && (
            <div className="space-y-2">
              <p className="race-winner-banner">
                <span>{text.horseWinner ?? "Winner"}</span> {viewResults.find((r) => r.won)?.horseName}
              </p>
              <ResultTable results={viewResults} />
            </div>
          )}
        </section>
      )}

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{text.horseMyBets ?? "Your bets"}</h2>
          {data.testRace && (
            <div className="flex items-center gap-2">
              {view !== "test" && (
                <button className="ghost text-xs" onClick={() => { setView("test"); setAnimStart(Date.now()); setProgress(0); }}>
                  {text.horseWatchTest ?? "Watch test race"}
                </button>
              )}
              {user?.role === "operator" && (
                <button className="ghost text-xs" onClick={clearTest} disabled={busy}>
                  {busy ? "Clearing..." : (text.horseClearTest ?? "Clear test race")}
                </button>
              )}
            </div>
          )}
        </div>
        {data.myBets.length === 0 ? (
          <p className="text-sm text-neutral-500">{text.horseNoBets ?? "No bets on this race yet."}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {data.myBets.map((b) => (
              <span key={b.id} className="pill">{b.horseName}: {formatAmount(b.amount)}</span>
            ))}
          </div>
        )}
      </section>

      <section className="card space-y-3">
        <h2 className="text-lg font-semibold">{text.horseLastRace ?? "Last race on this track"}</h2>
        {!data.lastRace ? (
          <p className="text-sm text-neutral-500">{text.horseNoLastRace ?? "No completed race on this track yet."}</p>
        ) : (
          <>
            <p className="text-sm text-neutral-400">
              {data.lastRace.raceDate} · {text.horseWinner ?? "Winner"}: {data.lastRace.winnerName} · 
              {text.horsePool ?? "Race pool"}: {formatAmount(data.lastRace.totalPool)}
            </p>
            <ResultTable results={data.lastRace.results} />
          </>
        )}
      </section>

      <HorseLeaderboard />
    </div>
  );
}
