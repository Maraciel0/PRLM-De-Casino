import { db } from "./db";
import {
  rounds, memoryRounds, blackjackRounds, rouletteRounds, plinkoRounds, horseBets, horseRaces, ledger, pokerHands,
} from "./db/schema";
import { and, eq, gte, inArray, lt, ne, sql, type AnyColumn } from "drizzle-orm";
import { DIFFICULTIES, type Difficulty } from "./memory";
import { isRealMoney } from "./play-money";
import { ensurePokerTables } from "./poker-store";
import { ensureHorseData } from "./horse-store";
import { ensureBlackjackTable } from "./blackjack-server";
import { ensureRouletteTable } from "./roulette-server";

export type GameStat = {
  game: string;
  label: string;
  rounds: number;
  wagered: number;
  returned: number;
  profit: number;
};

/** A time range [start, end). Profits are reported per UTC week (see lib/week.ts). */
export type Window = { start: Date; end: Date };

/** "Pick a number" dice rounds are stored at this chance (1 in 6); over/under never uses it. */
const PICK_CHANCE_BPS = Math.round(10_000 / 6);

type Totals = { rounds: number; wagered: number; returned: number };

function stat(game: string, label: string, t: Totals): GameStat {
  const played = Number(t.rounds ?? 0);
  const wagered = Number(t.wagered ?? 0);
  const returned = Number(t.returned ?? 0);
  return { game, label, rounds: played, wagered, returned, profit: wagered - returned };
}

const within = (col: AnyColumn, w?: Window) => (w ? and(gte(col, w.start), lt(col, w.end)) : undefined);

async function dice(w: Window | undefined, pick: boolean): Promise<GameStat> {
  const [r] = await db.select({
    rounds: sql<number>`count(*)::int`,
    wagered: sql<number>`coalesce(sum(${rounds.bet}), 0)::bigint`,
    returned: sql<number>`coalesce(sum(${rounds.payout}), 0)::bigint`,
  }).from(rounds).where(and(
    eq(rounds.game, "dice"),
    pick ? eq(rounds.chanceBps, PICK_CHANCE_BPS) : ne(rounds.chanceBps, PICK_CHANCE_BPS),
    isRealMoney(rounds.userId), within(rounds.createdAt, w),
  ));
  return pick
    ? stat("dice-pick", "Dice: pick a number", { rounds: r?.rounds ?? 0, wagered: r?.wagered ?? 0, returned: r?.returned ?? 0 })
    : stat("dice-range", "Dice: over / under", { rounds: r?.rounds ?? 0, wagered: r?.wagered ?? 0, returned: r?.returned ?? 0 });
}

async function memory(w?: Window): Promise<GameStat> {
  const rows = await db.select({
    difficulty: memoryRounds.difficulty,
    rounds: sql<number>`count(*)::int`,
    returned: sql<number>`coalesce(sum(${memoryRounds.payout}), 0)::bigint`,
  }).from(memoryRounds)
    .where(and(inArray(memoryRounds.status, ["won", "lost"]), isRealMoney(memoryRounds.userId), within(memoryRounds.createdAt, w)))
    .groupBy(memoryRounds.difficulty);

  let played = 0, wagered = 0, returned = 0;
  for (const row of rows) {
    const n = Number(row.rounds ?? 0);
    const config = DIFFICULTIES[row.difficulty as Difficulty] ?? DIFFICULTIES.normal;
    played += n;
    wagered += n * config.cost;
    returned += Number(row.returned ?? 0);
  }
  return stat("memory", "Memory", { rounds: played, wagered, returned });
}

async function blackjack(w?: Window): Promise<GameStat> {
  await ensureBlackjackTable().catch(() => {});
  const [r] = await db.select({
    rounds: sql<number>`count(*)::int`,
    wagered: sql<number>`coalesce(sum(${blackjackRounds.bet} + case when ${blackjackRounds.doubled} then ${blackjackRounds.bet} else 0 end), 0)::bigint`,
    returned: sql<number>`coalesce(sum(${blackjackRounds.payout}), 0)::bigint`,
  }).from(blackjackRounds).where(and(eq(blackjackRounds.status, "settled"), isRealMoney(blackjackRounds.userId), within(blackjackRounds.createdAt, w)));
  return stat("blackjack", "Blackjack", { rounds: r?.rounds ?? 0, wagered: r?.wagered ?? 0, returned: r?.returned ?? 0 });
}

async function roulette(w?: Window): Promise<GameStat> {
  await ensureRouletteTable().catch(() => {});
  const [r] = await db.select({
    rounds: sql<number>`count(*)::int`,
    wagered: sql<number>`coalesce(sum(${rouletteRounds.bet}), 0)::bigint`,
    returned: sql<number>`coalesce(sum(${rouletteRounds.payout}), 0)::bigint`,
  }).from(rouletteRounds).where(and(isRealMoney(rouletteRounds.userId), within(rouletteRounds.createdAt, w)));
  return stat("roulette", "Roulette", { rounds: r?.rounds ?? 0, wagered: r?.wagered ?? 0, returned: r?.returned ?? 0 });
}

async function plinko(w?: Window): Promise<GameStat> {
  const [r] = await db.select({
    rounds: sql<number>`count(*)::int`,
    wagered: sql<number>`coalesce(sum(${plinkoRounds.bet}), 0)::bigint`,
    returned: sql<number>`coalesce(sum(${plinkoRounds.payout}), 0)::bigint`,
  }).from(plinkoRounds).where(and(isRealMoney(plinkoRounds.userId), within(plinkoRounds.createdAt, w)));
  return stat("plinko", "Plinko", { rounds: r?.rounds ?? 0, wagered: r?.wagered ?? 0, returned: r?.returned ?? 0 });
}

/** Horse racing: players' bets on real races that finished in the window, and what those races paid them. */
async function horses(w?: Window): Promise<GameStat> {
  await ensureHorseData().catch(() => {});
  const races = and(eq(horseRaces.isTest, false), eq(horseRaces.status, "finished"), within(horseRaces.finishedAt, w));
  const [bets] = await db.select({
    rounds: sql<number>`count(distinct ${horseRaces.id})::int`,
    wagered: sql<number>`coalesce(sum(${horseBets.amount}), 0)::bigint`,
  }).from(horseBets).innerJoin(horseRaces, eq(horseRaces.id, horseBets.raceId))
    .where(and(races, isRealMoney(horseBets.userId)));
  const [paid] = await db.select({ returned: sql<number>`coalesce(sum(${ledger.delta}), 0)::bigint` })
    .from(ledger).innerJoin(horseRaces, sql`${horseRaces.id}::text = ${ledger.ref}`)
    .where(and(eq(ledger.kind, "horse_win"), races, isRealMoney(ledger.userId)));
  return stat("horses", "Horse racing", { rounds: bets?.rounds ?? 0, wagered: bets?.wagered ?? 0, returned: paid?.returned ?? 0 });
}

/**
 * Poker, as two rows: the house's 10% cut of pots won, and the result of operators playing for the house
 * with real house gold (hands by hand: what the house seat won from players, and what it lost to them).
 */
async function poker(w?: Window): Promise<GameStat[]> {
  await ensurePokerTables();
  const [r] = await db.select({
    rounds: sql<number>`count(*)::int`,
    pot: sql<number>`coalesce(sum(${pokerHands.pot}), 0)::bigint`,
    rake: sql<number>`coalesce(sum(${pokerHands.rake}), 0)::bigint`,
    houseHands: sql<number>`count(*) filter (where ${pokerHands.houseIn} > 0)::int`,
    houseWon: sql<number>`coalesce(sum(greatest(${pokerHands.houseNet}, 0)), 0)::bigint`,
    houseLost: sql<number>`coalesce(sum(greatest(-${pokerHands.houseNet}, 0)), 0)::bigint`,
  }).from(pokerHands).where(within(pokerHands.createdAt, w));
  const pot = Number(r?.pot ?? 0), rake = Number(r?.rake ?? 0);
  const houseWon = Number(r?.houseWon ?? 0), houseLost = Number(r?.houseLost ?? 0);
  return [
    stat("poker", "Poker: house cut (20%)", { rounds: r?.rounds ?? 0, wagered: pot, returned: pot - rake }),
    // "staked" = gold the house seat won from players, "paid back" = gold it lost to them
    stat("poker-house", "Poker: house seat", { rounds: r?.houseHands ?? 0, wagered: houseWon, returned: houseLost }),
  ];
}

const safe = (game: string, label: string, p: Promise<GameStat>) =>
  p.catch((e) => { console.error(`game stats: ${game} unavailable`, e); return stat(game, label, { rounds: 0, wagered: 0, returned: 0 }); });

/** Finished rounds only, so profit matches gold actually paid back. Operator play-money rounds are left out. */
export async function getGameStats(w?: Window): Promise<GameStat[]> {
  return Promise.all([
    safe("dice-pick", "Dice: pick a number", dice(w, true)),
    safe("dice-range", "Dice: over / under", dice(w, false)),
    safe("memory", "Memory", memory(w)),
    safe("blackjack", "Blackjack", blackjack(w)),
    safe("roulette", "Roulette", roulette(w)),
    safe("plinko", "Plinko", plinko(w)),
    safe("horses", "Horse racing", horses(w)),
  ]).then(async (games) => {
    const pokerRows = await poker(w).catch((e) => {
      console.error("game stats: poker unavailable", e);
      return [stat("poker", "Poker: house cut (20%)", { rounds: 0, wagered: 0, returned: 0 }), stat("poker-house", "Poker: house seat", { rounds: 0, wagered: 0, returned: 0 })];
    });
    return [...games, ...pokerRows];
  });
}
