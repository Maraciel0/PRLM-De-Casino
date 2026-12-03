import { db } from "@/lib/db";
import { users, audit } from "@/lib/db/schema";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { assertCsrf } from "@/lib/auth";
import { requireStaff, isModerator } from "@/lib/staff";
import { banUser, unbanUser, listActiveBans, banMessage, MAX_BAN_HOURS, BAN_PRESETS_HOURS } from "@/lib/bans";
import { sendDm } from "@/lib/dm";
import { route, json, fail } from "@/lib/http";
import { limit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  await requireStaff();
  const bans = await listActiveBans();
  const people = bans.length
    ? await db.select({ id: users.id, handle: users.handle }).from(users).where(inArray(users.id, bans.map((b) => b.userId)))
    : [];
  const names = new Map(people.map((p) => [p.id, p.handle]));
  return json({
    presets: BAN_PRESETS_HOURS,
    bans: bans.map((b) => ({ userId: b.userId, handle: names.get(b.userId) ?? null, ...b.ban })),
  });
});

const input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("ban"), userId: z.string().uuid(),
    hours: z.number().int().min(1).max(MAX_BAN_HOURS), reason: z.string().trim().max(300).default(""),
  }),
  z.object({ action: z.literal("unban"), userId: z.string().uuid() }),
]);

/**
 * Moderators can ban ordinary players. Only operators can ban a moderator, and nobody can ban an operator
 * or themselves. Every ban and unban is written to the audit log.
 */
export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  const me = await requireStaff();
  if (!limit(`ban:${me.id}`, 20, 60_000)) return fail(429, "Slow down");
  const body = input.parse(await req.json().catch(() => ({})));

  if (body.userId === me.id) return fail(400, "You can't do that to yourself");
  const [target] = await db.select({ id: users.id, handle: users.handle, role: users.role }).from(users).where(eq(users.id, body.userId)).limit(1);
  if (!target) return fail(404, "No such player");
  if (target.role === "operator") return fail(403, "Operators can't be banned");
  if (me.role !== "operator" && (await isModerator(target.id))) return fail(403, "Only an operator can ban a moderator");

  if (body.action === "unban") {
    await unbanUser(target.id);
    await db.insert(audit).values({ operatorId: me.id, action: "ban.lift", target: target.id, detail: { handle: target.handle } });
    return json({ ok: true });
  }

  const ban = await banUser(target.id, body.hours, body.reason, me.handle);
  await db.insert(audit).values({
    operatorId: me.id, action: "ban.add", target: target.id,
    detail: { handle: target.handle, hours: body.hours, reason: body.reason, until: ban.until },
  });
  // Tell them privately, in their own thread, so they know why and how to ask about it.
  await sendDm({ userId: target.id, senderId: me.id, fromStaff: true, body: banMessage(ban) }).catch(() => undefined);
  return json({ ok: true, until: ban.until });
});
