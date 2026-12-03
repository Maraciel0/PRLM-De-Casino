import { moderatorsAmong } from "./staff";
import { tagsFor, type Tag } from "./verification";

/** The little pills shown next to a name. */
export type Badge = "house" | "mod" | "verified" | "notfound";

/**
 * Operators are always "house" and never carry a verified / not-found tag (they run the casino).
 * Moderators get "mod". The verified and not-found tags are mutually exclusive: one account has at most one.
 */
export function badgesFor(role: string, moderator: boolean, tag?: Tag): Badge[] {
  const out: Badge[] = [];
  if (role === "operator") out.push("house");
  else {
    if (moderator) out.push("mod");
    if (tag) out.push(tag);
  }
  return out;
}

export async function badgesForUsers(users: { id: string; role: string }[]): Promise<Map<string, Badge[]>> {
  const ids = [...new Set(users.map((u) => u.id))];
  const [tags, mods] = await Promise.all([tagsFor(ids), moderatorsAmong(ids)]);
  return new Map(users.map((u) => [u.id, badgesFor(u.role, mods.has(u.id), tags.get(u.id))]));
}
