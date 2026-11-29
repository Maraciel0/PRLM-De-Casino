"use client";
import { useEffect, useState } from "react";
import { api, useSession } from "./Client";
import { formatAmount } from "@/lib/money";
import {
  DISTANCES, MODIFIER_MAX, MODIFIER_MIN, MODIFIER_STEP, SLOPES, SURFACES, WEEKDAYS, WONDER_IDS,
} from "@/lib/horse-rules";

type Track = {
  id: string; name: string; weekday: number;
  slope: "hilly" | "flat";
  surface: "concrete" | "sandy" | "grassy" | "snowy";
  distance: "long" | "short";
};
type Horse = {
  id: string; trackId: string; wonderId: number; name: string;
  speed: number; hilly: number; flat: number; concrete: number; sandy: number;
  grassy: number; snowy: number; long: number; short: number;
};
type Config = { tracks: Track[]; horses: Horse[] };
type TestRow = { position: number; horseName: string; baseScore: number; wonder1: number; wonder2: number; score: number; won: boolean };
type TestResult = {
  race: { totalPool: number; winningPool: number; houseCut: number };
  results: TestRow[];
  wonderId: number;
};

const STAT_KEYS = ["hilly", "flat", "concrete", "sandy", "grassy", "snowy", "long", "short"] as const;
type StatKey = (typeof STAT_KEYS)[number];

function StatHeaders() {
  return <>{STAT_KEYS.map((k) => <span key={k} className="text-center capitalize">{k}</span>)}</>;
}

export default function HorseAdmin() {
  const { text } = useSession();
  const [config, setConfig] = useState<Config | null>(null);
  const [test, setTest] = useState<TestResult | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Config>("/api/horses/admin")
      .then(setConfig)
      .catch((e) => setMsg((e as Error).message));
  }, []);

  function updateTrack(id: string, patch: Partial<Track>) {
    setConfig((c) => c ? { ...c, tracks: c.tracks.map((t) => t.id === id ? { ...t, ...patch } : t) } : c);
  }

  function updateHorse(id: string, patch: Partial<Horse>) {
    setConfig((c) => c ? { ...c, horses: c.horses.map((h) => h.id === id ? { ...h, ...patch } : h) } : c);
  }

  async function save() {
    if (!config || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const payload = {
        tracks: config.tracks.map((t) => ({
          id: t.id, name: t.name, weekday: t.weekday,
          slope: t.slope, surface: t.surface, distance: t.distance,
        })),
        horses: config.horses.map((h) => ({
          id: h.id, trackId: h.trackId, wonderId: h.wonderId, name: h.name, speed: h.speed,
          hilly: h.hilly, flat: h.flat, concrete: h.concrete, sandy: h.sandy,
          grassy: h.grassy, snowy: h.snowy, long: h.long, short: h.short,
        })),
      };
      setConfig(await api<Config>("/api/horses/admin", { method: "PUT", body: JSON.stringify(payload) }));
      setMsg("Saved.");
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function runTest() {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      setTest(await api<TestResult>("/api/horses/admin", {
        method: "POST",
        body: JSON.stringify({ action: "test" }),
      }));
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!config) return <p className="text-neutral-500">{msg ?? "Loading…"}</p>;

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <div>
          <p className="eyebrow">Parlamentum · Operators</p>
          <h1 className="text-2xl font-semibold">{text.horseAdminTitle ?? "Horse race setup"}</h1>
          <p className="mt-1 text-sm text-neutral-400">
            {text.horseAdminIntro ?? "Seven tracks, six horses each. The number column is the hidden Wonder 2 table. Save after editing."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={save} disabled={busy}>{busy ? "…" : (text.horseSaveAll ?? "Save all")}</button>
          <button className="ghost" onClick={runTest} disabled={busy}>
            {text.horseRunTest ?? "Run test race"}
          </button>
        </div>
        <p className="text-xs text-neutral-500">{text.horseTestNote ?? "Test races are public dry runs. They pay nothing and never affect the records."}</p>
        {msg && <p className="text-sm text-amber-400">{msg}</p>}
      </section>

      <div className="space-y-3">
        {config.tracks.slice().sort((a, b) => a.weekday - b.weekday).map((track, i) => (
          <details key={track.id} className="card horse-setup" open={i === 0}>
            <summary className="cursor-pointer font-semibold text-gold-bright">
              {WEEKDAYS[track.weekday] ?? "Day"} · {track.name}
            </summary>
            <div className="horse-track-form">
              <label><span>Name</span><input value={track.name} onChange={(e) => updateTrack(track.id, { name: e.target.value })} /></label>
              <label><span>Day</span>
                <select value={track.weekday} onChange={(e) => updateTrack(track.id, { weekday: Number(e.target.value) })}>
                  {WEEKDAYS.map((day, n) => <option key={day} value={n}>{day}</option>)}
                </select>
              </label>
              <label><span>Slope</span>
                <select value={track.slope} onChange={(e) => updateTrack(track.id, { slope: e.target.value as Track["slope"] })}>
                  {SLOPES.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </label>
              <label><span>Surface</span>
                <select value={track.surface} onChange={(e) => updateTrack(track.id, { surface: e.target.value as Track["surface"] })}>
                  {SURFACES.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </label>
              <label><span>Distance</span>
                <select value={track.distance} onChange={(e) => updateTrack(track.id, { distance: e.target.value as Track["distance"] })}>
                  {DISTANCES.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </label>
            </div>
            <div className="horse-admin-scroll">
              <div className="horse-admin-row horse-admin-head">
                <span>Name</span><span>No.</span><span>Speed</span><StatHeaders />
              </div>
              {config.horses.filter((h) => h.trackId === track.id).sort((a, b) => a.wonderId - b.wonderId).map((h) => (
                <div key={h.id} className="horse-admin-row">
                  <input value={h.name} onChange={(e) => updateHorse(h.id, { name: e.target.value })} aria-label="Horse name" />
                  <select value={h.wonderId} onChange={(e) => updateHorse(h.id, { wonderId: Number(e.target.value) })} aria-label="Wonder number">
                    {WONDER_IDS.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                  <input type="number" value={h.speed} min={0} max={1000} onChange={(e) => updateHorse(h.id, { speed: Number(e.target.value) })} aria-label="Speed" />
                  {STAT_KEYS.map((k: StatKey) => (
                    <input key={k} type="number" value={h[k]}
                      min={MODIFIER_MIN} max={MODIFIER_MAX} step={MODIFIER_STEP}
                      onChange={(e) => updateHorse(h.id, { [k]: Number(e.target.value) } as Partial<Horse>)}
                      aria-label={k} />
                  ))}
                </div>
              ))}
            </div>
          </details>
        ))}
      </div>

      {test && (
        <section className="card space-y-3">
          <h2 className="text-lg font-semibold">{text.horseWatchTest ?? "Watch test race"}</h2>
          <p className="text-sm text-neutral-400">
            {text.horseTestBadge ?? "Test race - no money, no rankings"} · Wonder {test.wonderId} · 
            {text.horsePool ?? "Race pool"}: {formatAmount(test.race.totalPool)} · 
            {text.horseHouseCut ?? "House cut (10%)"}: {formatAmount(test.race.houseCut)}
          </p>
          <div className="horse-results">
            {test.results.map((r) => (
              <div key={r.horseName} className={`horse-result-row ${r.won ? "horse-winner" : ""}`}>
                <span className="tabular-nums">{r.position}</span>
                <span className="truncate">{r.horseName}</span>
                <span className="text-right tabular-nums">
                  {r.score} · base {r.baseScore} + {r.wonder1} + {r.wonder2}
                </span>
              </div>
            ))}
          </div>
          <p className="text-xs text-neutral-500">
            {text.horseAdminIntro ?? "The number column is the hidden Wonder 2 table."}
          </p>
        </section>
      )}
    </div>
  );
}
