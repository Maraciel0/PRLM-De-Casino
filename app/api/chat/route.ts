import { assertCsrf, requireUser } from "@/lib/auth";
import { addChatMessage, getChatMessages } from "@/lib/chat";
import { route, json, fail } from "@/lib/http";
import { limit } from "@/lib/rate-limit";
import { chatMessageInput } from "@/lib/validation";
import { badgesForUsers } from "@/lib/tags";

export const dynamic = "force-dynamic";

export const GET = route(async () => json(await getChatMessages()));

export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  const me = await requireUser();
  if (!limit(`chat:${me.id}`, 12, 60_000)) return fail(429, "Slow down");
  const { body } = chatMessageInput.parse(await req.json().catch(() => ({})));
  const saved = await addChatMessage(me.id, body);
  const badges = (await badgesForUsers([{ id: me.id, role: me.role }])).get(me.id) ?? [];
  return json({ message: {
    id: saved.id,
    handle: me.handle ?? "Player",
    role: me.role,
    badges,
    body,
    createdAt: saved.createdAt,
  } }, 201);
});
