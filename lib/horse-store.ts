import { and, asc, desc, eq, gte, lt, ne, sql } from "drizzle-orm";
import { db } from "./db";
import { audit, horseBets, horseRaces, horseResults, horseTracks, horses, wallets } from "./db/schema";
import { HttpError } from "./auth";
import { assertCanBet } from "./liability";
import { formatAmount } from "./money";
import { hashSeed, newSeed, rollFloat } from "./fair";
import { applyDelta } from "./wallet";
import { isRealMoney } from "./play-money";
import { invalidateLeaderboards } from "./leaderboard";
import {
  DEFAULT_HORSES, DEFAULT_TRACKS, HORSE_MIN_BET, WONDER_BONUS, WONDER_IDS,
  baseScore, dateKey, finalScore, houseCut, payoutFor, raceEnd, raceStart,
  scheduleAt, weekdayOf,
  type Distance, type Schedule, type Slope, type Surface,
} from "./horse-rules";
import { weekWindow, type WeekWindow } from "./week";

type TrackRow = typeof horseTracks.$inferSelect;
type HorseRow = typeof horses.$inferSelect;
type RaceRow = typeof horseRaces.$inferSelect;

export type HorseConfigPayload = {
  tracks: Array<{ id: string; name: string; weekday: number; slope: Slope; surface: Surface; distance: Distance }>;
  horses: Array<{
    id: string; trackId: string; wonderId: number; name: string; speed: number;
    hilly: number; flat: number; concrete: number; sandy: number;
    grassy: number; snowy: number; long: number; short: number;
  }>;
};

const TABLE_SQL = [
  `CREATE TABLE IF NOT EXISTS horse_tracks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, weekday integer NOT NULL, slope text NOT NULL, surface text NOT NULL, distance text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE UNIQUE INDEX IF NOT EXISTS horse_tracks_weekday_key ON horse_tracks (weekday)` ,
  `CREATE TABLE IF NOT EXISTS horses (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), track_id uuid NOT NULL REFERENCES horse_tracks(id) ON DELETE CASCADE, wonder_id integer NOT NULL, name text NOT NULL, hilly integer NOT NULL DEFAULT 0, flat integer NOT NULL DEFAULT 0, concrete integer NOT NULL DEFAULT 0, sandy integer NOT NULL DEFAULT 0, grassy integer NOT NULL DEFAULT 0, snowy integer NOT NULL DEFAULT 0, long integer NOT NULL DEFAULT 0, short integer NOT NULL DEFAULT 0, speed integer NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS horses_track_idx ON horses (track_id)` ,
  `CREATE UNIQUE INDEX IF NOT EXISTS horses_wonder_id_key ON horses (wonder_id)` ,
  `CREATE TABLE IF NOT EXISTS horse_races (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), race_date text, track_id uuid NOT NULL REFERENCES horse_tracks(id), is_test boolean NOT NULL DEFAULT false, status text NOT NULL DEFAULT ${String.fromCharCode(39)}scheduled${String.fromCharCode(39)}, wonder_id integer, server_seed text NOT NULL, server_seed_hash text NOT NULL, nonce integer NOT NULL DEFAULT 0, winner_horse_id uuid REFERENCES horses(id) ON DELETE SET NULL, total_pool bigint NOT NULL DEFAULT 0, winning_pool bigint NOT NULL DEFAULT 0, house_cut bigint NOT NULL DEFAULT 0, started_at timestamptz, finished_at timestamptz, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE UNIQUE INDEX IF NOT EXISTS horse_races_date_key ON horse_races (race_date)` ,
  `CREATE INDEX IF NOT EXISTS horse_races_track_idx ON horse_races (track_id, created_at)` ,
  `CREATE TABLE IF NOT EXISTS horse_bets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), race_id uuid NOT NULL REFERENCES horse_races(id) ON DELETE CASCADE, horse_id uuid NOT NULL REFERENCES horses(id) ON DELETE CASCADE, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, amount bigint NOT NULL, idempotency_key text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS horse_bets_race_idx ON horse_bets (race_id)` ,
  `CREATE INDEX IF NOT EXISTS horse_bets_user_idx ON horse_bets (user_id, created_at)` ,
  `CREATE INDEX IF NOT EXISTS horse_bets_horse_idx ON horse_bets (race_id, horse_id)` ,
  `CREATE TABLE IF NOT EXISTS horse_results (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), race_id uuid NOT NULL REFERENCES horse_races(id) ON DELETE CASCADE, horse_id uuid NOT NULL REFERENCES horses(id) ON DELETE CASCADE, position integer NOT NULL, base_score integer NOT NULL, wonder1 bigint NOT NULL DEFAULT 0, wonder2 integer NOT NULL DEFAULT 0, score bigint NOT NULL, won boolean NOT NULL DEFAULT false)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS horse_results_race_horse_key ON horse_results (race_id, horse_id)` ,
  `CREATE INDEX IF NOT EXISTS horse_results_horse_idx ON horse_results (horse_id)` ,
];

let ready: Promise<void> | null = null;

export function ensureHorseData(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      for (const stmt of TABLE_SQL) await db.execute(sql.raw(stmt));
      await seedDefaults();
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

async function seedDefaults() {
  await db.transaction(async (tx) => {
    const existingTracks = await tx.select({ weekday: horseTracks.weekday }).from(horseTracks);
    const haveWeekday = new Set(existingTracks.map((t) => t.weekday));
    for (const t of DEFAULT_TRACKS) {
      if (!haveWeekday.has(t.weekday)) await tx.insert(horseTracks).values(t).onConflictDoNothing();
    }

    const allTracks = await tx.select().from(horseTracks);
    const byWeekday = new Map(allTracks.map((t) => [t.weekday, t]));
    const existingHorses = await tx.select({ wonderId: horses.wonderId }).from(horses);
    const haveWonder = new Set(existingHorses.map((h) => h.wonderId));
    for (const def of DEFAULT_HORSES) {
      if (haveWonder.has(def.wonderId)) continue;
      const track = byWeekday.get(def.weekday);
      if (!track) continue;
      const { weekday, ...values } = def;
      await tx.insert(horses).values({ ...values, trackId: track.id }).onConflictDoNothing();
      haveWonder.add(def.wonderId);
    }
  });
}

async function configRows() {
  const [trackRows, horseRows] = await Promise.all([
    db.select().from(horseTracks).orderBy(asc(horseTracks.weekday)),
    db.select().from(horses).orderBy(asc(horses.wonderId)),
  ]);
  return { trackRows, horseRows };
}

export async function getAdminConfig() {
  await ensureHorseData();
  const { trackRows, horseRows } = await configRows();
  return { tracks: trackRows, horses: horseRows };
}

export async function saveHorseConfig(payload: HorseConfigPayload, operatorId: string) {
  await ensureHorseData();
  await db.transaction(async (tx) => {
    const [trackIds, horseIds] = await Promise.all([
      tx.select({ id: horseTracks.id }).from(horseTracks),
      tx.select({ id: horses.id }).from(horses),
    ]);
    const trackSet = new Set(trackIds.map((r) => r.id));
    const horseSet = new Set(horseIds.map((r) => r.id));
    if (payload.tracks.some((t) => !trackSet.has(t.id))) throw new HttpError(400, "Unknown track");
    if (payload.horses.some((h) => !horseSet.has(h.id))) throw new HttpError(400, "Unknown horse");
    if (payload.horses.some((h) => !trackSet.has(h.trackId))) throw new HttpError(400, "Unknown horse track");

    for (const t of payload.tracks) {
      await tx.update(horseTracks).set({ ...t, updatedAt: new Date() }).where(eq(horseTracks.id, t.id));
    }
    for (const h of payload.horses) {
      await tx.update(horses).set({ ...h, updatedAt: new Date() }).where(eq(horses.id, h.id));
    }
    await tx.insert(audit).values({
      operatorId, action: "horse.config.save", target: "horse_tracks",
      detail: { tracks: payload.tracks.length, horses: payload.horses.length },
    });
  });
  return getAdminConfig();
}

async function getOrCreateRace(key: string): Promise<RaceRow> {
  await ensureHorseData();
  const { trackRows } = await configRows();
  const track = trackRows.find((t) => t.weekday === weekdayOf(key));
  if (!track) throw new Error("No track for that day");
  const seed = newSeed();
  const [inserted] = await db.insert(horseRaces).values({
    raceDate: key, trackId: track.id, status: "scheduled",
    serverSeed: seed, serverSeedHash: hashSeed(seed),
  }).onConflictDoNothing().returning();
  if (inserted) return inserted;
  const [row] = await db.select().from(horseRaces)
    .where(and(eq(horseRaces.raceDate, key), eq(horseRaces.isTest, false))).limit(1);
  if (!row) throw new Error("Horse race missing");
  return row;
}

type Outcome = {
  horseId: string; baseScore: number; wonder1: number; wonder2: number; score: number;
  position: number; won: boolean;
};

function outcomeFor(track: TrackRow, allHorses: HorseRow[], stakes: Map<string, number>, wonderId: number): Outcome[] {
  const traits = { slope: track.slope as Slope, surface: track.surface as Surface, distance: track.distance as Distance };
  const scored = allHorses.map((h) => {
    const wonder1 = Math.floor((stakes.get(h.id) ?? 0) / 2);
    const wonder2 = h.wonderId === wonderId ? WONDER_BONUS : 0;
    const base = baseScore(h, traits);
    return { horseId: h.id, wonderId: h.wonderId, speed: h.speed, baseScore: base, wonder1, wonder2, score: finalScore(base, wonder1, wonder2) };
  });
  scored.sort((a, b) => b.score - a.score || b.speed - a.speed || a.wonderId - b.wonderId);
  return scored.map((r, i) => ({
    horseId: r.horseId, baseScore: r.baseScore, wonder1: r.wonder1,
    wonder2: r.wonder2, score: r.score, position: i + 1, won: i === 0,
  }));
}

async function resolveRace(key: string, now: Date) {
  const [row] = await db.select().from(horseRaces)
    .where(and(eq(horseRaces.raceDate, key), eq(horseRaces.isTest, false))).limit(1);
  if (!row || row.status !== "scheduled") return;

  await db.transaction(async (tx) => {
    const [race] = await tx.select().from(horseRaces).where(eq(horseRaces.id, row.id)).for("update").limit(1);
    if (!race || race.status !== "scheduled") return;

    const { trackRows, horseRows } = await configRows();
    const track = trackRows.find((t) => t.id === race.trackId);
    const trackHorses = horseRows.filter((h) => h.trackId === race.trackId);
    if (!track || trackHorses.length === 0) throw new Error("Horse race configuration missing");

    // Only players' gold forms the pool and nudges the race. Operator play money is settled
    // separately in settleRace, so it can neither fund player winnings nor steer the result.
    const stakeRows = await tx.select({
      horseId: horseBets.horseId,
      amount: sql<number>`coalesce(sum(${horseBets.amount}), 0)::bigint`,
    }).from(horseBets).where(and(eq(horseBets.raceId, race.id), isRealMoney(horseBets.userId))).groupBy(horseBets.horseId);
    const stakes = new Map(stakeRows.map((r) => [r.horseId, Number(r.amount)]));
    const wonder = rollFloat(race.serverSeed, `horse:${race.raceDate ?? key}`, race.nonce);
    const wonderId = WONDER_IDS[Math.floor(wonder * WONDER_IDS.length)];
    const results = outcomeFor(track, trackHorses, stakes, wonderId);
    const winner = results[0];
    const total = [...stakes.values()].reduce((a, b) => a + b, 0);
    const winningPool = stakes.get(winner.horseId) ?? 0;

    await tx.insert(horseResults).values(results.map((r) => ({
      raceId: race.id, ...r,
    }))).onConflictDoNothing();
    await tx.update(horseRaces).set({
      status: "running", wonderId, winnerHorseId: winner.horseId,
      totalPool: total, winningPool, houseCut: houseCut(total), startedAt: now,
    }).where(eq(horseRaces.id, race.id));
  });
}

async function settleRace(key: string, now: Date) {
  const [row] = await db.select().from(horseRaces)
    .where(and(eq(horseRaces.raceDate, key), eq(horseRaces.isTest, false))).limit(1);
  if (!row || row.status !== "running") return;

  await db.transaction(async (tx) => {
    const [race] = await tx.select().from(horseRaces).where(eq(horseRaces.id, row.id)).for("update").limit(1);
    if (!race || race.status !== "running" || !race.winnerHorseId) return;

    // Players share the real pool (players' stakes only, stored on the race).
    const distributable = race.totalPool - race.houseCut;
    const winners = await tx.select({ userId: horseBets.userId, amount: horseBets.amount })
      .from(horseBets)
      .where(and(eq(horseBets.raceId, race.id), eq(horseBets.horseId, race.winnerHorseId), isRealMoney(horseBets.userId)));
    for (const bet of winners) {
      const payout = payoutFor(distributable, race.winningPool, bet.amount);
      if (payout > 0) await applyDelta(tx, bet.userId, payout, "horse_win", race.id);
    }

    // Operators' play-money bets are paid in play money at the odds of a pool that includes
    // every bet, so their results feel real. None of it comes out of, or goes into, the real pool.
    const opWinners = await tx.select({ userId: horseBets.userId, amount: horseBets.amount })
      .from(horseBets)
      .where(and(eq(horseBets.raceId, race.id), eq(horseBets.horseId, race.winnerHorseId), sql`not ${isRealMoney(horseBets.userId)}`));
    if (opWinners.length) {
      const [all] = await tx.select({
        total: sql<number>`coalesce(sum(${horseBets.amount}), 0)::bigint`,
        winning: sql<number>`coalesce(sum(case when ${horseBets.horseId} = ${race.winnerHorseId} then ${horseBets.amount} else 0 end), 0)::bigint`,
      }).from(horseBets).where(eq(horseBets.raceId, race.id));
      const allTotal = Number(all?.total ?? 0);
      const allWinning = Number(all?.winning ?? 0);
      for (const bet of opWinners) {
        const payout = payoutFor(allTotal - houseCut(allTotal), allWinning, bet.amount);
        if (payout > 0) await applyDelta(tx, bet.userId, payout, "horse_win", race.id);
      }
    }
    await tx.update(horseRaces).set({ status: "finished", finishedAt: now }).where(eq(horseRaces.id, race.id));
  });
  invalidateLeaderboards();
}

async function syncRaces(schedule: Schedule, now: Date) {
  const today = dateKey(now);
  await getOrCreateRace(today);

  // A quiet site must not strand yesterday's race.

  const overdue = await db.select({ raceDate: horseRaces.raceDate, status: horseRaces.status })
    .from(horseRaces)
    .where(and(eq(horseRaces.isTest, false), ne(horseRaces.status, "finished"), lt(horseRaces.raceDate, today)))
    .orderBy(asc(horseRaces.raceDate));
  for (const row of overdue) {
    const key = row.raceDate;
    if (!key) continue;
    if (row.status === "scheduled") await resolveRace(key, now);
    await settleRace(key, now);
  }

  if (now >= raceStart(today)) await resolveRace(today, now);
  if (now >= raceEnd(today)) await settleRace(today, now);
  if (schedule.targetDate !== today) await getOrCreateRace(schedule.targetDate);
}

/** Finalise overdue real races without needing the race page to be open. */
export async function syncHorseRaces(now = new Date()) {
  await syncRaces(scheduleAt(now), now);
}

export async function placeBet(userId: string, horseId: string, amount: number, idempotencyKey: string, now = new Date()) {
  await ensureHorseData();
  const schedule = scheduleAt(now);
  if (!schedule.bettingOpen) throw new HttpError(409, "Betting is closed");
  await assertCanBet("horses");
  if (amount < HORSE_MIN_BET) throw new HttpError(400, `Minimum bet is ${formatAmount(HORSE_MIN_BET)}`);

  const { trackRows, horseRows } = await configRows();
  const track = trackRows.find((t) => t.weekday === weekdayOf(schedule.targetDate));
  const horse = horseRows.find((h) => h.id === horseId);
  if (!track || !horse || horse.trackId !== track.id) throw new HttpError(400, "That horse is not running");
  const race = await getOrCreateRace(schedule.targetDate);
  if (race.status !== "scheduled") throw new HttpError(409, "Betting is closed");

  const out = await db.transaction(async (tx) => {
    const [inserted] = await tx.insert(horseBets).values({
      raceId: race.id, horseId, userId, amount, idempotencyKey,
    }).onConflictDoNothing().returning();
    if (!inserted) {
      const [existing] = await tx.select().from(horseBets).where(eq(horseBets.idempotencyKey, idempotencyKey)).limit(1);
      const [w] = await tx.select({ b: wallets.balance }).from(wallets).where(eq(wallets.userId, userId)).limit(1);
      return { bet: existing, balance: w?.b ?? 0, duplicate: true };
    }
    await applyDelta(tx, userId, -amount, "horse_bet", race.id);
    const [w] = await tx.select({ b: wallets.balance }).from(wallets).where(eq(wallets.userId, userId)).limit(1);
    return { bet: inserted, balance: w?.b ?? 0, duplicate: false };
  });
  invalidateLeaderboards();
  return out;
}

async function resultsFor(raceId: string, secrets = false) {
  const rows = await db.select({
    position: horseResults.position, horseId: horseResults.horseId, name: horses.name,
    baseScore: horseResults.baseScore, wonder1: horseResults.wonder1,
    wonder2: horseResults.wonder2, score: horseResults.score, won: horseResults.won,
  }).from(horseResults).innerJoin(horses, eq(horses.id, horseResults.horseId))
    .where(eq(horseResults.raceId, raceId)).orderBy(asc(horseResults.position));
  return rows.map((r) => secrets ? { ...r, horseName: r.name } : {
    position: r.position, horseId: r.horseId, horseName: r.name, won: r.won,
  });
}

function racePublic(r: RaceRow) {
  return {
    id: r.id, raceDate: r.raceDate, trackId: r.trackId, isTest: r.isTest, status: r.status,
    serverSeedHash: r.serverSeedHash, totalPool: r.totalPool, winningPool: r.winningPool,
    houseCut: r.houseCut, startedAt: r.startedAt, finishedAt: r.finishedAt,
  };
}

async function lastRaceFor(trackId: string, window?: WeekWindow) {
  const conditions = [
    eq(horseRaces.trackId, trackId),
    eq(horseRaces.isTest, false),
    eq(horseRaces.status, "finished"),
  ];
  if (window) {
    conditions.push(gte(horseRaces.raceDate, window.startKey));
    conditions.push(lt(horseRaces.raceDate, window.endKey));
  }
  const [race] = await db.select().from(horseRaces)
    .where(and(...conditions))
    .orderBy(desc(horseRaces.raceDate)).limit(1);
  if (!race) return null;
  const results = await resultsFor(race.id);
  return { ...racePublic(race), results, winnerName: results.find((r) => r.won)?.horseName ?? null };
}

export async function getPublicState(now = new Date(), userId?: string) {
  await ensureHorseData();
  const schedule = scheduleAt(now);
  await syncRaces(schedule, now);
  const { trackRows, horseRows } = await configRows();
  const track = trackRows.find((t) => t.weekday === weekdayOf(schedule.focusedDate)) ?? trackRows[0];
  const trackHorses = horseRows.filter((h) => h.trackId === track.id);
  if (!track) throw new Error("Horse tracks are not configured");

  const [race] = await db.select().from(horseRaces)
    .where(and(eq(horseRaces.raceDate, schedule.focusedDate), eq(horseRaces.isTest, false))).limit(1);
  let myBets: Array<{ id: string; horseId: string; horseName: string; amount: number }> = [];
  if (userId && race) {
    const rows = await db.select({
      id: horseBets.id, horseId: horseBets.horseId, amount: horseBets.amount, name: horses.name,
    }).from(horseBets).innerJoin(horses, eq(horses.id, horseBets.horseId))
      .where(and(eq(horseBets.raceId, race.id), eq(horseBets.userId, userId)))
      .orderBy(desc(horseBets.createdAt)).limit(20);
    myBets = rows.map((r) => ({ id: r.id, horseId: r.horseId, horseName: r.name, amount: r.amount }));
  }

  const [test] = await db.select().from(horseRaces)
    .where(eq(horseRaces.isTest, true)).orderBy(desc(horseRaces.createdAt)).limit(1);
  return {
    schedule,
    minBet: HORSE_MIN_BET,
    track: { id: track.id, name: track.name, weekday: track.weekday, slope: track.slope, surface: track.surface, distance: track.distance },
    horses: trackHorses.map((h) => ({ id: h.id, name: h.name })),
    race: race ? { ...racePublic(race), results: race.status === "finished" ? await resultsFor(race.id) : [] } : null,
    myBets,
    lastRace: await lastRaceFor(track.id),
    testRace: test ? { ...racePublic(test), results: await resultsFor(test.id) } : null,
  };
}

export async function runTestRace(now = new Date()) {
  await ensureHorseData();
  const schedule = scheduleAt(now);
  const { trackRows, horseRows } = await configRows();
  const track = trackRows.find((t) => t.weekday === weekdayOf(schedule.focusedDate)) ?? trackRows[0];
  const runners = horseRows.filter((h) => h.trackId === track.id);
  if (runners.length === 0) throw new HttpError(409, "Add horses for this track first");

  const seed = newSeed();
  const wonderId = WONDER_IDS[Math.floor(rollFloat(seed, "horse:test", 0) * WONDER_IDS.length)];
  const [race] = await db.insert(horseRaces).values({
    raceDate: null, trackId: track.id, isTest: true, status: "finished", wonderId,
    serverSeed: seed, serverSeedHash: hashSeed(seed), startedAt: now, finishedAt: now,
  }).returning();

  const stakes = new Map(runners.map((h, i) => [
    h.id, HORSE_MIN_BET * (1 + Math.floor(rollFloat(seed, `fake:${i}`, 0) * 12)),
  ]));
  const results = outcomeFor(track, runners, stakes, wonderId);
  const total = [...stakes.values()].reduce((a, b) => a + b, 0);
  const winner = results[0];
  await db.insert(horseResults).values(results.map((r) => ({ raceId: race.id, ...r })));
  await db.update(horseRaces).set({
    totalPool: total, winningPool: stakes.get(winner.horseId) ?? 0,
    houseCut: houseCut(total), winnerHorseId: winner.horseId,
  }).where(eq(horseRaces.id, race.id));

  return {
    race: racePublic(race),
    results: await resultsFor(race.id, true),
    wonderId,
  };
}

/** Remove demo races so the public view is not stuck on an old test result. */
export async function clearTestRaces(operatorId: string) {
  await ensureHorseData();
  const removed = await db.delete(horseRaces)
    .where(eq(horseRaces.isTest, true))
    .returning({ id: horseRaces.id });
  if (removed.length > 0) {
    await db.insert(audit).values({
      operatorId,
      action: "horse.test.clear",
      target: "horse_races",
      detail: { cleared: removed.length },
    });
  }
  return { cleared: removed.length };
}

export async function getHorseLeaderboards() {
  await ensureHorseData();
  const now = new Date();
  await syncHorseRaces(now);
  const window = weekWindow(now);
  const { trackRows, horseRows } = await configRows();
  const statRows = await db.select({
    horseId: horseResults.horseId,
    starts: sql<number>`count(*)::int`,
    wins: sql<number>`coalesce(sum(case when ${horseResults.won} then 1 else 0 end), 0)::int`,
  }).from(horseResults)
    .innerJoin(horseRaces, eq(horseRaces.id, horseResults.raceId))
    .where(and(
      eq(horseRaces.isTest, false),
      eq(horseRaces.status, "finished"),
      gte(horseRaces.raceDate, window.startKey),
      lt(horseRaces.raceDate, window.endKey),
    ))
    .groupBy(horseResults.horseId);
  const stats = new Map(statRows.map((r) => [r.horseId, r]));

  const rate = (h: HorseRow) => {
    const s = stats.get(h.id);
    const starts = Number(s?.starts ?? 0);
    const wins = Number(s?.wins ?? 0);
    return {
      horseId: h.id, horseName: h.name, starts, wins,
      winRate: starts > 0 ? Math.round((wins * 1000) / starts) / 10 : 0,
    };
  };

  const tracks = [] as Array<{
    trackId: string; trackName: string; lastRace: Awaited<ReturnType<typeof lastRaceFor>>;
    horses: ReturnType<typeof rate>[];
  }>;
  for (const track of trackRows) {
    tracks.push({
      trackId: track.id, trackName: track.name,
      lastRace: await lastRaceFor(track.id, window),
      horses: horseRows.filter((h) => h.trackId === track.id).map(rate),
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    weekStart: window.startKey,
    weekEnd: window.endKey,
    tracks,
    overall: horseRows.map(rate).sort((a, b) => b.winRate - a.winRate || b.wins - a.wins || a.horseName.localeCompare(b.horseName)),
  };
}
