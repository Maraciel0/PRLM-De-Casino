import { db } from "./db";
import { siteText } from "./db/schema";
import { eq, like } from "drizzle-orm";

/**
 * Temporary bans. A ban stops a player playing, chatting and depositing until it runs out.
 * It never blocks signing in, reading the site, messaging the moderators, or WITHDRAWING: nobody's gold is
 * ever held hostage by a ban. Stored in site_text as "ban:<userId>", so no migration is needed.
 */
const PREFIX = "ban:";

export type Ban = { until: string; reason: string; by: string | null; at: string };

export const BAN_PRESETS_HOURS = [1, 6, 24, 72, 168, 720] as const;
export const MAX_BAN_HOURS = 24 * 365;

function parse(raw: string): Ban | null {
  try {
    const b = JSON.parse(raw) as Ban;
    return b && typeof b.until === "string" ? b : null;
  } catch {
    return null;
  }
}

/** A ban that has run out counts as no ban at all. */
export function activeBan(ban: Ban | null, now = new Date()): Ban | null {
  if (!ban) return null;
  const until = new Date(ban.until).getTime();
  return Number.isFinite(until) && until > now.getTime() ? ban : null;
}

export const banUntil = (hours: number, now = new Date()) => new Date(now.getTime() + hours * 3_600_000);

const fmt = (iso: string) => new Date(iso).toISOString().slice(0, 16).replace("T", " ") + " UTC";

export function banMessage(ban: Ban): string {
  return `You are banned from playing, chatting and depositing until ${fmt(ban.until)}.` +
    (ban.reason ? ` Reason: ${ban.reason}` : "") +
    " You can still withdraw and message the moderators.";
}

export async function getBan(userId: string): Promise<Ban | null> {
  const rows = await db.select().from(siteText).where(eq(siteText.key, PREFIX + userId));
  return rows[0] ? activeBan(parse(rows[0].value)) : null;
}

export async function banUser(userId: string, hours: number, reason: string, by: string | null): Promise<Ban> {
  const ban: Ban = { until: banUntil(hours).toISOString(), reason: reason.trim(), by, at: new Date().toISOString() };
  await db.insert(siteText).values({ key: PREFIX + userId, value: JSON.stringify(ban) })
    .onConflictDoUpdate({ target: siteText.key, set: { value: JSON.stringify(ban) } });
  return ban;
}

export async function unbanUser(userId: string) {
  await db.delete(siteText).where(eq(siteText.key, PREFIX + userId));
}

/** Bans still running, soonest to end first. */
export async function listActiveBans(): Promise<{ userId: string; ban: Ban }[]> {
  const rows = await db.select().from(siteText).where(like(siteText.key, PREFIX + "%"));
  const now = new Date();
  return rows
    .map((r) => ({ userId: r.key.slice(PREFIX.length), ban: activeBan(parse(r.value), now) }))
    .filter((r): r is { userId: string; ban: Ban } => r.ban !== null)
    .sort((a, b) => a.ban.until.localeCompare(b.ban.until));
}
