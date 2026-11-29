import { db } from "./db";
import { chatMessages, users } from "./db/schema";
import { desc, eq, gte, lt, sql } from "drizzle-orm";

export type ChatMessage = {
  id: string;
  handle: string;
  role: "player" | "operator";
  body: string;
  createdAt: Date;
};

let cleanedDay = "";
let tableReady: Promise<void> | null = null;

/**
 * Creates the chat table on first use, so chat works even if the 0002 migration was never run.
 * Safe to call on every request: it only touches the database once per server instance.
 */
export function ensureChatTable(): Promise<void> {
  if (!tableReady) {
    tableReady = (async () => {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS chat_messages (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          body text NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now()
        )`);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS chat_created_idx ON chat_messages (created_at)`);
    })().catch((e) => {
      tableReady = null; // try again on the next request
      throw e;
    });
  }
  return tableReady;
}

export function utcDayStart(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function nextUtcReset(now = new Date()) {
  return new Date(utcDayStart(now).getTime() + 86_400_000);
}

async function pruneOldMessages(now: Date) {
  const day = now.toISOString().slice(0, 10);
  if (cleanedDay === day) return;
  cleanedDay = day;
  await db.delete(chatMessages).where(lt(chatMessages.createdAt, utcDayStart(now)));
}

export async function getChatMessages() {
  await ensureChatTable();
  const now = new Date();
  try { await pruneOldMessages(now); } catch (e) { console.error("chat cleanup", e); }
  const rows = await db.select({
    id: chatMessages.id,
    body: chatMessages.body,
    createdAt: chatMessages.createdAt,
    handle: users.handle,
    role: users.role,
  }).from(chatMessages)
    .innerJoin(users, eq(users.id, chatMessages.userId))
    .where(gte(chatMessages.createdAt, utcDayStart(now)))
    .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
    .limit(200);
  // Fetch the newest 200 first so the limit is correct, then return oldest-to-newest
  // so the chat reads top-to-bottom with the latest message at the bottom.
  return {
    messages: rows.map((r) => ({ ...r, handle: r.handle ?? "Player" })).reverse() as ChatMessage[],
    resetAt: nextUtcReset(now).toISOString(),
  };
}

export async function addChatMessage(userId: string, body: string) {
  await ensureChatTable();
  const [row] = await db.insert(chatMessages).values({ userId, body })
    .returning({ id: chatMessages.id, createdAt: chatMessages.createdAt });
  return row;
}
