import { sql } from "drizzle-orm";
import { db } from "./db";

/**
 * Private messages between a player and the moderators.
 *
 * Each player has one private thread. Only that player and staff can read it, and nothing in it ever
 * appears in public chat. `from_staff` says which side wrote a message; `read_at` is when the OTHER side
 * opened it (so unread staff messages are the player's unread, and unread player messages are staff's).
 *
 * The table is created on first use, so no migration is needed.
 */
export type DmMessage = {
  id: string; fromStaff: boolean; sender: string | null; body: string; createdAt: string; readAt: string | null;
};
export type DmThread = { userId: string; handle: string | null; lastBody: string; lastAt: string; unread: number };

type Row = Record<string, unknown>;
const rows = (r: unknown) => r as Row[];
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? String(v) : "");

let tableReady: Promise<void> | null = null;

export function ensureDmTable(): Promise<void> {
  if (!tableReady) {
    tableReady = (async () => {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS direct_messages (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          sender_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          from_staff boolean NOT NULL,
          body text NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          read_at timestamptz
        )`);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS dm_user_idx ON direct_messages (user_id, created_at)`);
    })().catch((e) => {
      tableReady = null; // try again on the next request
      throw e;
    });
  }
  return tableReady;
}

export async function sendDm(args: { userId: string; senderId: string; fromStaff: boolean; body: string }) {
  await ensureDmTable();
  const r = rows(await db.execute(sql`
    INSERT INTO direct_messages (user_id, sender_id, from_staff, body)
    VALUES (${args.userId}, ${args.senderId}, ${args.fromStaff}, ${args.body})
    RETURNING id, created_at`));
  return { id: String(r[0].id), createdAt: iso(r[0].created_at) };
}

/** The newest `limit` messages in a thread, oldest first. */
export async function threadFor(userId: string, limit = 200): Promise<DmMessage[]> {
  await ensureDmTable();
  const r = rows(await db.execute(sql`
    SELECT d.id, d.from_staff, d.body, d.created_at, d.read_at, u.handle AS sender
    FROM direct_messages d
    LEFT JOIN users u ON u.id = d.sender_id
    WHERE d.user_id = ${userId}
    ORDER BY d.created_at DESC, d.id DESC
    LIMIT ${limit}`));
  return r.reverse().map((m) => ({
    id: String(m.id),
    fromStaff: m.from_staff === true,
    sender: (m.sender as string | null) ?? null,
    body: String(m.body),
    createdAt: iso(m.created_at),
    readAt: m.read_at ? iso(m.read_at) : null,
  }));
}

/** "player" opens their thread: staff messages become read. "staff" opens it: the player's messages become read. */
export async function markRead(userId: string, reader: "player" | "staff") {
  await ensureDmTable();
  const staffWrote = reader === "player";
  await db.execute(sql`
    UPDATE direct_messages SET read_at = now()
    WHERE user_id = ${userId} AND from_staff = ${staffWrote} AND read_at IS NULL`);
}

export async function unreadForPlayer(userId: string): Promise<number> {
  await ensureDmTable();
  const r = rows(await db.execute(sql`
    SELECT count(*)::int AS n FROM direct_messages
    WHERE user_id = ${userId} AND from_staff = true AND read_at IS NULL`));
  return Number(r[0]?.n ?? 0);
}

export async function unreadForStaff(): Promise<number> {
  await ensureDmTable();
  const r = rows(await db.execute(sql`
    SELECT count(*)::int AS n FROM direct_messages WHERE from_staff = false AND read_at IS NULL`));
  return Number(r[0]?.n ?? 0);
}

/** Every conversation, ones waiting for a staff reply first, then the most recent. */
export async function listThreads(limit = 100): Promise<DmThread[]> {
  await ensureDmTable();
  const r = rows(await db.execute(sql`
    SELECT d.user_id, u.handle,
           max(d.created_at) AS last_at,
           (SELECT body FROM direct_messages x WHERE x.user_id = d.user_id ORDER BY x.created_at DESC, x.id DESC LIMIT 1) AS last_body,
           count(*) FILTER (WHERE d.from_staff = false AND d.read_at IS NULL)::int AS unread
    FROM direct_messages d
    JOIN users u ON u.id = d.user_id
    GROUP BY d.user_id, u.handle
    ORDER BY (count(*) FILTER (WHERE d.from_staff = false AND d.read_at IS NULL)) > 0 DESC, max(d.created_at) DESC
    LIMIT ${limit}`));
  return r.map((t) => ({
    userId: String(t.user_id),
    handle: (t.handle as string | null) ?? null,
    lastBody: String(t.last_body ?? ""),
    lastAt: iso(t.last_at),
    unread: Number(t.unread ?? 0),
  }));
}
