import { db } from "./db";
import {
  rounds, memoryRounds, blackjackRounds, rouletteRounds,
} from "./db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { isRealMoney } from "./play-money";
import { pokerStats } from "./poker-store";
import { DIFFICULTIES, type Difficulty } from "./memory";

export type GameStat = {
  game: string;
  label: string;
  rounds: number;
  wagered: number;
  returned: number;
  profit: number;
};

type Totals = { rounds: number; wagered: number; returned: number };

function stat(game: string, label: string, t: Totals): GameStat {
  const played = Number(t.rounds ?? 0);
  const wagered = Number(t.wagered ?? 0);
  const returned = Number(t.returned ?? 0);
  return { game, label, rounds: played, wagered, returned, profit: wagered - returned };
}

async function dice(): Promise<GameStat> {
  const [r] = await db.select({
    rounds: sql<number>`count(*)::int`,
    wagered: sql<number>`coalesce(sum(${rounds.bet}), 0)::bigint`,
    returned: sql<number>`coalesce(sum(${rounds.payout}), 0)::bigint`,
  }).from(rounds).where(and(eq(rounds.game, "dice"), isRealMoney(rounds.userId)));
  return stat("dice", "Dice", {
    rounds: r?.rounds ?? 0, wagered: r?.wagered ?? 0, returned: r?.returned ?? 0,
  });
}

async function memory(): Promise<GameStat> {
  const rows = await db.select({
    difficulty: memoryRounds.difficulty,
    rounds: sql<number>`count(*)::int`,
    returned: sql<number>`coalesce(sum(${memoryRounds.payout}), 0)::bigint`,
  }).from(memoryRounds)
    .where(and(inArray(memoryRounds.status, ["won", "lost"]), isRealMoney(memoryRounds.userId)))
    .groupBy(memoryRounds.difficulty);

  let played = 0;
  let wagered = 0;
  let returned = 0;
  for (const row of rows) {
    const n = Number(row.rounds ?? 0);
    const difficulty = row.difficulty as Difficulty;
    const config = DIFFICULTIES[difficulty] ?? DIFFICULTIES.normal;
    played += n;
    wagered += n * config.cost;
    returned += Number(row.returned ?? 0);
  }
  return stat("memory", "Memory", { rounds: played, wagered, returned });
}

async function blackjack(): Promise<GameStat> {
  const [r] = await db.select({
    rounds: sql<number>`count(*)::int`,
    wagered: sql<number>`coalesce(sum(${blackjackRounds.bet} + case when ${blackjackRounds.doubled} then ${blackjackRounds.bet} else 0 end), 0)::bigint`,
    returned: sql<number>`coalesce(sum(${blackjackRounds.payout}), 0)::bigint`,
  }).from(blackjackRounds).where(and(eq(blackjackRounds.status, "settled"), isRealMoney(blackjackRounds.userId)));
  return stat("blackjack", "Blackjack", {
    rounds: r?.rounds ?? 0, wagered: r?.wagered ?? 0, returned: r?.returned ?? 0,
  });
}

async function roulette(): Promise<GameStat> {
  const [r] = await db.select({
    rounds: sql<number>`count(*)::int`,
    wagered: sql<number>`coalesce(sum(${rouletteRounds.bet}), 0)::bigint`,
    returned: sql<number>`coalesce(sum(${rouletteRounds.payout}), 0)::bigint`,
  }).from(rouletteRounds).where(isRealMoney(rouletteRounds.userId));
  return stat("roulette", "Roulette", {
    rounds: r?.rounds ?? 0, wagered: r?.wagered ?? 0, returned: r?.returned ?? 0,
  });
}

/** Poker: the house's share of each pot won, plus whatever operators playing for the house won or lost. */
async function poker(): Promise<GameStat> {
  const t = await pokerStats().catch(() => ({ rounds: 0, pot: 0, rake: 0, houseNet: 0 }));
  return stat("poker", "Poker", { rounds: t.rounds, wagered: t.pot, returned: t.pot - t.rake - t.houseNet });
}

/** Finished rounds only, so profit matches gold actually paid back. Operator play-money rounds are left out. */
export async function getGameStats(): Promise<GameStat[]> {
  return Promise.all([dice(), memory(), blackjack(), roulette(), poker()]);
}
