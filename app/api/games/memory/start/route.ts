import { db } from "@/lib/db";
import { wallets, memoryRounds } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { requireUser, assertCsrf } from "@/lib/auth";
import { memoryStartInput } from "@/lib/validation";
import { assertCanBet } from "@/lib/liability";
import { buildDeck, buildBacks, DIFFICULTIES, MEMORY_GUESSES } from "@/lib/memory";
import { applyDelta } from "@/lib/wallet";
import { route, json, fail } from "@/lib/http";
import { limit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  const u = await requireUser();
  if (!u.linked) return fail(409, "Link your account first");
  if (!limit(`play:${u.id}`, 60, 60_000)) return fail(429, "Slow down");

  const { difficulty } = memoryStartInput.parse(await req.json().catch(() => ({})));
  await assertCanBet("memory", difficulty);
  const d = DIFFICULTIES[difficulty];

  const result = await db.transaction(async (tx) => {
    const [r] = await tx.insert(memoryRounds).values({
      userId: u.id,
      deck: buildDeck(),
      backs: buildBacks(),
      revealed: [],
      guessesLeft: MEMORY_GUESSES,
      difficulty,
    }).returning();
    await applyDelta(tx, u.id, -d.cost, "memory_stake", r.id);
    const [w] = await tx.select({ b: wallets.balance }).from(wallets).where(eq(wallets.userId, u.id)).limit(1);
    return { round: r, balance: w?.b ?? 0 };
  });

  return json(result);
});
