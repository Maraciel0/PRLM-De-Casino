import { db } from "@/lib/db";
import { wallets, memoryRounds } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { requireUser, assertCsrf } from "@/lib/auth";
import { memoryGuessInput } from "@/lib/validation";
import { DIFFICULTIES, MEMORY_PAIRS, type Difficulty } from "@/lib/memory";
import { invalidateLeaderboards } from "@/lib/leaderboard";
import { applyDelta } from "@/lib/wallet";
import { route, json, fail } from "@/lib/http";
import { limit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  const u = await requireUser();
  if (!u.linked) return fail(409, "Link your account first");
  if (!limit(`play:${u.id}`, 60, 60_000)) return fail(429, "Slow down");

  const { roundId, a, b } = memoryGuessInput.parse(await req.json());
  if (a === b) return fail(400, "Pick two different cards");

  const out = await db.transaction(async (tx) => {
    const [r] = await tx.select().from(memoryRounds).where(eq(memoryRounds.id, roundId)).for("update").limit(1);
    if (!r || r.userId !== u.id) throw new Error("Round not found");
    if (r.status !== "active") throw new Error("Round already finished");

    const deck = r.deck as number[];
    const revealed = r.revealed as number[];
    if (a >= deck.length || b >= deck.length) throw new Error("Card out of range");
    if (revealed.includes(a) || revealed.includes(b)) throw new Error("Card already revealed");

    const reward = DIFFICULTIES[r.difficulty as Difficulty].reward;
    const matched = deck[a] === deck[b];
    const guessesLeft = r.guessesLeft - 1;
    const pairsFound = r.pairsFound + (matched ? 1 : 0);
    const payout = r.payout + (matched ? reward : 0);
    const nextRevealed = matched ? [...revealed, a, b] : revealed;

    let status = "active";
    if (pairsFound >= MEMORY_PAIRS) status = "won";
    else if (guessesLeft <= 0) status = "lost";

    await tx.update(memoryRounds)
      .set({ revealed: nextRevealed, guessesLeft, pairsFound, payout, status })
      .where(eq(memoryRounds.id, roundId));

    if (status !== "active" && payout > 0) {
      await applyDelta(tx, u.id, payout, "memory_win", roundId);
    }

    const [w] = await tx.select({ b: wallets.balance }).from(wallets).where(eq(wallets.userId, u.id)).limit(1);
    return {
      values: [deck[a], deck[b]] as [number, number],
      matched, pairsFound, guessesLeft, payout, status,
      balance: w?.b ?? 0,
    };
  });

  invalidateLeaderboards();
  return json(out);
});
