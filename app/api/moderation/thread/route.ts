import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireStaff, moderatorsAmong } from "@/lib/staff";
import { getBan } from "@/lib/bans";
import { tagsFor } from "@/lib/verification";
import { threadFor, markRead } from "@/lib/dm";
import { route, json, fail } from "@/lib/http";

export const dynamic = "force-dynamic";

/** One player's private thread (?userId=...). Opening it marks the player's messages as read. */
export const GET = route(async (req: Request) => {
  await requireStaff();
  const id = z.string().uuid().safeParse(new URL(req.url).searchParams.get("userId"));
  if (!id.success) return fail(400, "Pick a player first");

  const [target] = await db.select({ id: users.id, handle: users.handle, role: users.role }).from(users).where(eq(users.id, id.data)).limit(1);
  if (!target) return fail(404, "No such player");

  const [messages, tags, mods, ban] = await Promise.all([
    threadFor(target.id), tagsFor([target.id]), moderatorsAmong([target.id]), getBan(target.id),
  ]);
  await markRead(target.id, "staff");

  return json({
    user: {
      id: target.id, handle: target.handle, role: target.role,
      moderator: mods.has(target.id), tag: tags.get(target.id) ?? null,
      ban: ban ? { until: ban.until, reason: ban.reason } : null,
    },
    messages,
  });
});
