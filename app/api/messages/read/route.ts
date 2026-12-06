import { requireUser, assertCsrf } from "@/lib/auth";
import { markRead } from "@/lib/dm";
import { route, json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** The player has opened their thread. */
export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  const u = await requireUser();
  await markRead(u.id, "player");
  return json({ ok: true });
});
