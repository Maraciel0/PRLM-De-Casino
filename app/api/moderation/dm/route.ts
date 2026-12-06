import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { assertCsrf } from "@/lib/auth";
import { requireStaff } from "@/lib/staff";
import { sendDm } from "@/lib/dm";
import { route, json, fail } from "@/lib/http";
import { limit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const input = z.object({ userId: z.string().uuid(), body: z.string().trim().min(1).max(1000) });

/** A moderator writes privately to one player. It appears only in that player's thread, never in public chat. */
export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  const me = await requireStaff();
  if (!limit(`modm:${me.id}`, 30, 60_000)) return fail(429, "Slow down");
  const { userId, body } = input.parse(await req.json().catch(() => ({})));
  if (userId === me.id) return fail(400, "You can't message yourself");

  const [target] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
  if (!target) return fail(404, "No such player");

  const saved = await sendDm({ userId, senderId: me.id, fromStaff: true, body });
  return json({ ok: true, id: saved.id }, 201);
});
