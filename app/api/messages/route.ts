import { z } from "zod";
import { requireUser, assertCsrf } from "@/lib/auth";
import { sendDm, threadFor, unreadForPlayer } from "@/lib/dm";
import { route, json, fail } from "@/lib/http";
import { limit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const input = z.object({ body: z.string().trim().min(1).max(1000) });

/** The signed-in player's private thread with the moderators. Nobody else can see it. */
export const GET = route(async () => {
  const u = await requireUser();
  const [messages, unread] = await Promise.all([threadFor(u.id), unreadForPlayer(u.id)]);
  return json({ messages, unread });
});

/** The player writes to the moderators. Allowed even while banned, so a ban can be questioned. */
export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  const u = await requireUser();
  if (!limit(`dm:${u.id}`, 10, 60_000)) return fail(429, "Slow down");
  const { body } = input.parse(await req.json().catch(() => ({})));
  const saved = await sendDm({ userId: u.id, senderId: u.id, fromStaff: false, body });
  return json({ ok: true, id: saved.id }, 201);
});
