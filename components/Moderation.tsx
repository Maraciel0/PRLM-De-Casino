"use client";
import { useCallback, useEffect, useState } from "react";
import { api, useSession } from "./Client";
import ThreadView, { type DmMessage } from "./ThreadView";
import { Tag } from "./Tag";
import { refreshMyStatus, useMyStatus } from "@/lib/useMyStatus";

type Person = {
  id: string; handle: string | null; role: string; moderator: boolean;
  tag: "verified" | "notfound" | null; ban: { until: string; reason: string } | null;
};
type Thread = { userId: string; handle: string | null; lastBody: string; lastAt: string; unread: number };
type ActiveBan = { userId: string; handle: string | null; until: string; reason: string; by: string | null };

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const DURATIONS: [number, string][] = [[1, "1 hour"], [6, "6 hours"], [24, "1 day"], [72, "3 days"], [168, "7 days"], [720, "30 days"]];

function Who({ p, text }: { p: Person; text: Record<string, string> }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="font-medium">{p.handle ?? "(no username)"}</span>
      {p.moderator && <Tag kind="mod" text={text} />}
      {p.tag && <Tag kind={p.tag} text={text} />}
      {p.ban && <span className="tag tag-ban">Banned</span>}
    </span>
  );
}

/** Moderators and operators: private messages and temporary bans. */
export default function Moderation() {
  const { loading, text } = useSession();
  const status = useMyStatus();
  const staff = status?.staff === true;

  const [threads, setThreads] = useState<Thread[]>([]);
  const [bans, setBans] = useState<ActiveBan[]>([]);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Person[]>([]);
  const [open, setOpen] = useState<Person | null>(null);
  const [messages, setMessages] = useState<DmMessage[]>([]);
  const [hours, setHours] = useState(24);
  const [custom, setCustom] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const loadLists = useCallback(async () => {
    try {
      const [t, b] = await Promise.all([
        api<{ threads: Thread[] }>("/api/moderation/threads"),
        api<{ bans: ActiveBan[] }>("/api/moderation/ban"),
      ]);
      setThreads(t.threads);
      setBans(b.bans);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  const openUser = useCallback(async (id: string) => {
    try {
      const d = await api<{ user: Person; messages: DmMessage[] }>(`/api/moderation/thread?userId=${id}`);
      setOpen(d.user);
      setMessages(d.messages);
      setErr(null);
      refreshMyStatus();
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (!staff) return;
    void loadLists();
    const t = setInterval(() => void loadLists(), 20_000);
    return () => clearInterval(t);
  }, [staff, loadLists]);

  // Keep the open conversation fresh while a moderator is reading it.
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => void openUser(open.id), 15_000);
    return () => clearInterval(t);
  }, [open, openUser]);

  // Debounced search by name.
  useEffect(() => {
    if (!staff) return;
    const term = q.trim();
    if (!term) { setFound([]); return; }
    const t = setTimeout(() => {
      api<{ users: Person[] }>(`/api/moderation/users?q=${encodeURIComponent(term)}`)
        .then((d) => setFound(d.users)).catch((e) => setErr((e as Error).message));
    }, 250);
    return () => clearTimeout(t);
  }, [q, staff]);

  async function send(body: string) {
    if (!open) return;
    await api("/api/moderation/dm", { method: "POST", body: JSON.stringify({ userId: open.id, body }) });
    await openUser(open.id);
    void loadLists();
  }

  async function act(body: Record<string, unknown>) {
    if (!open) return;
    setBusy(true);
    setErr(null);
    try {
      await api("/api/moderation/ban", { method: "POST", body: JSON.stringify({ userId: open.id, ...body }) });
      setReason("");
      await openUser(open.id);
      await loadLists();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (loading || !status) return <p className="text-neutral-500">Loading…</p>;
  if (!staff) return <p className="text-neutral-400">This page is for moderators.</p>;

  const banHours = custom.trim() ? Math.floor(Number(custom)) : hours;
  const banOk = Number.isFinite(banHours) && banHours >= 1 && banHours <= 8760;

  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow">Staff</p>
        <h1 className="text-2xl font-semibold">{text.navModeration ?? "Moderation"}</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Private messages and temporary bans. A message here is seen only by that player. It never appears in public chat.
        </p>
      </div>
      {err && <p className="text-sm text-red-400">{err}</p>}

      <div className="grid gap-4 md:grid-cols-[18rem_1fr]">
        <div className="space-y-3">
          <div className="card space-y-2">
            <h2 className="font-medium">Find a player</h2>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Start typing a name…" aria-label="Find a player" />
            <div className="space-y-1">
              {found.map((p) => (
                <button key={p.id} className="ghost mod-row" onClick={() => void openUser(p.id)}>
                  <Who p={p} text={text} />
                </button>
              ))}
              {q.trim() && found.length === 0 && <p className="text-xs text-neutral-500">No one by that name.</p>}
            </div>
          </div>

          <div className="card space-y-2">
            <h2 className="font-medium">Inbox ({threads.length})</h2>
            {threads.length === 0 && <p className="text-xs text-neutral-500">No conversations yet.</p>}
            {threads.map((t) => (
              <button key={t.userId} className={`ghost mod-row ${open?.id === t.userId ? "on" : ""}`} onClick={() => void openUser(t.userId)}>
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="truncate font-medium">{t.handle ?? "(no username)"}</span>
                  {t.unread > 0 && <span className="tag tag-house">{t.unread} new</span>}
                </span>
                <span className="block w-full truncate text-xs text-neutral-500">{t.lastBody}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {!open ? (
            <div className="card"><p className="text-sm text-neutral-500">Pick a player from the inbox, or search for one, to message or ban them.</p></div>
          ) : (
            <>
              <div className="card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Who p={open} text={text} />
                  {open.ban && <span className="text-xs text-neutral-500">banned until {when(open.ban.until)}</span>}
                </div>
                <ThreadView messages={messages} viewer="staff" empty="No messages with this player yet." onSend={send} />
              </div>

              {open.role !== "operator" && (
                <div className="card space-y-3">
                  <h2 className="font-medium">{open.ban ? "Ban" : "Temporary ban"}</h2>
                  {open.ban ? (
                    <>
                      <p className="text-sm text-neutral-400">
                        Banned until {when(open.ban.until)}{open.ban.reason ? `. Reason: ${open.ban.reason}` : "."}
                      </p>
                      <button className="ghost" onClick={() => void act({ action: "unban" })} disabled={busy}>Lift the ban now</button>
                    </>
                  ) : (
                    <>
                      <p className="text-sm text-neutral-400">
                        They can't play, chat or deposit until it ends. They can still withdraw and message you. They'll be told privately.
                      </p>
                      <div className="grid gap-2 sm:grid-cols-[auto_1fr]">
                        <select value={custom ? "custom" : String(hours)} onChange={(e) => { setCustom(""); setHours(Number(e.target.value)); }} aria-label="Length" disabled={!!custom}>
                          {DURATIONS.map(([h, l]) => <option key={h} value={h}>{l}</option>)}
                        </select>
                        <input value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^0-9]/g, ""))} placeholder="…or a number of hours (1 to 8760)" inputMode="numeric" aria-label="Custom hours" />
                      </div>
                      <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Reason (shown to the player)" aria-label="Reason" />
                      <button className="danger" onClick={() => void act({ action: "ban", hours: banHours, reason })} disabled={busy || !banOk}>
                        Ban for {banOk ? (custom ? `${banHours} hour${banHours === 1 ? "" : "s"}` : DURATIONS.find(([h]) => h === hours)?.[1]) : "…"}
                      </button>
                    </>
                  )}
                </div>
              )}
            </>
          )}

          <div className="card space-y-2">
            <h2 className="font-medium">Active bans ({bans.length})</h2>
            {bans.length === 0 && <p className="text-xs text-neutral-500">No one is banned.</p>}
            {bans.map((b) => (
              <div key={b.userId} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span><span className="font-medium">{b.handle ?? "(no username)"}</span> <span className="text-neutral-500">until {when(b.until)}{b.reason ? ` · ${b.reason}` : ""}</span></span>
                <button className="ghost px-2.5 py-1" onClick={() => void api("/api/moderation/ban", { method: "POST", body: JSON.stringify({ action: "unban", userId: b.userId }) }).then(loadLists).catch((e) => setErr((e as Error).message))}>Lift</button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
