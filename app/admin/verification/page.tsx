"use client";
import { useCallback, useEffect, useState } from "react";
import { api, useSession } from "@/components/Client";
import { Tag } from "@/components/Tag";

type TagKind = "verified" | "notfound" | null;
type Waiting = { userId: string; handle: string | null; code: string | null; at: string; tag: TagKind };
type Account = { id: string; handle: string | null; tag: TagKind; moderator: boolean; waiting: boolean };
type Data = {
  notice: string; defaultNotice: string;
  counts: { verified: number; notfound: number };
  requests: Waiting[]; users: Account[];
};

const when = (iso: string) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—");
const post = (body: Record<string, unknown>) => api("/api/admin/verification", { method: "POST", body: JSON.stringify(body) });

function RequestCard({ r, onDone }: { r: Waiting; onDone: () => void }) {
  const { text } = useSession();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function run(body: Record<string, unknown>) {
    setBusy(true);
    setErr(null);
    try { await post({ userId: r.userId, ...body }); onDone(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <div className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-medium">{r.handle ?? "(no username)"} {r.tag && <Tag kind={r.tag} text={text} />}</p>
        <p className="text-xs text-neutral-500">asked {when(r.at)}</p>
      </div>
      <p className="text-sm text-neutral-400">
        Open the Parlamentum profile named <span className="text-gold-bright">{r.handle}</span> and look for the code{" "}
        <span className="mono text-gold-bright">{r.code}</span>. If it is there, type what you see and press Verify.
        If there is no such username on Parlamentum, press Not found.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name shown on the profile" aria-label="Name shown on the profile" />
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code shown on the profile" aria-label="Code shown on the profile" />
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => run({ action: "verify", name, code })} disabled={busy || !name.trim() || !code.trim()}>Verify</button>
        <button className="ghost" onClick={() => run({ action: "tag", tag: "notfound" })} disabled={busy}>Not found</button>
        <button className="ghost" onClick={() => run({ action: "dismiss" })} disabled={busy}>Dismiss</button>
      </div>
      {err && <p className="text-sm text-red-400">{err}</p>}
    </div>
  );
}

export default function Page() {
  const { text } = useSession();
  const [data, setData] = useState<Data | null>(null);
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Data>(`/api/admin/verification?q=${encodeURIComponent(dq)}`)
      .then((d) => { setData(d); setNotice((n) => n ?? d.notice); setErr(null); })
      .catch((e) => setErr((e as Error).message));
  }, [dq]);

  useEffect(() => { const t = setTimeout(() => setDq(q), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => {
    load();
    const t = setInterval(load, 20_000);
    return () => clearInterval(t);
  }, [load]);

  const run = (body: Record<string, unknown>) => post(body).then(load).catch((e) => setErr((e as Error).message));

  if (!data) return <p className="text-neutral-500">{err ? "Operator access required." : "Loading…"}</p>;

  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow">Admin</p>
        <h1 className="text-2xl font-semibold">Tags and moderators</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Confirms that a player really owns the Parlamentum name on their account, and lets you appoint moderators.
          Nothing here reads the game for you: you look at the player's profile yourself.
        </p>
      </div>
      {err && <p className="text-sm text-red-400">{err}</p>}

      <div className="card space-y-3">
        <h2 className="font-medium">How the tags work</h2>
        <p className="text-sm text-neutral-400">
          An account has one of two tags, or none. <Tag kind="verified" text={text} /> means the name is confirmed.
          {" "}<Tag kind="notfound" text={text} /> means there is no such username on Parlamentum; it <strong>replaces</strong> the verified tag, and that
          player sees the notice below. You can switch an account between them in the list further down.
          {" "}{data.counts.verified} verified · {data.counts.notfound} not found.
        </p>
      </div>

      <div className="card space-y-3">
        <h2 className="font-medium">Notice shown to “Not found” accounts</h2>
        <p className="text-xs text-neutral-500">
          Players see this at the top of every page and on their Profile. The tag names themselves (Verified, Not found, Mod) can be renamed under Page text.
        </p>
        <textarea rows={3} maxLength={1000} value={notice ?? data.notice} onChange={(e) => { setNotice(e.target.value); setSaved(null); }} aria-label="Not found notice" />
        <div className="status status-blue text-sm">
          <p className="flex flex-wrap items-center gap-2"><Tag kind="notfound" text={text} /><span>{(notice ?? data.notice) || data.defaultNotice}</span></p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => post({ action: "notice", text: notice ?? data.notice }).then(() => { setSaved("Saved."); load(); }).catch((e) => setErr((e as Error).message))}>Save notice</button>
          <button className="ghost" onClick={() => post({ action: "notice", text: "" }).then(() => { setNotice(data.defaultNotice); setSaved("Original wording restored."); load(); }).catch((e) => setErr((e as Error).message))}>Restore original</button>
          {saved && <span className="text-xs text-neutral-500">{saved}</span>}
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Waiting for you ({data.requests.length})</h2>
        {data.requests.length === 0 && <p className="text-sm text-neutral-500">No one is waiting.</p>}
        {data.requests.map((r) => <RequestCard key={r.userId} r={r} onDone={load} />)}
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Accounts</h2>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by username… (newest accounts shown first)" aria-label="Search accounts" />
        <div className="card p-0">
          {data.users.length === 0 && <p className="px-4 py-6 text-center text-sm text-neutral-500">No accounts match.</p>}
          {data.users.map((u) => (
            <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line/60 px-4 py-3 last:border-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{u.handle ?? "(no username)"}</span>
                {u.moderator && <Tag kind="mod" text={text} />}
                {u.tag ? <Tag kind={u.tag} text={text} /> : <span className="text-xs text-neutral-500">no tag</span>}
                {u.waiting && <span className="pill">waiting</span>}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <select
                  className="w-auto"
                  value={u.tag ?? "none"}
                  aria-label={`Tag for ${u.handle}`}
                  onChange={(e) => void run({ action: "tag", userId: u.id, tag: e.target.value })}
                >
                  <option value="none">No tag</option>
                  <option value="verified">{text.tagVerified ?? "Verified"}</option>
                  <option value="notfound">{text.tagNotFound ?? "Not found"}</option>
                </select>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="w-auto" checked={u.moderator} onChange={(e) => void run({ action: "moderator", userId: u.id, value: e.target.checked })} />
                  Moderator
                </label>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
