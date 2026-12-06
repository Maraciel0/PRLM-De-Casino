import { assertCsrf, requireUser } from "@/lib/auth";
import { addPokerChat, getPokerChat } from "@/lib/poker-store";
import { route, json, fail } from "@/lib/http";
import { limit } from "@/lib/rate-limit";
import { chatMessageInput } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = route(async () => json(await getPokerChat()));

export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  const me = await requireUser();
  if (!limit(`pokerchat:${me.id}`, 12, 60_000)) return fail(429, "Slow down");
  const { body } = chatMessageInput.parse(await req.json().catch(() => ({})));
  const saved = await addPokerChat(me.id, body);
  return json({ message: { id: saved.id, handle: me.handle ?? "Player", role: me.role, body, createdAt: saved.createdAt } }, 201);
});
