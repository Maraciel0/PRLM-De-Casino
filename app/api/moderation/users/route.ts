import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { desc, ilike } from "drizzle-orm";
import { requireStaff, moderatorsAmong } from "@/lib/staff";
import { listActiveBans } from "@/lib/bans";
import { tagsFor } from "@/lib/verification";
import { route, json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Find a player by name. Deliberately returns no balances, passwords, seeds or codes. */
export const GET = route(async (req: Request) => {
  await requireStaff();
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 40).replace(/[%_\\]/g, "");
  if (q.length < 1) return json({ users: [] });

  const rows = await db.select({ id: users.id, handle: users.handle, role: users.role })
    .from(users).where(ilike(users.handle, `%${q}%`)).orderBy(desc(users.createdAt)).limit(20);
  const ids = rows.map((r) => r.id);
  const [tags, mods, bans] = await Promise.all([tagsFor(ids), moderatorsAmong(ids), listActiveBans()]);
  const banned = new Map(bans.map((b) => [b.userId, b.ban]));

  return json({
    users: rows.map((r) => ({
      id: r.id, handle: r.handle, role: r.role,
      moderator: mods.has(r.id), tag: tags.get(r.id) ?? null,
      ban: banned.has(r.id) ? { until: banned.get(r.id)!.until, reason: banned.get(r.id)!.reason } : null,
    })),
  });
});
