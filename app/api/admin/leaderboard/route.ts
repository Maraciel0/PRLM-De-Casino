import { z } from "zod";
import { assertCsrf, requireOperator } from "@/lib/auth";
import { setFlag, LEADERBOARD_SHOW_OPERATORS } from "@/lib/flags";
import { invalidateLeaderboards } from "@/lib/leaderboard";
import { route, json } from "@/lib/http";

export const dynamic = "force-dynamic";

const input = z.object({ showOperators: z.boolean() });

/** Operators choose whether operator accounts are listed on the public leaderboard. */
export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  await requireOperator();
  const { showOperators } = input.parse(await req.json());
  await setFlag(LEADERBOARD_SHOW_OPERATORS, showOperators);
  invalidateLeaderboards();
  return json({ showOperators });
});
