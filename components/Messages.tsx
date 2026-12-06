"use client";
import { useCallback, useEffect, useState } from "react";
import { api, useSession } from "./Client";
import ThreadView, { type DmMessage } from "./ThreadView";
import { refreshMyStatus } from "@/lib/useMyStatus";

/** A player's private conversation with the moderators. */
export default function Messages() {
  const { loading, user, text } = useSession();
  const [messages, setMessages] = useState<DmMessage[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api<{ messages: DmMessage[]; unread: number }>("/api/messages");
      setMessages(d.messages);
      setErr(null);
      if (d.unread > 0) {
        await api("/api/messages/read", { method: "POST", body: "{}" }).catch(() => undefined);
        refreshMyStatus();
      }
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void load();
    const t = setInterval(() => void load(), 15_000);
    return () => clearInterval(t);
  }, [user, load]);

  if (loading) return <p className="text-neutral-500">Loading…</p>;
  if (!user) {
    return <p>Not signed in. <a className="underline" href="/login">{text.loginSignIn ?? "Sign in"}</a></p>;
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow">Private</p>
        <h1 className="text-2xl font-semibold">{text.navMessages ?? "Messages"}</h1>
        <p className="mt-1 text-sm text-neutral-400">
          A private conversation between you and the moderators. Nobody else can see it, and it never appears in public chat.
        </p>
      </div>
      <div className="card">
        {messages === null
          ? <p className="text-neutral-500">{err ?? "Loading…"}</p>
          : (
            <ThreadView
              messages={messages}
              viewer="player"
              empty="No messages yet. If you need help, write to the moderators here."
              onSend={async (body) => {
                await api("/api/messages", { method: "POST", body: JSON.stringify({ body }) });
                await load();
              }}
            />
          )}
      </div>
    </div>
  );
}
