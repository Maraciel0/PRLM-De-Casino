import { db } from "./db";
import { users, rounds, memoryRounds, blackjackRounds, rouletteRounds } from "./db/schema";
import { and, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { DIFFICULTIES, type Difficulty } from "./memory";

export type LeaderEntry = { rank: number; userId: string; handle: string; value: number; rounds: number };
export type Leaderboards = {
  generatedAt: string;
  boards: {
    wagered: LeaderEntry[];
    returned: LeaderEntry[];
    wins: LeaderEntry[];
    best: LeaderEntry[];
    rounds: LeaderEntry[];
  };
};

type Totals = { wagered: number; returned: number; wins: number; rounds: number; best: number };
type Group = { userId: string; totals: Totals };

const blank = (): Totals => ({ wagered: 0, returned: 0, wins: 0, rounds: 0, best: 0 });

function add(into: Totals, from: Totals) {
  into.wagered += from.wagered;
  into.returned += from.returned;
  into.wins += from.wins;
  into.rounds += from.rounds;
  into.best = Math.max(into.best, from.best);
}

async function dice(): Promise<Group[]> {
  const rows = await db.select({
    userId: rounds.userId,
    count: sql<number>`count(*)::int`,
    wagered: sql<number>`coalesce(sum(${rounds.bet}), 0)::bigint`,
    returned: sql<number>`coalesce(sum(${rounds.payout}), 0)::bigint`,
    wins: sql<number>`coalesce(sum(case when ${rounds.won} then 1 else 0 end), 0)::int`,
    best: sql<number>`coalesce(max(${rounds.payout}), 0)::bigint`,
  }).from(rounds).where(eq(rounds.game, "dice")).groupBy(rounds.userId);
  return rows.map((r) => ({ userId: r.userId, totals: {
    wagered: Number(r.wagered), returned: Number(r.returned), wins: Number(r.wins),
    rounds: Number(r.count), best: Number(r.best),
  } }));
}

async function memory(): Promise<Group[]> {
  const rows = await db.select({
    userId: memoryRounds.userId,
    difficulty: memoryRounds.difficulty,
    count: sql<number>`count(*)::int`,
    returned: sql<number>`coalesce(sum(${memoryRounds.payout}), 0)::bigint`,
    wins: sql<number>`coalesce(sum(case when ${memoryRounds.status} = 'won' then 1 else 0 end), 0)::int`,
    best: sql<number>`coalesce(max(${memoryRounds.payout}), 0)::bigint`,
  }).from(memoryRounds).where(inArray(memoryRounds.status, ["won", "lost"]))
    .groupBy(memoryRounds.userId, memoryRounds.difficulty);
  return rows.map((r) => {
    const cfg = DIFFICULTIES[r.difficulty as Difficulty] ?? DIFFICULTIES.normal;
    const count = Number(r.count);
    return { userId: r.userId, totals: {
      wagered: count * cfg.cost, returned: Number(r.returned), wins: Number(r.wins),
      rounds: count, best: Number(r.best),
    } };
  });
}

async function blackjack(): Promise<Group[]> {
  const rows = await db.select({
    userId: blackjackRounds.userId,
    count: sql<number>`count(*)::int`,
    wagered: sql<number>`coalesce(sum(${blackjackRounds.bet} + case when ${blackjackRounds.doubled} then ${blackjackRounds.bet} else 0 end), 0)::bigint`,
    returned: sql<number>`coalesce(sum(${blackjackRounds.payout}), 0)::bigint`,
    wins: sql<number>`coalesce(sum(case when ${blackjackRounds.result} in ('blackjack', 'win') then 1 else 0 end), 0)::int`,
    best: sql<number>`coalesce(max(${blackjackRounds.payout}), 0)::bigint`,
  }).from(blackjackRounds).where(eq(blackjackRounds.status, "settled")).groupBy(blackjackRounds.userId);
  return rows.map((r) => ({ userId: r.userId, totals: {
    wagered: Number(r.wagered), returned: Number(r.returned), wins: Number(r.wins),
    rounds: Number(r.count), best: Number(r.best),
  } }));
}

async function roulette(): Promise<Group[]> {
  const rows = await db.select({
    userId: rouletteRounds.userId,
    count: sql<number>`count(*)::int`,
    wagered: sql<number>`coalesce(sum(${rouletteRounds.bet}), 0)::bigint`,
    returned: sql<number>`coalesce(sum(${rouletteRounds.payout}), 0)::bigint`,
    wins: sql<number>`coalesce(sum(case when ${rouletteRounds.won} then 1 else 0 end), 0)::int`,
    best: sql<number>`coalesce(max(${rouletteRounds.payout}), 0)::bigint`,
  }).from(rouletteRounds).groupBy(rouletteRounds.userId);
  return rows.map((r) => ({ userId: r.userId, totals: {
    wagered: Number(r.wagered), returned: Number(r.returned), wins: Number(r.wins),
    rounds: Number(r.count), best: Number(r.best),
  } }));
}

/** All-time player records across finished dice, memory, blackjack and roulette rounds. */
export async function getLeaderboards(): Promise<Leaderboards> {
  const [diceRows, memoryRows, bjRows, rouletteRows, players] = await Promise.all([
    dice(), memory(), blackjack(), roulette(),
    db.select({ id: users.id, handle: users.handle }).from(users)
      .where(and(ne(users.role, "operator"), isNotNull(users.handle))),
  ]);

  const totals = new Map<string, Totals>();
  for (const group of [diceRows, memoryRows, bjRows, rouletteRows]) {
    for (const row of group) {
      const t = totals.get(row.userId) ?? blank();
      add(t, row.totals);
      totals.set(row.userId, t);
    }
  }

  const handles = new Map(players.map((p) => [p.id, p.handle as string]));
  const rows = [...totals.entries()]
    .filter(([id]) => handles.has(id))
    .map(([id, t]) => ({ userId: id, handle: handles.get(id) as string, ...t }));

  const board = (metric: keyof Totals, limit = 10): LeaderEntry[] =>
    rows
      .filter((r) => r[metric] > 0)
      .sort((a, b) => b[metric] - a[metric] || a.handle.localeCompare(b.handle))
      .slice(0, limit)
      .map((r, i) => ({ rank: i + 1, userId: r.userId, handle: r.handle, value: r[metric], rounds: r.rounds }));

  return {
    generatedAt: new Date().toISOString(),
    boards: {
      wagered: board("wagered"),
      returned: board("returned"),
      wins: board("wins"),
      best: board("best"),
      rounds: board("rounds"),
    },
  };
}

/** Player IDs sitting at rank 1 on any leaderboard. Used to unlock the VIP theme. */
export async function getLeaderboardWinnerIds(): Promise<Set<string>> {
  const data = await getLeaderboards();
  return new Set(Object.values(data.boards).map((board) => board[0]?.userId).filter(Boolean) as string[]);
}
