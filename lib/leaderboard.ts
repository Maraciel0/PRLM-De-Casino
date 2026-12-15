import { db } from "./db";
import {
  users, rounds, memoryRounds, blackjackRounds, rouletteRounds, plinkoRounds,
  horseBets, horseRaces, ledger,
} from "./db/schema";
import { weekWindow, type WeekWindow } from "./week";
import { and, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { DIFFICULTIES, type Difficulty } from "./memory";
import { ensureBlackjackTable } from "./blackjack-server";
import { ensureRouletteTable } from "./roulette-server";
import { getFlag, LEADERBOARD_SHOW_OPERATORS } from "./flags";

export type LeaderEntry = { rank: number; userId: string; handle: string; value: number; rounds: number; isOperator?: boolean };
export type Leaderboards = {
  generatedAt: string;
  weekStart: string;
  weekEnd: string;
  /** Games whose numbers could not be loaded this time, so a silent gap is visible. */
  warnings?: string[];
  /** True when the operators have chosen to list operator accounts on the boards. */
  operatorsShown?: boolean;
  /** Rank-1 players, ignoring operators, for the VIP theme. Internal: stripped before the API answers. */
  vipWinnerIds?: string[];
  /** Who is (and isn't) in the numbers. Operators and accounts without a handle are never ranked. */
  activity?: { ranked: number; excluded: number; rounds: number };
  boards: {
    wagered: LeaderEntry[];
    returned: LeaderEntry[];
    wins: LeaderEntry[];
    best: LeaderEntry[];
    rounds: LeaderEntry[];
  };
};

export type Totals = { wagered: number; returned: number; wins: number; rounds: number; best: number };
export type Group = { userId: string; totals: Totals };

const blank = (): Totals => ({ wagered: 0, returned: 0, wins: 0, rounds: 0, best: 0 });

function add(into: Totals, from: Totals) {
  into.wagered += from.wagered;
  into.returned += from.returned;
  into.wins += from.wins;
  into.rounds += from.rounds;
  into.best = Math.max(into.best, from.best);
}

async function dice(window: WeekWindow): Promise<Group[]> {
  const rows = await db.select({
    userId: rounds.userId,
    count: sql<number>`count(*)::int`,
    wagered: sql<number>`coalesce(sum(${rounds.bet}), 0)::bigint`,
    returned: sql<number>`coalesce(sum(${rounds.payout}), 0)::bigint`,
    wins: sql<number>`coalesce(sum(case when ${rounds.won} then 1 else 0 end), 0)::int`,
    best: sql<number>`coalesce(max(${rounds.payout}), 0)::bigint`,
  }).from(rounds).where(and(
    eq(rounds.game, "dice"),
    gte(rounds.createdAt, window.start),
    lt(rounds.createdAt, window.end),
  )).groupBy(rounds.userId);
  return rows.map((r) => ({ userId: r.userId, totals: {
    wagered: Number(r.wagered), returned: Number(r.returned), wins: Number(r.wins),
    rounds: Number(r.count), best: Number(r.best),
  } }));
}

async function memory(window: WeekWindow): Promise<Group[]> {
  const rows = await db.select({
    userId: memoryRounds.userId,
    difficulty: memoryRounds.difficulty,
    count: sql<number>`count(*)::int`,
    returned: sql<number>`coalesce(sum(${memoryRounds.payout}), 0)::bigint`,
    wins: sql<number>`coalesce(sum(case when ${memoryRounds.status} = 'won' then 1 else 0 end), 0)::int`,
    best: sql<number>`coalesce(max(${memoryRounds.payout}), 0)::bigint`,
  }).from(memoryRounds).where(and(
    inArray(memoryRounds.status, ["won", "lost"]),
    gte(memoryRounds.createdAt, window.start),
    lt(memoryRounds.createdAt, window.end),
  ))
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

async function blackjack(window: WeekWindow): Promise<Group[]> {
  const rows = await db.select({
    userId: blackjackRounds.userId,
    count: sql<number>`count(*)::int`,
    wagered: sql<number>`coalesce(sum(${blackjackRounds.bet} + case when ${blackjackRounds.doubled} then ${blackjackRounds.bet} else 0 end), 0)::bigint`,
    returned: sql<number>`coalesce(sum(${blackjackRounds.payout}), 0)::bigint`,
    wins: sql<number>`coalesce(sum(case when ${blackjackRounds.result} in ('blackjack', 'win') then 1 else 0 end), 0)::int`,
    best: sql<number>`coalesce(max(${blackjackRounds.payout}), 0)::bigint`,
  }).from(blackjackRounds).where(and(
    eq(blackjackRounds.status, "settled"),
    gte(blackjackRounds.createdAt, window.start),
    lt(blackjackRounds.createdAt, window.end),
  )).groupBy(blackjackRounds.userId);
  return rows.map((r) => ({ userId: r.userId, totals: {
    wagered: Number(r.wagered), returned: Number(r.returned), wins: Number(r.wins),
    rounds: Number(r.count), best: Number(r.best),
  } }));
}

async function roulette(window: WeekWindow): Promise<Group[]> {
  const rows = await db.select({
    userId: rouletteRounds.userId,
    count: sql<number>`count(*)::int`,
    wagered: sql<number>`coalesce(sum(${rouletteRounds.bet}), 0)::bigint`,
    returned: sql<number>`coalesce(sum(${rouletteRounds.payout}), 0)::bigint`,
    wins: sql<number>`coalesce(sum(case when ${rouletteRounds.won} then 1 else 0 end), 0)::int`,
    best: sql<number>`coalesce(max(${rouletteRounds.payout}), 0)::bigint`,
  }).from(rouletteRounds).where(and(
    gte(rouletteRounds.createdAt, window.start),
    lt(rouletteRounds.createdAt, window.end),
  )).groupBy(rouletteRounds.userId);
  return rows.map((r) => ({ userId: r.userId, totals: {
    wagered: Number(r.wagered), returned: Number(r.returned), wins: Number(r.wins),
    rounds: Number(r.count), best: Number(r.best),
  } }));
}

async function plinko(window: WeekWindow): Promise<Group[]> {
  const rows = await db.select({
    userId: plinkoRounds.userId,
    count: sql<number>`count(*)::int`,
    wagered: sql<number>`coalesce(sum(${plinkoRounds.bet}), 0)::bigint`,
    returned: sql<number>`coalesce(sum(${plinkoRounds.payout}), 0)::bigint`,
    wins: sql<number>`coalesce(sum(case when ${plinkoRounds.payout} > ${plinkoRounds.bet} then 1 else 0 end), 0)::int`,
    best: sql<number>`coalesce(max(${plinkoRounds.payout}), 0)::bigint`,
  }).from(plinkoRounds).where(and(
    gte(plinkoRounds.createdAt, window.start),
    lt(plinkoRounds.createdAt, window.end),
  )).groupBy(plinkoRounds.userId);
  return rows.map((r) => ({ userId: r.userId, totals: {
    wagered: Number(r.wagered), returned: Number(r.returned), wins: Number(r.wins),
    rounds: Number(r.count), best: Number(r.best),
  } }));
}

async function horses(window: WeekWindow): Promise<Group[]> {
  const betRows = await db.select({
    userId: horseBets.userId,
    count: sql<number>`count(*)::int`,
    wagered: sql<number>`coalesce(sum(${horseBets.amount}), 0)::bigint`,
  }).from(horseBets)
    .innerJoin(horseRaces, eq(horseRaces.id, horseBets.raceId))
    .where(and(
      eq(horseRaces.isTest, false),
      gte(horseRaces.raceDate, window.startKey),
      lt(horseRaces.raceDate, window.endKey),
    ))
    .groupBy(horseBets.userId);

  const winRows = await db.select({
    userId: ledger.userId,
    count: sql<number>`count(*)::int`,
    returned: sql<number>`coalesce(sum(${ledger.delta}), 0)::bigint`,
    best: sql<number>`coalesce(max(${ledger.delta}), 0)::bigint`,
  }).from(ledger)
    .innerJoin(horseRaces, sql`${horseRaces.id}::text = ${ledger.ref}`)
    .where(and(
      eq(ledger.kind, "horse_win"),
      eq(horseRaces.isTest, false),
      gte(horseRaces.raceDate, window.startKey),
      lt(horseRaces.raceDate, window.endKey),
    ))
    .groupBy(ledger.userId);

  const wins = new Map(winRows.map((r) => [r.userId, r]));
  return betRows.map((r) => {
    const w = wins.get(r.userId);
    return { userId: r.userId, totals: {
      wagered: Number(r.wagered),
      returned: Number(w?.returned ?? 0),
      wins: Number(w?.count ?? 0),
      rounds: Number(r.count),
      best: Number(w?.best ?? 0),
    } };
  });
}

const BOARD_SIZE = 10;

/** Pure: turns per-game totals into the five ranked boards. Operators and handle-less users are excluded by the caller. */
export function buildLeaderboards(
  groups: Group[][],
  players: { id: string; handle: string | null; role?: string }[],
): Leaderboards["boards"] {
  const totals = new Map<string, Totals>();
  for (const group of groups) {
    for (const row of group) {
      const t = totals.get(row.userId) ?? blank();
      add(t, row.totals);
      totals.set(row.userId, t);
    }
  }

  const handles = new Map(players.filter((p) => p.handle).map((p) => [p.id, p.handle as string]));
  const operators = new Set(players.filter((p) => p.role === "operator").map((p) => p.id));
  const rows = [...totals.entries()]
    .filter(([id]) => handles.has(id))
    .map(([id, t]) => ({ userId: id, handle: handles.get(id) as string, isOperator: operators.has(id), ...t }));

  const board = (metric: keyof Totals, limit = BOARD_SIZE): LeaderEntry[] =>
    rows
      .filter((r) => r[metric] > 0)
      .sort((a, b) => b[metric] - a[metric] || a.handle.localeCompare(b.handle))
      .slice(0, limit)
      .map((r, i) => ({
        rank: i + 1, userId: r.userId, handle: r.handle, value: r[metric], rounds: r.rounds,
        ...(r.isOperator ? { isOperator: true } : {}),
      }));

  return {
    wagered: board("wagered"),
    returned: board("returned"),
    wins: board("wins"),
    best: board("best"),
    rounds: board("rounds"),
  };
}

/**
 * Pure: the boards to show, plus who unlocks the VIP theme.
 * Operators are listed only when the house has switched that on. Either way the VIP theme is decided
 * among players alone, so an operator sitting at #1 can never take it away from the best player.
 */
export function buildBoardSet(
  groups: Group[][],
  everyone: { id: string; handle: string | null; role?: string }[],
  showOperators: boolean,
): { boards: Leaderboards["boards"]; vipWinnerIds: string[]; rankedIds: Set<string> } {
  const playersOnly = everyone.filter((p) => p.role !== "operator");
  const ranked = showOperators ? everyone : playersOnly;
  const boards = buildLeaderboards(groups, ranked);
  const playerBoards = showOperators ? buildLeaderboards(groups, playersOnly) : boards;
  return {
    boards,
    vipWinnerIds: Object.values(playerBoards).map((b) => b[0]?.userId).filter(Boolean) as string[],
    // Accounts without a handle are never listed, so they must never count as ranked either.
    rankedIds: new Set(ranked.filter((p) => p.handle).map((p) => p.id)),
  };
}

/** Pure: how many players are in the numbers, how many were active but can't be ranked, and how many rounds count. */
export function summarizeActivity(groups: Group[][], rankable: Set<string>): { ranked: number; excluded: number; rounds: number } {
  const active = new Set<string>();
  let rounds = 0;
  for (const group of groups) {
    for (const row of group) {
      active.add(row.userId);
      if (rankable.has(row.userId)) rounds += row.totals.rounds;
    }
  }
  const ranked = [...active].filter((id) => rankable.has(id)).length;
  return { ranked, excluded: active.size - ranked, rounds };
}

/** Settle overdue horse races so winnings are in the same weekly snapshot as other games. */
async function syncHorses() {
  try {
    const { syncHorseRaces } = await import("./horse-store");
    await syncHorseRaces();
  } catch (e) {
    console.error("leaderboard: horse settlement unavailable", e);
  }
}

/** One game failing (for example a table that has not been created yet) must not take the whole board down. */
async function settle(name: string, load: () => Promise<Group[]>, warnings: string[]): Promise<Group[]> {
  try {
    return await load();
  } catch (e) {
    console.error(`leaderboard: ${name} unavailable`, e);
    warnings.push(name);
    return [];
  }
}

async function compute(): Promise<Leaderboards> {
  // Create the blackjack and roulette tables if nobody has opened those games yet.
  await Promise.all([ensureBlackjackTable().catch(() => {}), ensureRouletteTable().catch(() => {})]);
  const window = weekWindow();
  const warnings: string[] = [];

  const [diceRows, memoryRows, bjRows, rouletteRows, plinkoRows, horseRows, everyone, showOperators] = await Promise.all([
    settle("dice", () => dice(window), warnings), settle("memory", () => memory(window), warnings),
    settle("blackjack", () => blackjack(window), warnings), settle("roulette", () => roulette(window), warnings),
    settle("plinko", () => plinko(window), warnings),
    settle("horses", () => horses(window), warnings),
    db.select({ id: users.id, handle: users.handle, role: users.role }).from(users)
      .where(isNotNull(users.handle)),
    getFlag(LEADERBOARD_SHOW_OPERATORS),
  ]);

  const groups = [diceRows, memoryRows, bjRows, rouletteRows, plinkoRows, horseRows];
  const set = buildBoardSet(groups, everyone, showOperators);

  return {
    generatedAt: new Date().toISOString(),
    weekStart: window.startKey,
    weekEnd: window.endKey,
    warnings,
    operatorsShown: showOperators,
    vipWinnerIds: set.vipWinnerIds,
    activity: summarizeActivity(groups, set.rankedIds),
    boards: set.boards,
  };
}

// The boards are expensive (several full-table aggregates) and are also needed on every session
// check to decide who unlocks the VIP theme, so share one result for a short time.
const CACHE_MS = 30_000;
let cache: { at: number; week: string; data: Leaderboards } | null = null;
let inflight: { week: string; promise: Promise<Leaderboards> } | null = null;
let generation = 0;

/** Drop the cached snapshot after a game settles so the next read reflects the new round. */
export function invalidateLeaderboards() {
  cache = null;
  inflight = null; // a calculation already running started before this round, so don't let new readers join it
  generation++;
}

/** Weekly player records: Sunday 00:00 UTC through the next Sunday 00:00 UTC. */
export async function getLeaderboards(maxAgeMs = CACHE_MS): Promise<Leaderboards> {
  const week = weekWindow().startKey;
  if (cache && cache.week === week && Date.now() - cache.at < maxAgeMs) return cache.data;
  await syncHorses();
  if (!inflight || inflight.week !== week) {
    const snapshotWeek = week;
    const snapshotGeneration = generation;
    const promise = compute().then((data) => {
      if (snapshotGeneration === generation) cache = { at: Date.now(), week: snapshotWeek, data };
      return data;
    });
    inflight = { week: snapshotWeek, promise };
    // Clear the slot whether the calculation worked or not. (.finally() would re-throw a failure
    // into a promise nobody is watching, which Node reports as an unhandled rejection.)
    const clear = () => { if (inflight?.promise === promise) inflight = null; };
    void promise.then(clear, clear);
  }
  return inflight.promise;
}

/** Player IDs sitting at rank 1 on any leaderboard. Used to unlock the VIP theme. */
export async function getLeaderboardWinnerIds(): Promise<Set<string>> {
  try {
    const data = await getLeaderboards();
    return new Set(data.vipWinnerIds ?? []);
  } catch (e) {
    // A leaderboard problem must never break sign-in or the session check.
    console.error("leaderboard winners", e);
    return new Set();
  }
}
