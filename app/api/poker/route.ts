import { assertCsrf, getUser, requireUser } from "@/lib/auth";
import { getPokerState, pokerAction, type PokerRequest } from "@/lib/poker-store";
import { pokerInput, pokerTableInput } from "@/lib/validation";
import { route, json, fail } from "@/lib/http";
import { limit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** The table as the viewer may see it. Players' browsers poll this; it also moves the game on. */
export const GET = route(async (req: Request) => {
  const table = pokerTableInput.parse(new URL(req.url).searchParams.get("table") ?? undefined);
  return json(await getPokerState(await getUser(), table));
});

export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  const me = await requireUser();
  if (!limit(`poker:${me.id}`, 90, 60_000)) return fail(429, "Slow down");
  const body = await req.json().catch(() => ({}));
  const input = pokerInput.parse(body);
  const table = pokerTableInput.parse(body?.table);
  return json(await pokerAction(me, input as PokerRequest, table));
});
