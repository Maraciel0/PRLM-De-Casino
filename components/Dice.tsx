"use client";
import { useEffect, useRef, useState } from "react";
import { api, useSession } from "./Client";
import { formatAmount, parseAmount } from "@/lib/money";

type Row = { chanceBps: number; multiplierBps: number; maxBet: number };
type NumberCfg = { sides: number; chanceBps: number; multiplierBps: number; maxBet: number };
type Mode = "pick" | "range";

/** Orientation that brings each face toward the viewer (front = 1, back = 6). */
const FACE_ROT: Record<number, [number, number]> = {
  1: [0, 0],
  2: [-90, 0],
  3: [0, -90],
  4: [0, 90],
  5: [90, 0],
  6: [0, 180],
};

const PIP_LAYOUT: Record<number, number[]> = {
  1: [5],
  2: [3, 7],
  3: [3, 5, 7],
  4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9],
  6: [1, 3, 4, 6, 7, 9],
};

/** A pip layout for one die face, on a 3x3 grid. */
function Pips({ value }: { value: number }) {
  const on = new Set(PIP_LAYOUT[value] ?? []);
  return (
    <>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className="die-pip-cell">
          {on.has(i + 1) ? <span className="die-pip" /> : null}
        </span>
      ))}
    </>
  );
}

/** Picks the next rotation that is a whole number of turns ahead and lands on `base`. */
function nextAngle(current: number, base: number, turns: number): number {
  const target = (Math.floor(current / 360) + turns) * 360 + base;
  return target > current ? target : target + 360;
}

/** Multipliers are stored in basis points; show them as "5.76×". */
function asMultiplier(bps: number): string {
  return (bps / 10_000).toFixed(2);
}

/** Turns a browser/network failure into something a player can act on. */
function readError(e: unknown): string {
  const m = (e as Error)?.message ?? "Something went wrong.";
  if (m === "Failed to fetch" || m === "Load failed" || /network|fetch/i.test(m)) {
    return "Could not reach the server. Check your connection, then retry.";
  }
  return m;
}

export default function Dice() {
  const { text, loading, balance: sessionBalance } = useSession();
  const [table, setTable] = useState<Row[]>([]);
  const [numberCfg, setNumberCfg] = useState<NumberCfg | null>(null);
  const [minBet, setMinBet] = useState(0);
  const [mode, setMode] = useState<Mode>("pick");
  const [pick, setPick] = useState(6);
  const [chance, setChance] = useState(5000);
  const [dir, setDir] = useState<"under" | "over">("under");
  const [bet, setBet] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [balance, setBalance] = useState(0);
  const [cfgErr, setCfgErr] = useState<string | null>(null);
  const [cfgLoading, setCfgLoading] = useState(true);
  const [cfgTick, setCfgTick] = useState(0);

  const [face, setFace] = useState(1);
  const [dieX, setDieX] = useState(0);
  const [dieY, setDieY] = useState(0);
  const [rolling, setRolling] = useState(false);
  const [hasRolled, setHasRolled] = useState(false);
  const [lastRoll, setLastRoll] = useState<{ bps: number; won: boolean; payout: number } | null>(null);
  // Over / under: the value the meter shows while a roll spins and after it lands.
  const [shownBps, setShownBps] = useState<number | null>(null);
  const [spinning, setSpinning] = useState(false);
  const spinFrame = useRef<number | null>(null);
  useEffect(() => () => { if (spinFrame.current !== null) cancelAnimationFrame(spinFrame.current); }, []);

  useEffect(() => { if (!loading) setBalance(sessionBalance); }, [loading, sessionBalance]);

  useEffect(() => {
    let alive = true;
    const errors: string[] = [];
    setCfgLoading(true);
    setCfgErr(null);

    const loadTable = api<{ table: Row[]; minBet: number }>("/api/games/dice")
      .then((d) => { if (alive) { setTable(d.table); setMinBet(d.minBet); } })
      .catch((e) => { if (alive) errors.push(`Over / Under: ${readError(e)}`); });

    const loadNumber = api<NumberCfg>("/api/dice-number")
      .then((d) => { if (alive) setNumberCfg(d); })
      .catch((e) => {
        if (!alive) return;
        const message = readError(e);
        errors.push(message === "Not found"
          ? "Pick a number: endpoint not deployed yet"
          : `Pick a number: ${message}`);
      });

    Promise.all([loadTable, loadNumber]).finally(() => {
      if (!alive) return;
      if (errors.length) setCfgErr(errors.join(" · "));
      setCfgLoading(false);
    });
    return () => { alive = false; };
  }, [cfgTick]);

  const row = table.find((r) => r.chanceBps === chance);
  let betUnits = 0;
  try { betUnits = parseAmount(bet); } catch { betUnits = 0; }
  const maxBet = mode === "pick" ? numberCfg?.maxBet ?? 0 : row?.maxBet ?? 0;
  const betOk = betUnits > 0 && maxBet > 0 && betUnits <= maxBet;

  /** Spin the die and settle on `value`, then run `done`. */
  function land(value: number, done: () => void) {
    const rot = FACE_ROT[value] ?? [0, 0];
    setFace(value);
    setHasRolled(true);
    setDieX((cur) => nextAngle(cur, rot[0], 3));
    setDieY((cur) => nextAngle(cur, rot[1], 4));
    setRolling(true);
    window.setTimeout(() => {
      setRolling(false);
      done();
    }, 1150);
  }

  /** Sweep the over/under marker and flicker the number, then settle on `target` and run `done`. */
  function spinTo(target: number, done: () => void) {
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const duration = reduce ? 0 : 1500;
    const from = shownBps ?? 5000;
    const start = performance.now();
    setSpinning(true);
    const frame = (now: number) => {
      const t = duration ? Math.min(1, (now - start) / duration) : 1;
      if (t < 1) {
        const eased = 1 - Math.pow(1 - t, 3);
        const settle = Math.pow(1 - t, 2);
        const sweep = Math.sin(t * 26) * 3200 * settle;
        const value = from + (target - from) * eased + sweep + (Math.random() - 0.5) * 900 * settle;
        setShownBps(Math.max(0, Math.min(9999, Math.round(value))));
        spinFrame.current = requestAnimationFrame(frame);
      } else {
        spinFrame.current = null;
        setShownBps(target);
        setSpinning(false);
        done();
      }
    };
    spinFrame.current = requestAnimationFrame(frame);
  }

  async function roll() {
    if (busy || !betOk) return;
    setBusy(true);
    setErr(null);
    try {
      if (mode === "pick") {
        const chosen = pick;
        const r = await api<{ round: { number: number; won: boolean; payout: number }; balance: number }>(
          "/api/dice-number",
          {
            method: "POST",
            body: JSON.stringify({ bet, pick: chosen, idempotencyKey: crypto.randomUUID() }),
          },
        );
        setBalance(r.balance);
        land(r.round.number, () => {
          setLog((l) =>
            [
              `Die ${r.round.number}${r.round.won ? ` — picked ${chosen}` : ""} · ${
                r.round.won ? `WIN +${formatAmount(r.round.payout)}` : "LOSS"
              }`,
              ...l,
            ].slice(0, 20),
          );
          setBusy(false);
        });
      } else {
        const r = await api<{ round: { rollBps: number; won: boolean; payout: number }; balance: number }>(
          "/api/games/dice/roll",
          {
            method: "POST",
            body: JSON.stringify({ bet, chanceBps: chance, direction: dir, idempotencyKey: crypto.randomUUID() }),
          },
        );
        // Reveal the result, the log line and the new balance only once the number has landed.
        spinTo(r.round.rollBps, () => {
          setBalance(r.balance);
          setLastRoll({ bps: r.round.rollBps, won: r.round.won, payout: r.round.payout });
          setLog((l) =>
            [
              `${(r.round.rollBps / 100).toFixed(2)} — ${r.round.won ? `WIN +${formatAmount(r.round.payout)}` : "LOSS"}`,
              ...l,
            ].slice(0, 20),
          );
          setBusy(false);
        });
      }
    } catch (e) {
      setErr(readError(e));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-lg font-semibold">{text.diceTitle ?? "Dice"}</h1>
          <div className="stat text-right">
            <p className="stat-label">Balance</p>
            <p className="stat-value gold">{formatAmount(balance)}</p>
          </div>
        </div>

        <div className="dice-tabs mt-4">
          <button
            type="button"
            className="dice-tab"
            aria-pressed={mode === "pick"}
            onClick={() => { setMode("pick"); setErr(null); }}
          >
            {text.diceModePick ?? "Pick a number"}
          </button>
          <button
            type="button"
            className="dice-tab"
            aria-pressed={mode === "range"}
            onClick={() => { setMode("range"); setErr(null); }}
          >
            {text.diceModeRange ?? "Over / Under"}
          </button>
        </div>

        {cfgErr && (
          <div className="dice-alert mt-3">
            <span>{cfgErr}</span>
            <button type="button" className="ghost" disabled={cfgLoading} onClick={() => setCfgTick((t) => t + 1)}>
              {cfgLoading ? "Retrying…" : "Retry"}
            </button>
          </div>
        )}

        {mode === "pick" ? (
          <div className="mt-5 grid items-center gap-6 sm:grid-cols-[auto_1fr]">
            <div className="die-tray flex flex-col items-center gap-3">
              <div className="die-scene" aria-hidden="true">
                <div
                  className="die-cube"
                  style={{
                    transform: `rotateX(${dieX}deg) rotateY(${dieY}deg)`,
                    transition: rolling ? "transform 1.1s cubic-bezier(.18,.72,.16,1)" : "transform .45s ease",
                  }}
                >
                  {[1, 2, 3, 4, 5, 6].map((f) => (
                    <div key={f} className="die-face" data-face={f}>
                      <Pips value={f} />
                    </div>
                  ))}
                </div>
                <div className="die-shadow" />
              </div>
              <p className="text-sm text-neutral-400" aria-live="polite">
                {rolling
                  ? (text.diceRolling ?? "Rolling…")
                  : hasRolled
                    ? `${text.diceResult ?? "Result"}: ${face}`
                    : (text.dicePickPrompt ?? "Pick a face and roll")}
              </p>
            </div>

            <div className="space-y-3">
              <p className="text-sm text-neutral-400">
                {text.dicePickHint ?? "Choose the face the die lands on. A correct pick pays when the die matches."}
              </p>

              <div>
                <p className="stat-label mb-2">{text.dicePickLabel ?? "Pick a face"}</p>
                <div className="dice-picks">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className="die-pick"
                      aria-pressed={pick === n}
                      aria-label={`Pick ${n}`}
                      disabled={busy}
                      onClick={() => setPick(n)}
                    >
                      <Pips value={n} />
                    </button>
                  ))}
                </div>
              </div>

              <input
                value={bet}
                onChange={(e) => setBet(e.target.value)}
                placeholder="Bet"
                inputMode="decimal"
              />

              {numberCfg && (
                <p className="text-sm text-neutral-400">
                  Pays <strong>{asMultiplier(numberCfg.multiplierBps)}×</strong> · max bet{" "}
                  {formatAmount(numberCfg.maxBet)} · min {formatAmount(minBet)}
                </p>
              )}

              <button disabled={busy || !betOk} onClick={roll}>
                {busy ? (text.diceRolling ?? "Rolling…") : (text.diceRoll ?? "Roll")}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              <select value={chance} onChange={(e) => setChance(Number(e.target.value))} disabled={!table.length}>
                {!table.length && (
                  <option value={chance}>{cfgLoading ? "Loading…" : "Table unavailable"}</option>
                )}
                {table.map((r) => (
                  <option key={r.chanceBps} value={r.chanceBps}>
                    {(r.chanceBps / 100).toFixed(2)}% win
                  </option>
                ))}
              </select>
              <select value={dir} onChange={(e) => setDir(e.target.value as "under" | "over")}>
                <option value="under">{text.diceUnder ?? "Roll under"}</option>
                <option value="over">{text.diceOver ?? "Roll over"}</option>
              </select>
              <input value={bet} onChange={(e) => setBet(e.target.value)} placeholder="Bet" inputMode="decimal" />
            </div>
            <p className="mt-2 text-sm text-neutral-400">
              {text.diceRangeHint ?? "Roll under or over a target. The number shown is the roll from 0.00 to 99.99."}
            </p>
            {(() => {
              // Winning zone on a 0-100 scale: under X is [0, X), over is [100 - X, 100).
              const zoneLeft = dir === "under" ? 0 : (10_000 - chance) / 100;
              const zoneWidth = chance / 100;
              const outcome = spinning || !lastRoll ? "" : lastRoll.won ? "is-win" : "is-loss";
              return (
                <div className={`range-meter ${spinning ? "is-spinning" : ""} ${outcome}`} aria-hidden="true">
                  <div className="range-track">
                    <div className="range-zone" style={{ left: `${zoneLeft}%`, width: `${zoneWidth}%` }} />
                    <div className="range-threshold" style={{ left: `${dir === "under" ? zoneWidth : zoneLeft}%` }}>
                      <span>{dir === "under" ? "<" : "≥"} {(dir === "under" ? zoneWidth : zoneLeft).toFixed(2)}</span>
                    </div>
                    {shownBps !== null && (
                      <div className="range-marker" style={{ left: `${shownBps / 100}%` }}>
                        <span className="range-marker-value">{(shownBps / 100).toFixed(2)}</span>
                      </div>
                    )}
                  </div>
                  <div className="range-scale"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div>
                </div>
              );
            })()}
            {(lastRoll || spinning) && (
              <div className={`dice-readout ${!spinning && lastRoll?.won ? "is-win" : ""}`} aria-live="polite">
                {/* the flickering number is hidden from screen readers; they hear "Rolling…" and then the result */}
                <span className="dice-readout-value" aria-hidden={spinning}>
                  {((spinning ? shownBps ?? 0 : lastRoll?.bps ?? 0) / 100).toFixed(2)}
                </span>
                <span className="dice-readout-note">
                  {spinning ? (text.diceRolling ?? "Rolling…") : lastRoll?.won ? `WIN +${formatAmount(lastRoll.payout)}` : "LOSS"}
                </span>
              </div>
            )}
            {row && (
              <p className="mt-3 text-sm text-neutral-400">
                Pays <strong>{asMultiplier(row.multiplierBps)}×</strong> · max bet {formatAmount(row.maxBet)} · min{" "}
                {formatAmount(minBet)}
              </p>
            )}
            <button className="mt-3" disabled={busy || !betOk} onClick={roll}>
              {busy ? (text.diceRolling ?? "Rolling…") : (text.diceRoll ?? "Roll")}
            </button>
          </>
        )}

        {err && <p className="mt-2 text-sm text-red-400">{err}</p>}
      </div>

      <div className="card">
        <h2 className="font-medium">{text.diceLastRolls ?? "Last rolls"}</h2>
        <ul className="mt-2 space-y-1 text-sm text-neutral-400">
          {log.map((l, i) => (
            <li key={i} className={l.includes("WIN") ? "text-gold-bright" : ""}>{l}</li>
          ))}
          {!log.length && <li>{text.diceNoRolls ?? "No rolls yet."}</li>}
        </ul>
      </div>
    </div>
  );
}
