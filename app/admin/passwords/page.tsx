"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/components/Client";

type Row = { id: string; code: string; handle: string | null; role: string; createdAt: string };

/** Password-change requests from players who can't sign in. Operators approve them here. */
export default function Page() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => api<{ rows: Row[] }>("/api/admin/password-requests")
    .then((d) => setRows(d.rows)).catch((e) => setMsg((e as Error).message)), []);
  useEffect(() => { void load(); const i = setInterval(() => void load(), 15_000); return () => clearInterval(i); }, [load]);

  async function act(r: Row, action: "approve" | "reject") {
    if (action === "approve" && !confirm(`Set ${r.handle}'s new password (request ${r.code})? Their other sessions will be signed out.`)) return;
    setBusy(r.id); setMsg(null);
    try {
      await api("/api/admin/password-requests", { method: "POST", body: JSON.stringify({ id: r.id, action }) });
      setMsg(action === "approve" ? `${r.handle} can now sign in with their new password.` : `Request ${r.code} rejected.`);
      await load();
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(null); }
  }

  if (!rows) return <p className="text-neutral-500">{msg ?? "Loading…"}</p>;

  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold">Password requests</h1>
      <p className="text-sm text-neutral-400">
        Players who can&rsquo;t sign in choose a new password and get a request code. Only approve a request once that
        player has messaged you <strong>on Parlamentum, from their own account</strong>, quoting the same code. Approving
        sets the new password and signs them out everywhere else. Requests expire after 7 days.
      </p>
      {msg && <p className="text-sm text-amber-400">{msg}</p>}
      {!rows.length && <div className="card"><p className="text-sm text-neutral-500">No pending requests.</p></div>}
      {rows.map((r) => (
        <div key={r.id} className="card flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-medium">{r.handle ?? "(no username)"}{r.role === "operator" && <span className="pill ml-2">Operator</span>}</p>
            <p className="mono mt-1 text-amber-400">code: {r.code}</p>
            <p className="text-xs text-neutral-500">requested {new Date(r.createdAt).toLocaleString()}</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => void act(r, "approve")} disabled={busy !== null}>Approve</button>
            <button className="danger" onClick={() => void act(r, "reject")} disabled={busy !== null}>Reject</button>
          </div>
        </div>
      ))}
    </div>
  );
}
