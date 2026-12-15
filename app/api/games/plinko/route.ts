import { db } from "@/lib/db";
import { users, wallets, plinkoRounds } from "@/lib/db/schema";
import { desc, eq } from "drizzle-orm";
import { getUser, requireUser, assertCsrf, HttpError } from "@/lib/auth";
import { plinkoDropInput } from "@/lib/validation";
import { assertCanBet } from "@/lib/liability";
import { getSettings } from "@/lib/settings";
import { invalidateLeaderboards } from "@/lib/leaderboard";
import { applyDelta } from "@/lib/wallet";
import { formatAmount } from "@/lib/money";
import { route, json, fail } from "@/lib/http";
import { limit } from "@/lib/rate-limit";
import {
  PLINKO_ROWS, RISKS, PLINKO_MULTIPLIERS_BPS, binOf, maxPlinkoBet,
  plinkoMultiplierBps, plinkoPath, plinkoPayout, type Risk,
} from "@/lib/plinko";

export const dynamic = "force-dynamic";

type HistoryRow = {
  id: string; bet: number; risk: string; path: number[]; bin: number;
  multiplierBps: number; payout: number; createdAt: Date;
};

function publicView(row: HistoryRow) {
  return {
    id: row.id,
    bet: row.bet,
    risk: row.risk,
    path: row.path,
    bin: row.bin,
    multiplierBps: row.multiplierBps,
    payout: row.payout,
    createdAt: row.createdAt,
  };
}

/** Table limits, risk pay tables and the signed-in player's recent drops. */
export const GET = route(async () => {
  const s = await getSettings();
  const u = await getUser();

  const history: ReturnType<typeof publicView>[] = [];
  if (u) {
    const rows = await db.select().from(plinkoRounds)
      .where(eq(plinkoRounds.userId, u.id))
      .orderBy(desc(plinkoRounds.createdAt)).limit(20);
    history.push(...rows.map((row) => publicView(row as HistoryRow)));
  }

  return json({
    paused: s.paused,
    minBet: s.minBet,
    maxWin: s.maxWin,
    rows: PLINKO_ROWS,
    risks: Object.fromEntries(RISKS.map((risk) => [
      risk,
      {
        multipliers: PLINKO_MULTIPLIERS_BPS[risk],
        maxBet: maxPlinkoBet(risk, s.maxWin),
      },
    ])) as Record<Risk, { multipliers: number[]; maxBet: number }>,
    history,
  });
});

export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  const u = await requireUser();
  if (!u.linked) return fail(409, "Link your account first");
  if (!limit(`play:${u.id}`, 60, 60_000)) return fail(429, "Slow down");

  const { bet, risk } = plinkoDropInput.parse(await req.json());
  const s = await assertCanBet("plinko", risk);
  if (bet < s.minBet) return fail(400, `Minimum bet is ${formatAmount(s.minBet)}`);
  const maxBet = maxPlinkoBet(risk, s.maxWin);
  if (bet > maxBet) return fail(400, `Maximum bet is ${formatAmount(maxBet)}`);

  const out = await db.transaction(async (tx) => {
    const [me] = await tx.select({
      seed: users.serverSeed, hash: users.serverSeedHash, client: users.clientSeed, nonce: users.nonce,
    }).from(users).where(eq(users.id, u.id)).for("update").limit(1);
    if (!me) throw new HttpError(404, "No user");

    const nonce = me.nonce + 1;
    const clientSeed = me.client || "player";
    const path = plinkoPath(me.seed, clientSeed, nonce);
    const bin = binOf(path);
    const multiplierBps = plinkoMultiplierBps(risk, bin);
    const payout = plinkoPayout(bet, risk, bin);

    await tx.update(users).set({ nonce }).where(eq(users.id, u.id));
    const [row] = await tx.insert(plinkoRounds).values({
      userId: u.id, bet, risk, path, bin, multiplierBps, payout,
      nonce, clientSeed, serverSeedHash: me.hash,
    }).returning();

    await applyDelta(tx, u.id, -bet, "plinko_stake", row.id);
    if (payout > 0) await applyDelta(tx, u.id, payout, "plinko_win", row.id);

    const [w] = await tx.select({ b: wallets.balance }).from(wallets).where(eq(wallets.userId, u.id)).limit(1);
    return { round: publicView(row as HistoryRow), balance: w?.b ?? 0 };
  });

  invalidateLeaderboards();
  return json(out);
});
