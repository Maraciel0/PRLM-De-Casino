import { assertCsrf, getUser, requireUser } from "@/lib/auth";
import { getPublicState, placeBet } from "@/lib/horse-store";
import { horseBetInput } from "@/lib/validation";
import { route, json, fail } from "@/lib/http";
import { limit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export const GET = route(async () => json(await getPublicState(new Date(), (await getUser())?.id)));

export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  const u = await requireUser();
  if (!u.linked) return fail(409, "Link your account first");
  if (!limit(`horse:${u.id}`, 20, 60_000)) return fail(429, "Slow down");

  const { horseId, amount, idempotencyKey } = horseBetInput.parse(await req.json());
  return json(await placeBet(u.id, horseId, amount, idempotencyKey), 201);
});
