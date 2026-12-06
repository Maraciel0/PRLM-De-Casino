"use client";
import { useEffect, useRef, useState } from "react";

export type DmMessage = {
  id: string; fromStaff: boolean; sender: string | null; body: string; createdAt: string; readAt: string | null;
};

const time = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/**
 * A private conversation. `viewer` decides which side is "mine": a player's own messages sit on the right,
 * and for staff the moderators' messages do.
 */
export default function ThreadView({
  messages, viewer, onSend, empty,
}: {
  messages: DmMessage[];
  viewer: "player" | "staff";
  onSend: (body: string) => Promise<void>;
  empty: string;
}) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const last = messages.length ? messages[messages.length - 1].id : "";

  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [last]);

  async function send() {
    const body = draft.trim();
    if (!body || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await onSend(body);
      setDraft("");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div ref={box} className="dm-list" role="log" aria-live="polite">
        {messages.length === 0 && <p className="chat-note">{empty}</p>}
        {messages.map((m) => {
          const mine = viewer === "player" ? !m.fromStaff : m.fromStaff;
          return (
            <div key={m.id} className={`dm-msg${mine ? " mine" : ""}`}>
              <div className="dm-meta">
                <span>{m.fromStaff ? `${m.sender ?? "Moderator"} · moderator` : m.sender ?? "Player"}</span>
                <span className="tabular-nums">{time(m.createdAt)}</span>
              </div>
              <div className="dm-body">{m.body}</div>
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <textarea
          rows={2}
          maxLength={1000}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
          placeholder="Write a message… (Enter to send, Shift+Enter for a new line)"
          aria-label="Message"
        />
        <button onClick={() => void send()} disabled={busy || !draft.trim()}>{busy ? "…" : "Send"}</button>
      </div>
      {err && <p className="text-sm text-red-400">{err}</p>}
    </div>
  );
}
