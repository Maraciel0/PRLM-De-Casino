"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { usePathname } from "next/navigation";
import { api, useSession } from "@/components/Client";
import { Tags } from "@/components/Tag";
import type { Badge } from "@/lib/tags";

type Message = { id: string; handle: string; role: "player" | "operator"; badges?: Badge[]; body: string; createdAt: string };
type Data = { messages: Message[]; resetAt: string };

const pad = (n: number) => String(n).padStart(2, "0");
const clock = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};
const utcDay = () => new Date().toISOString().slice(0, 10);

type Room = "main" | "poker";
const ENDPOINT: Record<Room, string> = { main: "/api/chat", poker: "/api/poker/chat" };

export default function Chat() {
  const { user, loading, text } = useSession();
  // The poker table has its own chat, which exists only on the poker page.
  const onPoker = (usePathname() ?? "").startsWith("/games/poker");
  const [picked, setPicked] = useState<Room>("poker");
  const room: Room = onPoker ? picked : "main";
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const day = useRef<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const lastMessageId = useRef<string | null>(null);

  const load = useCallback(async () => {
    const today = utcDay();
    if (day.current !== null && day.current !== today) setMessages([]);
    day.current = today;
    try {
      const data = await api<Data>(ENDPOINT[room]);
      setMessages(data.messages);
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [room]);

  // Switching rooms starts from an empty list and the bottom of the new room.
  useEffect(() => { setMessages([]); lastMessageId.current = null; }, [room]);

  useEffect(() => {
    if (!open) return;
    void load();
    const i = setInterval(() => void load(), 10_000);
    return () => clearInterval(i);
  }, [open, load]);

  useEffect(() => {
    if (!open) {
      lastMessageId.current = null;
      return;
    }
    const el = list.current;
    const newest = messages[messages.length - 1];
    if (!el || !newest) return;

    // Follow new messages when the player is already at the bottom, but don't yank
    // them away from older messages they are reading. Opening the chat always starts at the bottom.
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (lastMessageId.current === null || lastMessageId.current !== newest.id || nearBottom) {
      el.scrollTop = el.scrollHeight;
    }
    lastMessageId.current = newest.id;
  }, [messages, open]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const body = draft.trim();
    if (!body || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const { message } = await api<{ message: Message }>(ENDPOINT[room], {
        method: "POST",
        body: JSON.stringify({ body }),
      });
      setMessages((m) => [...m, message].slice(-200));
      setDraft("");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) return (
    <button className="chat-fab" onClick={() => setOpen(true)} aria-label={text.chatToggle ?? "Open chat"}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12a8 8 0 0 1-8 8H7l-4 3v-6.3A8 8 0 1 1 21 12z" />
      </svg>
      <span>{text.chatToggle ?? "Chat"}</span>
    </button>
  );

  return (
    <div className="chat-shell" role="dialog" aria-label={room === "poker" ? (text.pokerChatTitle ?? "Poker table chat") : (text.chatTitle ?? "Players' chat")}>
      <div className="chat-head">
        <div className="chat-head-text">
          <p className="eyebrow">{text.chatReset ?? "Resets 00:00 UTC"}</p>
          <h2 className="text-sm font-semibold">
            {room === "poker" ? (text.pokerChatTitle ?? "Poker table chat") : (text.chatTitle ?? "Players' chat")}
          </h2>
        </div>
        {onPoker && (
          <div className="chat-tabs" role="tablist" aria-label="Chat rooms">
            <button role="tab" aria-selected={room === "poker"} className="chat-tab" onClick={() => setPicked("poker")}>Poker table</button>
            <button role="tab" aria-selected={room === "main"} className="chat-tab" onClick={() => setPicked("main")}>Everyone</button>
          </div>
        )}
        <button className="ghost px-2.5 py-1" onClick={() => setOpen(false)} aria-label="Close chat">×</button>
      </div>
      <div ref={list} className="chat-list" role="log" aria-live="polite">
        {messages.length === 0 && <p className="chat-note">{text.chatEmpty ?? "No messages yet today."}</p>}
        {messages.map((m) => (
          <div key={m.id} className="chat-line">
            <div className="chat-meta">
              <span className="chat-handle">
                {m.handle}
                <Tags badges={m.badges ?? (m.role === "operator" ? ["house"] : [])} text={text} />
              </span>
              <span className="tabular-nums">{clock(m.createdAt)}</span>
            </div>
            <div className="chat-body">{m.body}</div>
          </div>
        ))}
      </div>
      {err && <p className="px-3 py-1 text-xs text-red-400">{err}</p>}
      <form onSubmit={send} className="chat-form">
        {loading || !user ? (
          <a href="/login" className="chat-note">{text.chatSignIn ?? "Sign in to chat"}</a>
        ) : (
          <>
            <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={280}
              placeholder={text.chatPlaceholder ?? "Say something…"}
              aria-label={text.chatPlaceholder ?? "Chat message"} />
            <button disabled={busy || !draft.trim()}>{text.chatSend ?? "Send"}</button>
          </>
        )}
      </form>
    </div>
  );
}
