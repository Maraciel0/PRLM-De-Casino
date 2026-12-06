import { desc, eq, gte, lt, sql } from "drizzle-orm";
import { db, type Tx } from "./db";
import { pokerChat, pokerHands, pokerTables, users } from "./db/schema";
import { HttpError, type SessionUser } from "./auth";
import { applyDelta } from "./wallet";
import { getSettings } from "./settings";
import { isPaused, pausedList } from "./games";
import { assertCanBet } from "./liability";
import { utcDayStart, nextUtcReset } from "./chat";
import {
  ACTION_MS, BIG_BLIND, MAX_BUY_IN, MIN_BUY_IN, SEATS, SITTING_OUT_LEAVE_MS, SMALL_BLIND, POKER_RAKE_BPS,
  PokerError, act, chipsOnTable, emptyTable, foldOut, tick,
  type Action, type TableState,
} from "./poker";

export const MAIN_TABLE = "main";
export type TableId = typeof MAIN_TABLE;
/** How an operator's seat is backed: their own play gold, or the house's real gold. */
export type OperatorMode = "play" | "house";
export const IDLE_CASHOUT_NOTE = "Returned from the poker table after 2 hours without playing";

let ready: Promise<void> | null = null;

/** Creates the poker tables on first use, so no migration has to be run. */
export function ensurePokerTables(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS poker_tables (
        id text PRIMARY KEY, state jsonb NOT NULL, chips bigint NOT NULL DEFAULT 0,
        updated_at timestamptz NOT NULL DEFAULT now())`);
      await db.execute(sql`CREATE TABLE IF NOT EXISTS poker_hands (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), table_id text NOT NULL, hand_no integer NOT NULL,
        pot bigint NOT NULL, rake bigint NOT NULL, winners jsonb NOT NULL, board jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now())`);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS poker_hands_table_idx ON poker_hands (table_id, created_at)`);
      await db.execute(sql`ALTER TABLE poker_hands ADD COLUMN IF NOT EXISTS house_net bigint NOT NULL DEFAULT 0`);
      await db.execute(sql`ALTER TABLE poker_hands ADD COLUMN IF NOT EXISTS house_in bigint NOT NULL DEFAULT 0`);
      await db.execute(sql`ALTER TABLE poker_hands ADD COLUMN IF NOT EXISTS nets jsonb NOT NULL DEFAULT '[]'::jsonb`);
      await db.execute(sql`CREATE TABLE IF NOT EXISTS poker_chat (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS poker_chat_created_idx ON poker_chat (created_at)`);
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

type Stored = TableState & { recordedNo?: number; paused?: boolean };

/**
 * Load the table under a row lock, run timeouts and start hands, apply `fn`, settle any money owed,
 * record finished hands and save. Everything happens in one transaction, so two players can never
 * act on the same state.
 */
async function withTable<T>(tableId: TableId, userId: string | null, fn: (s: Stored, tx: Tx, now: number) => Promise<T> | T): Promise<{ state: Stored; out: T }> {
  await ensurePokerTables();
  return db.transaction(async (tx) => {
    await tx.insert(pokerTables).values({ id: tableId, state: emptyTable() }).onConflictDoNothing();
    const [row] = await tx.select().from(pokerTables).where(eq(pokerTables.id, tableId)).for("update").limit(1);
    const s = row.state as Stored;
    s.owed ??= [];
    const now = Date.now();

    const me = userId ? s.seats.findIndex((x) => x?.userId === userId) : -1;
    if (me >= 0) s.seats[me]!.lastSeen = now;

    // While poker is paused, hands in progress finish but no new hand is dealt.
    const { pausedGames } = await getSettings();
    const noNewHands = isPaused(pausedList(pausedGames), "poker");
    s.paused = noNewHands;
    tick(s, now, { noNewHands });
    await recordHand(tx, s, tableId);
    const out = await fn(s, tx, now);
    await recordHand(tx, s, tableId);

    // After 2 hours without playing, a player leaves the table: their chips go back to their wallet,
    // with a note in their wallet history saying why.
    for (let i = 0; i < SEATS; i++) {
      const seat = s.seats[i];
      const inHand = s.hand?.players.some((p) => p.seat === i && !p.folded);
      if (seat && seat.sittingOut && seat.sitOutSince !== null && now - seat.sitOutSince > SITTING_OUT_LEAVE_MS && !inHand) {
        if (seat.stack > 0 && !seat.house) await applyDelta(tx, seat.userId, seat.stack, "poker_idle_cashout", IDLE_CASHOUT_NOTE);
        s.log = [...s.log, { at: now, text: `${seat.handle} left after 2 hours without playing; chips returned to their wallet` }].slice(-30);
        s.seats[i] = null;
      }
    }
    // House chips owed back simply return to the house; everyone else's go to their wallet.
    for (const o of s.owed) if (!o.house) await applyDelta(tx, o.userId, o.amount, "poker_cashout", tableId);
    s.owed = [];

    await tx.update(pokerTables).set({ state: s, chips: chipsOnTable(s), updatedAt: new Date(now) })
      .where(eq(pokerTables.id, tableId));
    return { state: s, out };
  });
}

async function recordHand(tx: Tx, s: Stored, tableId: TableId) {
  const r = s.lastResult;
  if (!r || (s.recordedNo ?? 0) >= r.no) return;
  s.recordedNo = r.no;
  await tx.insert(pokerHands).values({
    tableId, handNo: r.no, pot: r.pot, rake: r.rake, houseNet: r.houseNet ?? 0, houseIn: r.houseIn ?? 0, nets: r.nets ?? [],
    winners: r.winners.map((w) => ({ userId: w.userId, handle: w.handle, amount: w.amount, label: w.label, play: !!w.play, house: !!w.house })),
    board: r.board,
  });
}

// ------------------------------------------------------------------ the view each player gets

/** What one viewer may see: their own hole cards only, everyone's cards at showdown. */
export function viewFor(s: Stored, userId: string | null, table: TableId = MAIN_TABLE) {
  const h = s.hand;
  const mySeat = userId ? s.seats.findIndex((x) => x?.userId === userId) : -1;
  const shownAt = new Map((s.lastResult?.shown ?? []).map((x) => [x.seat, x]));
  const seats = s.seats.map((x, i) => {
    if (!x) return null;
    const p = h?.players.find((q) => q.seat === i && q.userId === x.userId);
    const mine = i === mySeat;
    const shown = !h ? shownAt.get(i) : undefined;
    return {
      seat: i, handle: x.handle, stack: x.stack, sittingOut: x.sittingOut, isYou: mine, play: !!x.play, house: !!x.house,
      inHand: !!p, folded: p?.folded ?? false, allIn: p?.allIn ?? false, bet: p?.bet ?? 0,
      cards: p && !p.folded ? (mine ? p.hole : null) : shown ? shown.cards : null,
      hasCards: !!p && !p.folded,
      shownLabel: shown?.label ?? null,
    };
  });
  const me = h?.players.find((p) => p.seat === mySeat);
  const myStack = mySeat >= 0 ? s.seats[mySeat]!.stack : 0;
  const myTurn = !!h && h.toAct === mySeat && !!me;
  return {
    serverNow: Date.now(),
    table,
    limits: { minBuyIn: MIN_BUY_IN, maxBuyIn: MAX_BUY_IN, smallBlind: SMALL_BLIND, bigBlind: BIG_BLIND, rakeBps: POKER_RAKE_BPS, actionMs: ACTION_MS, seats: SEATS },
    seats,
    mySeat: mySeat >= 0 ? mySeat : null,
    hand: h ? {
      no: h.no, stage: h.stage, board: h.board, dealer: h.dealer, sbSeat: h.sbSeat, bbSeat: h.bbSeat,
      pot: h.players.reduce((a, p) => a + p.total, 0),
      playPot: h.players.reduce((a, p) => a + (p.play ? p.total : 0), 0), toAct: h.toAct, deadline: h.deadline, currentBet: h.currentBet,
    } : null,
    you: myTurn && me ? {
      toCall: Math.min(h!.currentBet - me.bet, myStack),
      canCheck: me.bet >= h!.currentBet,
      minRaiseTo: Math.min(h!.currentBet + h!.minRaise, me.bet + myStack),
      maxRaiseTo: me.bet + myStack,
      bet: me.bet,
    } : null,
    lastResult: !h && s.lastResult ? {
      ...s.lastResult,
      winners: s.lastResult.winners.map(({ userId: _id, ...w }) => w), // keep account ids private
    } : null,
    nextHandAt: s.nextHandAt,
    dealer: s.dealer,
    log: s.log.slice(-12),
  };
}

export type PokerView = ReturnType<typeof viewFor>;

// ------------------------------------------------------------------ requests

export async function getPokerState(user: SessionUser | null, table: TableId = MAIN_TABLE) {
  const { state } = await withTable(table, user?.id ?? null, () => null);
  return viewFor(state, user?.id ?? null, table);
}

export type PokerRequest =
  | { action: "sit"; seat: number; amount: number; mode?: OperatorMode }
  | { action: "mode"; mode: OperatorMode }
  | { action: "topup"; amount: number }
  | { action: "leave" } | { action: "sitout" } | { action: "back" }
  | { action: "fold" } | { action: "check" } | { action: "call" } | { action: "allin" }
  | { action: "raise"; to: number };

export async function pokerAction(user: SessionUser, req: PokerRequest, table: TableId = MAIN_TABLE) {
  // Operators choose how their seat is backed (and can switch between hands):
  //  - "play": their own play gold (lib/play-money.ts), sealed off from players' gold by the engine;
  //  - "house": the house's real gold. It doesn't come from or go to their wallet; players can win it,
  //    and anything it wins is house profit.
  const operator = user.role === "operator";
  const wantsHouse = operator && (req.action === "sit" || req.action === "mode") && req.mode === "house";
  if (req.action === "mode" && !operator) throw new HttpError(403, "Only operators choose how their seat is backed");
  if ((req.action === "sit" || req.action === "topup") && !operator) {
    if (!user.linked) throw new HttpError(409, "Link your account first");
  }
  if (req.action === "sit" || req.action === "topup" || wantsHouse) await assertCanBet("poker");
  const { state } = await withTable(table, user.id, async (s, tx, now) => {
    const mine = s.seats.findIndex((x) => x?.userId === user.id);
    try {
      switch (req.action) {
        case "sit": {
          if (mine >= 0) throw new HttpError(409, "You already have a seat");
          if (req.seat < 0 || req.seat >= SEATS || s.seats[req.seat]) throw new HttpError(409, "That seat is taken");
          if (req.amount < MIN_BUY_IN || req.amount > MAX_BUY_IN) throw new HttpError(400, `Buy in for ${MIN_BUY_IN / 10_000} to ${MAX_BUY_IN / 10_000} chips`);
          const house = operator && req.mode === "house";
          if (!house) await applyDelta(tx, user.id, -req.amount, "poker_buyin", table);
          s.seats[req.seat] = {
            userId: user.id, handle: user.handle ?? "Player", stack: req.amount, sittingOut: false,
            lastSeen: now, sitOutSince: null, play: operator && !house, house,
          };
          s.log = [...s.log, { at: now, text: `${user.handle ?? "Player"} sits down with ${req.amount / 10_000} ${house ? "chips for the house" : operator ? "play chips" : "chips"}` }].slice(-30);
          tick(s, now, { noNewHands: s.paused }); // may start a hand now that there are enough players
          return;
        }
        case "topup": {
          if (mine < 0) throw new HttpError(409, "Take a seat first");
          if (s.hand?.players.some((p) => p.seat === mine && !p.folded)) throw new HttpError(409, "Add chips between hands");
          const seat = s.seats[mine]!;
          if (seat.stack + req.amount > MAX_BUY_IN) throw new HttpError(400, `A stack can hold at most ${MAX_BUY_IN / 10_000} chips`);
          if (!seat.house) await applyDelta(tx, user.id, -req.amount, "poker_buyin", table);
          seat.stack += req.amount;
          return;
        }
        case "mode": {
          if (mine < 0) throw new HttpError(409, "Take a seat first");
          if (s.hand?.players.some((p) => p.seat === mine)) throw new HttpError(409, "Switch between hands");
          const seat = s.seats[mine]!;
          const house = req.mode === "house";
          if (!!seat.house === house) return;
          // Cash the stack out under the old backing and back it again under the new one.
          if (house) await applyDelta(tx, user.id, seat.stack, "poker_cashout", table); // play gold back to the wallet
          else await applyDelta(tx, user.id, -seat.stack, "poker_buyin", table);       // play gold from the wallet
          seat.house = house; seat.play = !house;
          s.log = [...s.log, { at: now, text: `${seat.handle} now plays ${house ? "for the house" : "with play gold"}` }].slice(-30);
          return;
        }
        case "leave": {
          if (mine < 0) return;
          foldOut(s, mine, now, "left the table");
          const seat = s.seats[mine]!;
          if (seat.stack > 0 && !seat.house) await applyDelta(tx, user.id, seat.stack, "poker_cashout", table);
          s.seats[mine] = null;
          s.log = [...s.log, { at: now, text: `${seat.handle} leaves the table` }].slice(-30);
          return;
        }
        case "sitout": {
          if (mine < 0) throw new HttpError(409, "Take a seat first");
          s.seats[mine]!.sittingOut = true; s.seats[mine]!.sitOutSince = now;
          return;
        }
        case "back": {
          if (mine < 0) throw new HttpError(409, "Take a seat first");
          const seat = s.seats[mine]!;
          if (seat.stack < BIG_BLIND) throw new HttpError(409, "Add chips to keep playing");
          seat.sittingOut = false; seat.sitOutSince = null;
          tick(s, now, { noNewHands: s.paused });
          return;
        }
        default: {
          if (mine < 0) throw new HttpError(409, "Take a seat first");
          const a: Action = req.action === "raise" ? { type: "raise", to: req.to } : { type: req.action };
          act(s, mine, a, now);
        }
      }
    } catch (e) {
      if (e instanceof PokerError) throw new HttpError(409, e.message);
      throw e;
    }
  });
  return viewFor(state, user.id, table);
}

// ------------------------------------------------------------------ figures for the house

/** Chips held at poker tables for players. They are players' gold, so they count as owed. */
export async function pokerChipsHeld(): Promise<number> {
  await ensurePokerTables();
  const [r] = await db.select({ s: sql<number>`coalesce(sum(${pokerTables.chips}), 0)::bigint` }).from(pokerTables);
  return Number(r?.s ?? 0);
}

export async function pokerStats() {
  await ensurePokerTables();
  const [r] = await db.select({
    rounds: sql<number>`count(*)::int`,
    pot: sql<number>`coalesce(sum(${pokerHands.pot}), 0)::bigint`,
    rake: sql<number>`coalesce(sum(${pokerHands.rake}), 0)::bigint`,
    houseNet: sql<number>`coalesce(sum(${pokerHands.houseNet}), 0)::bigint`,
  }).from(pokerHands);
  return { rounds: Number(r?.rounds ?? 0), pot: Number(r?.pot ?? 0), rake: Number(r?.rake ?? 0), houseNet: Number(r?.houseNet ?? 0) };
}

// ------------------------------------------------------------------ the poker room's chat

let cleanedDay = "";
export async function getPokerChat() {
  await ensurePokerTables();
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  if (cleanedDay !== day) {
    cleanedDay = day;
    try { await db.delete(pokerChat).where(lt(pokerChat.createdAt, utcDayStart(now))); } catch (e) { console.error("poker chat cleanup", e); }
  }
  const rows = await db.select({
    id: pokerChat.id, body: pokerChat.body, createdAt: pokerChat.createdAt, handle: users.handle, role: users.role,
  }).from(pokerChat).innerJoin(users, eq(users.id, pokerChat.userId))
    .where(gte(pokerChat.createdAt, utcDayStart(now)))
    .orderBy(desc(pokerChat.createdAt), desc(pokerChat.id)).limit(200);
  return { messages: rows.map((r) => ({ ...r, handle: r.handle ?? "Player" })).reverse(), resetAt: nextUtcReset(now).toISOString() };
}

export async function addPokerChat(userId: string, body: string) {
  await ensurePokerTables();
  const [row] = await db.insert(pokerChat).values({ userId, body }).returning({ id: pokerChat.id, createdAt: pokerChat.createdAt });
  return row;
}


