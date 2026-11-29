import { db } from "./db";
import { chatMessages, users } from "./db/schema";
import { desc, eq, gte, lt } from "drizzle-orm";

export type ChatMessage = {
  id: string;
  handle: string;
  role: "player" | "operator";
  body: string;
  createdAt: Date;
};

let cleanedDay = "";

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
  return {
    messages: rows.map((r) => ({ ...r, handle: r.handle ?? "Player" })) as ChatMessage[],
    resetAt: nextUtcReset(now).toISOString(),
  };
}

export async function addChatMessage(userId: string, body: string) {
  const [row] = await db.insert(chatMessages).values({ userId, body })
    .returning({ id: chatMessages.id, createdAt: chatMessages.createdAt });
  return row;
}
