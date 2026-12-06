import { db } from "./db";
import { siteText } from "./db/schema";
import { eq, inArray, like } from "drizzle-orm";

/**
 * Whether an account really belongs to the Parlamentum player it names.
 *
 * Nothing here talks to the game. A player puts their verification code in their own Parlamentum profile
 * (only the account owner can edit it) and an operator looks at that profile and decides:
 *   "verified"  the profile exists and shows the code
 *   "notfound"  there is no such username on Parlamentum  (the blue tag; it REPLACES the verified tag)
 * An account holds exactly one of the two. Records live in the existing site_text table under "verified:" /
 * "verify-request:" keys, so no migration is needed and getSiteText() never exposes them.
 */
const VERIFIED = "verified:";
const REQUEST = "verify-request:";

export type Tag = "verified" | "notfound";
export type VerificationStatus = Tag | "pending" | "unverified";
export type TagRecord = { at: string; by: string; name: string; kind?: Tag };

const kindOf = (r: TagRecord): Tag => (r.kind === "notfound" ? "notfound" : "verified");

function parse<T>(raw: string): T | null {
  try { return JSON.parse(raw) as T; } catch { return null; }
}

async function upsert(key: string, value: string) {
  await db.insert(siteText).values({ key, value }).onConflictDoUpdate({ target: siteText.key, set: { value } });
}

/**
 * Errors are deliberately not swallowed, so an unreadable record never reads as "verified".
 */
export async function getVerification(userId: string): Promise<{ status: VerificationStatus; pending: boolean; record?: TagRecord }> {
  const rows = await db.select().from(siteText).where(inArray(siteText.key, [VERIFIED + userId, REQUEST + userId]));
  const pending = rows.some((r) => r.key === REQUEST + userId);
  const row = rows.find((r) => r.key === VERIFIED + userId);
  const record = row ? parse<TagRecord>(row.value) : null;
  if (record) return { status: kindOf(record), pending, record };
  return { status: pending ? "pending" : "unverified", pending };
}

export async function requestVerification(userId: string) {
  await upsert(REQUEST + userId, JSON.stringify({ at: new Date().toISOString() }));
}

/** Gives the account the verified or the not-found tag, replacing whichever it had. Clears any pending request. */
export async function setTag(userId: string, operatorId: string, tag: Tag, name: string) {
  const record: TagRecord = { at: new Date().toISOString(), by: operatorId, name, kind: tag };
  await upsert(VERIFIED + userId, JSON.stringify(record));
  await db.delete(siteText).where(eq(siteText.key, REQUEST + userId));
}

/** Removes the tag entirely (back to "unverified"). */
export async function clearTag(userId: string) {
  await db.delete(siteText).where(inArray(siteText.key, [VERIFIED + userId, REQUEST + userId]));
}

export async function dismissRequest(userId: string) {
  await db.delete(siteText).where(eq(siteText.key, REQUEST + userId));
}

export async function listRequests(): Promise<{ userId: string; at: string }[]> {
  const rows = await db.select().from(siteText).where(like(siteText.key, REQUEST + "%"));
  return rows
    .map((r) => ({ userId: r.key.slice(REQUEST.length), at: parse<{ at: string }>(r.value)?.at ?? "" }))
    .sort((a, b) => a.at.localeCompare(b.at)); // oldest first: they've waited longest
}

/** Every tagged account. Only for the operator's admin page. */
export async function listTags(): Promise<Map<string, { kind: Tag; at: string; by: string }>> {
  const rows = await db.select().from(siteText).where(like(siteText.key, VERIFIED + "%"));
  const out = new Map<string, { kind: Tag; at: string; by: string }>();
  for (const r of rows) {
    const record = parse<TagRecord>(r.value);
    if (record) out.set(r.key.slice(VERIFIED.length), { kind: kindOf(record), at: record.at, by: record.by });
  }
  return out;
}

/** Tags for a known set of accounts (chat, lists). One query regardless of how many ids. */
export async function tagsFor(userIds: string[]): Promise<Map<string, Tag>> {
  const out = new Map<string, Tag>();
  if (!userIds.length) return out;
  const rows = await db.select().from(siteText).where(inArray(siteText.key, userIds.map((id) => VERIFIED + id)));
  for (const r of rows) {
    const record = parse<TagRecord>(r.value);
    if (record) out.set(r.key.slice(VERIFIED.length), kindOf(record));
  }
  return out;
}

/** The operator types what they saw in the game; both must match this account before it is verified. */
export const sameName = (handle: string, seen: string) =>
  handle.trim().length > 0 && seen.trim().toLowerCase() === handle.trim().toLowerCase();

const tidy = (s: string) => s.replace(/\s+/g, "").toUpperCase();
export const sameCode = (code: string | null | undefined, seen: string) =>
  !!code && tidy(code).length > 0 && tidy(seen) === tidy(code);
