import { db } from "./db";
import {
  rounds, memoryRounds, blackjackRounds, rouletteRounds,
  horseBets, horseRaces, ledger,
} from "./db/schema";
import { and, eq, gte, inArray, lt, sql, type AnyColumn } from "drizzle-orm";
import type { Window } from "./game-stats";
import { ensurePokerTables } from "./poker-store";
import { pokerHands } from "./db/schema";
import { DIFFICULTIES, type Difficulty } from "./memory";
import { ensureBlackjackTable } from "./blackjack-server";
import { ensureRouletteTable } from "./roulette-server";
import { ensureHorseData } from "./horse-store";

/**
 * All-time house winnings by user: stakes minus payouts on settled play.
 * Test races and unfinished rounds are excluded. Positive means the house is ahead.
 */
export async function getHouseProfitByUser(w?: Window): Promise<Map<string, number>> {
  const within = (col: AnyColumn) => (w ? and(gte(col, w.start), lt(col, w.end)) : undefined);
  const profit = new Map<string, number>();
  const add = (userId: string | null, amount: number) => {
    if (!userId || amount === 0) return;
    profit.set(userId, (profit.get(userId) ?? 0) + amount);
  };
  const collect = async (name: string, load: () => Promise<void>) => {
    try {
      await load();
    } catch (e) {
      console.error(`user profit: ${name} unavailable`, e);
    }
  };

  await Promise.all([
    ensureBlackjackTable().catch(() => {}),
    ensureRouletteTable().catch(() => {}),
    ensureHorseData().catch(() => {}),
  ]);

  await Promise.all([
    collect("dice", async () => {
      const rows = await db.select({
        userId: rounds.userId,
        value: sql<number>`coalesce(sum(${rounds.bet} - ${rounds.payout}), 0)::bigint`,
      }).from(rounds).where(and(eq(rounds.game, "dice"), within(rounds.createdAt))).groupBy(rounds.userId);
      for (const r of rows) add(r.userId, Number(r.value));
    }),

    collect("memory", async () => {
      const rows = await db.select({
        userId: memoryRounds.userId,
        difficulty: memoryRounds.difficulty,
        count: sql<number>`count(*)::int`,
        returned: sql<number>`coalesce(sum(${memoryRounds.payout}), 0)::bigint`,
      }).from(memoryRounds)
        .where(and(inArray(memoryRounds.status, ["won", "lost"]), within(memoryRounds.createdAt)))
        .groupBy(memoryRounds.userId, memoryRounds.difficulty);
      for (const r of rows) {
        const config = DIFFICULTIES[r.difficulty as Difficulty] ?? DIFFICULTIES.normal;
        add(r.userId, Number(r.count) * config.cost - Number(r.returned));
      }
    }),

    collect("blackjack", async () => {
      const rows = await db.select({
        userId: blackjackRounds.userId,
        value: sql<number>`coalesce(sum((${blackjackRounds.bet} + case when ${blackjackRounds.doubled} then ${blackjackRounds.bet} else 0 end) - ${blackjackRounds.payout}), 0)::bigint`,
      }).from(blackjackRounds).where(and(eq(blackjackRounds.status, "settled"), within(blackjackRounds.createdAt))).groupBy(blackjackRounds.userId);
      for (const r of rows) add(r.userId, Number(r.value));
    }),

    collect("roulette", async () => {
      const rows = await db.select({
        userId: rouletteRounds.userId,
        value: sql<number>`coalesce(sum(${rouletteRounds.bet} - ${rouletteRounds.payout}), 0)::bigint`,
      }).from(rouletteRounds).where(within(rouletteRounds.createdAt)).groupBy(rouletteRounds.userId);
      for (const r of rows) add(r.userId, Number(r.value));
    }),

    collect("horses", async () => {
      const bets = await db.select({
        userId: horseBets.userId,
        wagered: sql<number>`coalesce(sum(${horseBets.amount}), 0)::bigint`,
      }).from(horseBets)
        .innerJoin(horseRaces, eq(horseRaces.id, horseBets.raceId))
        .where(and(eq(horseRaces.isTest, false), eq(horseRaces.status, "finished"), within(horseRaces.finishedAt)))
        .groupBy(horseBets.userId);

      const wins = await db.select({
        userId: ledger.userId,
        returned: sql<number>`coalesce(sum(${ledger.delta}), 0)::bigint`,
      }).from(ledger)
        .innerJoin(horseRaces, sql`${horseRaces.id}::text = ${ledger.ref}`)
        .where(and(
          eq(ledger.kind, "horse_win"),
          eq(horseRaces.isTest, false),
          eq(horseRaces.status, "finished"),
          within(horseRaces.finishedAt),
        ))
        .groupBy(ledger.userId);

      const returned = new Map(wins.map((r) => [r.userId, Number(r.returned)]));
      for (const r of bets) add(r.userId, Number(r.wagered) - (returned.get(r.userId) ?? 0));
    }),

    // Poker: what the house made from each player.
    //  - its 10% cut of the pots a player won counts against that player (if a house seat won, against
    //    the players who lost);
    //  - gold a house seat won is split across the players who lost that hand, by how much each lost,
    //    and gold a house seat lost is split across the players who won, by how much each won.
    // Gold that moved between players is not the house's money.
    collect("poker", async () => {
      await ensurePokerTables();
      const rows = await db.select({ winners: pokerHands.winners, rake: pokerHands.rake, houseNet: pokerHands.houseNet, nets: pokerHands.nets })
        .from(pokerHands).where(within(pokerHands.createdAt));
      const spread = (amount: number, among: { userId: string; weight: number }[]) => {
        const total = among.reduce((a, x) => a + x.weight, 0);
        if (!total || !amount) return;
        let left = amount;
        among.forEach((x, i) => {
          const share = i === among.length - 1 ? left : Math.trunc((amount * x.weight) / total);
          left -= share;
          add(x.userId, share);
        });
      };
      for (const r of rows) {
        const ws = (r.winners as { userId?: string; amount: number; play?: boolean; house?: boolean }[])
          .filter((x) => x.userId && !x.play && !x.house);
        const nets = (r.nets as { userId: string; net: number }[]) ?? [];
        // the cut counts against the players who won the pot, or, if only a house seat won, the players who lost
        if (ws.length) spread(Number(r.rake), ws.map((x) => ({ userId: x.userId!, weight: x.amount })));
        else spread(Number(r.rake), nets.filter((n) => n.net < 0).map((n) => ({ userId: n.userId, weight: -n.net })));
        const houseNet = Number(r.houseNet);
        if (houseNet > 0) spread(houseNet, nets.filter((n) => n.net < 0).map((n) => ({ userId: n.userId, weight: -n.net })));
        if (houseNet < 0) spread(houseNet, nets.filter((n) => n.net > 0).map((n) => ({ userId: n.userId, weight: n.net })));
      }
    }),
  ]);

  return profit;
}
