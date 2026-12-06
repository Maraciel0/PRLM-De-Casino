import { db } from "./db";
import { wallets, transfers } from "./db/schema";
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { getSettings } from "./settings";
import { HttpError } from "./auth";
import { isPaused, pausedList, pausedName, type GameId } from "./games";
import { isPlayMoney, isRealMoney } from "./play-money";
import { ensureFeeColumns } from "./fees";
import { pokerChipsHeld } from "./poker-store";

/**
 * Gold actually on hand: what players' confirmed deposits brought in (amount + fee - export tax)
 * minus paid withdrawals. Operator play money is left out.
 */
export async function getTreasury(): Promise<number> {
  await ensureFeeColumns();
  const [d] = await db.select({ s: sql<number>`coalesce(sum(${transfers.amount} + ${transfers.fee} - ${transfers.tax}), 0)::bigint` })
    .from(transfers)
    .where(and(eq(transfers.direction, "deposit"), eq(transfers.status, "confirmed"), isRealMoney(transfers.userId)));

  const [w] = await db.select({ s: sql<number>`coalesce(sum(${transfers.amount}), 0)::bigint` })
    .from(transfers)
    .where(and(eq(transfers.direction, "withdraw"), eq(transfers.status, "paid"), isRealMoney(transfers.userId)));

  return Number(d?.s ?? 0) - Number(w?.s ?? 0);
}

/** Balances owed to players (wallets and poker chips), plus withdrawals committed but not yet sent. Operator play money is left out. */
export async function getLiability(): Promise<{ owed: number; held: number; total: number }> {
  const [w] = await db.select({ s: sql<number>`coalesce(sum(${wallets.balance}), 0)::bigint` }).from(wallets)
    .where(isRealMoney(wallets.userId));
  const [h] = await db.select({ s: sql<number>`coalesce(sum(${transfers.amount}), 0)::bigint` })
    .from(transfers)
    .where(and(eq(transfers.direction, "withdraw"), inArray(transfers.status, ["held", "awaiting_operator"]), isRealMoney(transfers.userId)));

  // Chips at the poker table are players' gold too (operators can't sit down), so they are owed.
  const poker = await pokerChipsHeld().catch(() => 0);
  const owed = Number(w?.s ?? 0) + poker, held = Number(h?.s ?? 0);
  return { owed, held, total: owed + held };
}

/** Deposit fees charged and export tax lost on players' confirmed deposits: all time, or confirmed within a window. */
export async function getFeeTotals(w?: { start: Date; end: Date }): Promise<{ fees: number; tax: number }> {
  await ensureFeeColumns();
  const [r] = await db.select({
    fees: sql<number>`coalesce(sum(${transfers.fee}), 0)::bigint`,
    tax: sql<number>`coalesce(sum(${transfers.tax}), 0)::bigint`,
  }).from(transfers)
    .where(and(
      eq(transfers.direction, "deposit"), eq(transfers.status, "confirmed"), isRealMoney(transfers.userId),
      w ? and(gte(transfers.updatedAt, w.start), lt(transfers.updatedAt, w.end)) : undefined,
    ));
  return { fees: Number(r?.fees ?? 0), tax: Number(r?.tax ?? 0) };
}

/** Play gold currently held by operators. Shown for reference; never counted as the house's money. */
export async function getPlayMoney(): Promise<number> {
  const [w] = await db.select({ s: sql<number>`coalesce(sum(${wallets.balance}), 0)::bigint` }).from(wallets)
    .where(isPlayMoney(wallets.userId));
  return Number(w?.s ?? 0);
}

/** House profit and loss. Positive means the house is ahead. */
export async function getPL(): Promise<number> {
  const [t, l] = await Promise.all([getTreasury(), getLiability()]);
  return t - l.total;
}

/** Refuses a new bet while the tables, this game or this part of it are paused, or past the stop-loss. */
export async function assertCanBet(game?: GameId, part?: string) {
  const s = await getSettings();
  if (s.paused) throw new HttpError(423, "Tables are paused by the house");
  if (game && isPaused(pausedList(s.pausedGames), game, part)) {
    throw new HttpError(423, `${pausedName(game, part)} is paused by the house`);
  }

  const [t, l] = await Promise.all([getTreasury(), getLiability()]);
  if (l.total - t > s.stopLossLiability) {
    throw new HttpError(423, "Stop-loss reached — tables paused");
  }
  return s;
}
