import { db } from "@/lib/db";
import { users, wallets, rounds } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { requireUser, assertCsrf } from "@/lib/auth";
import { assertCanBet } from "@/lib/liability";
import { rollFloat } from "@/lib/fair";
import { multiplierBps } from "@/lib/dice";
import { getSettings } from "@/lib/settings";
import { formatAmount, parseAmount } from "@/lib/money";
import { invalidateLeaderboards } from "@/lib/leaderboard";
import { applyDelta } from "@/lib/wallet";
import { route, json, fail } from "@/lib/http";
import { limit } from "@/lib/rate-limit";

/** Six-sided die. 1/6 expressed in basis points, rounded to the nearest bp. */
const SIDES = 6;
const CHANCE_BPS = Math.round(10_000 / SIDES);
const HOUSE_EDGE_MULTIPLIER = 1.3;

export const dynamic = "force-dynamic";

function numberConfig(s: { houseEdgeBps: number; maxWin: number }) {
  const houseEdgeBps = Math.round(s.houseEdgeBps * HOUSE_EDGE_MULTIPLIER);
  const multiplier = multiplierBps(CHANCE_BPS, houseEdgeBps);
  const maxBet = Math.min(Math.floor((s.maxWin * 10_000) / multiplier), s.maxWin);
  return { sides: SIDES, chanceBps: CHANCE_BPS, multiplierBps: multiplier, maxBet };
}

/** Odds and limits for the pick-a-number game. */
export const GET = route(async () => {
  return json(numberConfig(await getSettings()));
});

/** Roll the die. The face is authoritative and comes from the provably fair roll. */
export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  const u = await requireUser();
  if (!u.linked) return fail(409, "Link your account first");
  if (!limit(`dice-number:${u.id}`, 60, 60_000)) return fail(429, "Slow down");

  const body = (await req.json().catch(() => ({}))) as {
    bet?: unknown; pick?: unknown; idempotencyKey?: unknown;
  };
  const betText = typeof body.bet === "string" ? body.bet.trim() : "";
  const pick = Number(body.pick);
  const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey : "";

  let bet: number;
  try { bet = parseAmount(betText); } catch { return fail(400, "Invalid bet"); }
  if (!Number.isInteger(pick) || pick < 1 || pick > SIDES) {
    return fail(400, `Pick a face from 1 to ${SIDES}`);
  }
  if (!/^[a-zA-Z0-9-]{8,120}$/.test(idempotencyKey)) return fail(400, "Invalid idempotency key");

  const s = await assertCanBet("dice", "pick");
  if (bet < s.minBet) return fail(400, `Minimum bet is ${formatAmount(s.minBet)}`);
  const cfg = numberConfig(s);
  if (bet > cfg.maxBet) return fail(400, `Maximum bet is ${formatAmount(cfg.maxBet)}`);

  const result = await db.transaction(async (tx) => {
    const [me] = await tx.select({
      seed: users.serverSeed, hash: users.serverSeedHash, client: users.clientSeed, nonce: users.nonce,
    }).from(users).where(eq(users.id, u.id)).for("update").limit(1);
    if (!me) throw new Error("No user");

    const nonce = me.nonce + 1;
    const clientSeed = me.client || "player";
    const f = rollFloat(me.seed, `${clientSeed}:dice-number`, nonce);
    const number = Math.min(SIDES, Math.floor(f * SIDES) + 1);
    const won = number === pick;
    const payout = won ? Math.floor((bet * cfg.multiplierBps) / 10_000) : 0;

    await tx.update(users).set({ nonce }).where(eq(users.id, u.id));
    await applyDelta(tx, u.id, -bet, "bet", idempotencyKey);
    if (payout > 0) await applyDelta(tx, u.id, payout, "win", idempotencyKey);

    await tx.insert(rounds).values({
      userId: u.id, game: "dice", bet, multiplierBps: cfg.multiplierBps, chanceBps: CHANCE_BPS,
      rollBps: Math.floor(f * 10_000), won, payout, nonce, clientSeed, serverSeedHash: me.hash,
    });

    const [w] = await tx.select({ b: wallets.balance }).from(wallets).where(eq(wallets.userId, u.id)).limit(1);
    return { round: { number, won, payout }, balance: w?.b ?? 0 };
  });

  invalidateLeaderboards();
  return json(result);
});
