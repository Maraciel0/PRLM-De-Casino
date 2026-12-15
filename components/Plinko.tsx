"use client";
import { useEffect, useRef, useState } from "react";
import { api, useSession } from "./Client";
import { formatAmount, parseAmount } from "@/lib/money";

type Risk = "low" | "medium" | "high";
type RiskCfg = { multipliers: number[]; maxBet: number };
type Drop = {
  id: string; bet: number; risk: Risk; path: number[]; bin: number;
  multiplierBps: number; payout: number; createdAt?: string;
};
type Config = {
  paused: string[]; minBet: number; maxWin: number; rows: number;
  risks: Record<Risk, RiskCfg>; history: Drop[];
};

const RISK_ORDER: Risk[] = ["low", "medium", "high"];

/** Multipliers are stored in basis points; show "8.1×" rather than "8.10×". */
function multiplierLabel(bps: number): string {
  const n = bps / 10_000;
  return n >= 10 ? String(Math.round(n)) : n.toFixed(1).replace(/\.0$/, "");
}

/** Turns a browser/network failure into something a player can act on. */
function readError(e: unknown): string {
  const m = (e as Error)?.message ?? "Something went wrong.";
  if (m === "Failed to fetch" || m === "Load failed" || /network|fetch/i.test(m)) {
    return "Could not reach the server. Check your connection, then retry.";
  }
  return m;
}

export default function Plinko() {
  const { text, loading, balance: sessionBalance } = useSession();
  const [cfg, setCfg] = useState<Config | null>(null);
  const [cfgErr, setCfgErr] = useState<string | null>(null);
  const [cfgLoading, setCfgLoading] = useState(true);
  const [cfgTick, setCfgTick] = useState(0);
  const [risk, setRisk] = useState<Risk>("medium");
  const [bet, setBet] = useState("");
  const [balance, setBalance] = useState(0);
  const [log, setLog] = useState<{ text: string; win: boolean }[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [ball, setBall] = useState({ x: 50, y: 2 });
  const [landedBin, setLandedBin] = useState<number | null>(null);
  const [lastDrop, setLastDrop] = useState<Drop | null>(null);
  const runId = useRef(0);
  const timers = useRef<number[]>([]);

  useEffect(() => () => {
    runId.current++;
    timers.current.forEach((t) => window.clearTimeout(t));
  }, []);

  useEffect(() => { if (!loading) setBalance(sessionBalance); }, [loading, sessionBalance]);

  useEffect(() => {
    let alive = true;
    setCfgLoading(true);
    setCfgErr(null);
    api<Config>("/api/games/plinko")
      .then((d) => {
        if (!alive) return;
        setCfg(d);
        setLog(d.history.map((h) => ({
          text: `${multiplierLabel(h.multiplierBps)}× · ${formatAmount(h.payout)} gold`,
          win: h.payout > h.bet,
        })));
      })
      .catch((e) => { if (alive) setCfgErr(readError(e)); })
      .finally(() => { if (alive) setCfgLoading(false); });
    return () => { alive = false; };
  }, [cfgTick]);

  const cfgRisk = cfg?.risks[risk];
  let betUnits = 0;
  try { betUnits = parseAmount(bet); } catch { betUnits = 0; }
  const minBet = cfg?.minBet ?? 0;
  const maxBet = cfgRisk?.maxBet ?? 0;
  const betOk = betUnits > 0 && maxBet > 0 && betUnits >= minBet && betUnits <= maxBet;

  function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const t = window.setTimeout(resolve, ms);
      timers.current.push(t);
    });
  }

  /** Walk the returned left/right path, then settle the ball in its bin. */
  async function animate(path: number[], bin: number) {
    const id = ++runId.current;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    setDropping(true);
    setLandedBin(null);
    setBall({ x: 50, y: 2 });

    if (reduce) {
      setBall({ x: ((bin + 0.5) / 13) * 100, y: 86 });
      setDropping(false);
      setLandedBin(bin);
      return;
    }

    let right = 0;
    for (let step = 0; step < path.length; step++) {
      if (id !== runId.current) return;
      right += path[step];
      const rows = step + 1;
      setBall({
        x: (0.5 + (right - rows / 2) / 13) * 100,
        y: 5 + rows * 6.6,
      });
      await sleep(100);
    }
    if (id !== runId.current) return;
    setBall({ x: ((bin + 0.5) / 13) * 100, y: 86 });
    await sleep(130);
    if (id !== runId.current) return;
    setDropping(false);
    setLandedBin(bin);
  }

  async function drop() {
    if (busy || !betOk) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ round: Drop; balance: number }>("/api/games/plinko", {
        method: "POST",
        body: JSON.stringify({ bet, risk }),
      });
      setLastDrop(r.round);
      await animate(r.round.path, r.round.bin);
      setBalance(r.balance);
      setLog((l) => [
        {
          text: `${multiplierLabel(r.round.multiplierBps)}× · ${formatAmount(r.round.payout)} gold`,
          win: r.round.payout > r.round.bet,
        },
        ...l,
      ].slice(0, 20));
    } catch (e) {
      setErr(readError(e));
    } finally {
      setBusy(false);
    }
  }

  const rows = cfg?.rows ?? 12;
  const pegs: { x: number; y: number }[] = [];
  for (let row = 0; row < rows; row++) {
    const count = row + 3;
    for (let peg = 0; peg < count; peg++) {
      pegs.push({
        x: ((peg + 1) / count) * 100,
        y: 8 + (row + 0.5) * (72 / rows),
      });
    }
  }

  const net = lastDrop ? lastDrop.payout - lastDrop.bet : 0;

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold">{text.plinkoTitle ?? "Plinko"}</h1>
            <p className="mt-1 text-sm text-neutral-400">
              {text.plinkoIntro ?? "Drop a ball through the pegs. Every row sends it left or right; the bin it lands in pays the multiplier."}
            </p>
          </div>
          <div className="stat shrink-0 text-right">
            <p className="stat-label">Balance</p>
            <p className="stat-value gold">{formatAmount(balance)}</p>
          </div>
        </div>

        <div className="plinko-tabs mt-4">
          {RISK_ORDER.map((r) => (
            <button
              key={r}
              type="button"
              className="plinko-tab"
              aria-pressed={risk === r}
              disabled={busy}
              onClick={() => { setRisk(r); setErr(null); setLandedBin(null); setLastDrop(null); }}
            >
              {text[`plinkoRisk${r[0].toUpperCase()}${r.slice(1)}`] ??
                r[0].toUpperCase() + r.slice(1)}
            </button>
          ))}
        </div>

        {cfgErr && (
          <div className="dice-alert mt-3">
            <span>{cfgErr}</span>
            <button type="button" className="ghost" disabled={cfgLoading} onClick={() => setCfgTick((t) => t + 1)}>
              {cfgLoading ? "Retrying…" : "Retry"}
            </button>
          </div>
        )}

        <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_17rem]">
          <div className="plinko-board" aria-hidden="true">
            {pegs.map((peg, i) => (
              <span key={i} className="plinko-peg" style={{ left: `${peg.x}%`, top: `${peg.y}%` }} />
            ))}
            <span className="plinko-ball" style={{ left: `${ball.x}%`, top: `${ball.y}%` }} />
            <div className="plinko-bins">
              {(cfgRisk?.multipliers ?? []).map((m, i) => (
                <span key={i} className={`plinko-bin${landedBin === i ? " is-hit" : ""}`}>
                  {multiplierLabel(m)}×
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-sm text-neutral-400">
              {text.plinkoHint ?? "Pick a risk level and a stake, then drop. The biggest multipliers sit at the edges."}
            </p>

            <label className="block">
              <span className="stat-label mb-2 block">Bet</span>
              <input
                value={bet}
                onChange={(e) => setBet(e.target.value)}
                placeholder="Bet"
                inputMode="decimal"
                disabled={busy}
              />
            </label>

            {cfgRisk && (
              <p className="text-sm text-neutral-400">
                Max bet {formatAmount(cfgRisk.maxBet)} · min {formatAmount(minBet)}
              </p>
            )}

            <button className="w-full" disabled={busy || !betOk} onClick={drop}>
              {busy || dropping ? (text.plinkoDropping ?? "Dropping…") : (text.plinkoDrop ?? "Drop")}
            </button>

            {err && <p className="text-sm text-red-400">{err}</p>}

            {lastDrop && landedBin !== null && (
              <div className={`dice-readout ${net > 0 ? "is-win" : ""}`} aria-live="polite">
                <span className="dice-readout-value">{multiplierLabel(lastDrop.multiplierBps)}×</span>
                <span className="dice-readout-note">
                  {net > 0
                    ? `WIN +${formatAmount(net)}`
                    : net === 0
                      ? "EVEN"
                      : `LOSS ${formatAmount(net)}`}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <h2 className="font-medium">{text.plinkoLastDrops ?? "Last drops"}</h2>
        <ul className="mt-2 space-y-1 text-sm text-neutral-400">
          {log.map((line, i) => (
            <li key={i} className={line.win ? "text-gold-bright" : ""}>{line.text}</li>
          ))}
          {!log.length && <li>{text.plinkoNoDrops ?? "No drops yet."}</li>}
        </ul>
      </div>
    </div>
  );
}
