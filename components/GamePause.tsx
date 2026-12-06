"use client";
import { useCallback, useEffect, useState } from "react";
import { api, useSession } from "./Client";
import { GAME_NAMES, GAME_PARTS, isPaused, pauseKey, type GameId } from "@/lib/games";

/**
 * Top of every game page. Players see a notice when the game, or part of it, is paused.
 * Operators also get switches to pause the whole game or any one part of it.
 */
export default function GamePause({ game }: { game: GameId }) {
  const { user } = useSession();
  const [paused, setPaused] = useState<string[] | null>(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const operator = user?.role === "operator";

  const load = useCallback(() => api<{ paused: string[]; all: boolean }>("/api/paused")
    .then((d) => { setPaused(d.paused); setAll(d.all); }).catch(() => {}), []);
  useEffect(() => { void load(); const i = setInterval(() => void load(), 15_000); return () => clearInterval(i); }, [load]);

  async function toggle(key: string, value: boolean) {
    setBusy(key); setErr(null);
    try { setPaused((await api<{ paused: string[] }>("/api/admin/pause", { method: "PATCH", body: JSON.stringify({ key, paused: value }) })).paused); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(null); }
  }

  if (!paused) return null;
  const parts = GAME_PARTS[game];
  const whole = isPaused(paused, game);
  const pausedParts = parts.filter((p) => paused.includes(pauseKey(game, p.id)));

  const notice = all
    ? "All tables are paused by the house."
    : whole
      ? `${GAME_NAMES[game]} is paused by the house. You can't start a new round until it reopens.`
      : pausedParts.length
        ? `Paused by the house: ${pausedParts.map((p) => p.name).join(", ")}. The rest of ${GAME_NAMES[game]} is open.`
        : null;

  return (
    <div className="space-y-2">
      {notice && <div className="game-paused" role="status"><p className="font-medium">{notice}</p></div>}
      {operator && (
        <div className="pause-panel">
          <span className="stat-label">Operator · pause</span>
          <label className="pause-switch">
            <input type="checkbox" checked={whole} disabled={busy !== null} onChange={(e) => void toggle(game, e.target.checked)} />
            <span>Whole game</span>
          </label>
          {parts.map((p) => (
            <label key={p.id} className={`pause-switch ${whole ? "muted" : ""}`}>
              <input type="checkbox" checked={whole || paused.includes(pauseKey(game, p.id))} disabled={busy !== null || whole}
                onChange={(e) => void toggle(pauseKey(game, p.id), e.target.checked)} />
              <span>{p.name}</span>
            </label>
          ))}
          <span className="text-xs text-neutral-500">Only operators see this. Rounds already under way can finish.</span>
          {err && <span className="text-xs text-red-400">{err}</span>}
        </div>
      )}
    </div>
  );
}
