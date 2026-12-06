import { db } from "./db";
import { siteText } from "./db/schema";
import { eq, inArray, like } from "drizzle-orm";
import { requireUser, HttpError, type SessionUser } from "./auth";

/**
 * Moderators are ordinary player accounts that an operator has marked as moderators.
 *
 * This is stored as a switch in site_text, NOT as a database role, on purpose: the play-money rules
 * (lib/play-money.ts) treat role = 'player' as real gold and role = 'operator' as the house's play money.
 * A third role would fall into neither group and silently drop that account from the books.
 */
const MOD = "moderator:";

export async function isModerator(userId: string): Promise<boolean> {
  const rows = await db.select().from(siteText).where(eq(siteText.key, MOD + userId));
  return rows[0]?.value === "1";
}

export async function setModerator(userId: string, on: boolean) {
  if (on) {
    await db.insert(siteText).values({ key: MOD + userId, value: "1" })
      .onConflictDoUpdate({ target: siteText.key, set: { value: "1" } });
  } else {
    await db.delete(siteText).where(eq(siteText.key, MOD + userId));
  }
}

export async function moderatorsAmong(userIds: string[]): Promise<Set<string>> {
  if (!userIds.length) return new Set();
  const rows = await db.select().from(siteText).where(inArray(siteText.key, userIds.map((id) => MOD + id)));
  return new Set(rows.filter((r) => r.value === "1").map((r) => r.key.slice(MOD.length)));
}

export async function listModeratorIds(): Promise<string[]> {
  const rows = await db.select().from(siteText).where(like(siteText.key, MOD + "%"));
  return rows.filter((r) => r.value === "1").map((r) => r.key.slice(MOD.length));
}

/** Operators and moderators. Everything under /api/moderation uses this. */
export async function requireStaff(): Promise<SessionUser & { moderator: boolean }> {
  const u = await requireUser();
  if (u.role === "operator") return { ...u, moderator: false };
  if (await isModerator(u.id)) return { ...u, moderator: true };
  throw new HttpError(403, "Moderators only");
}
