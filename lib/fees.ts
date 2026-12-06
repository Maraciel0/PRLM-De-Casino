import { sql } from "drizzle-orm";
import { db } from "./db";

/**
 * Deposit fee and export tax.
 *
 * The fee is a percentage of the deposit: fee = feeBps of D (100 = 1%), rounded down.
 * A player who deposits D sends D + fee in-game. Export tax takes taxBps of (D + fee) in transit,
 * so the house receives D + fee - tax. The player is credited D, and fee - tax is the house's.
 * Both are written onto the transfer when it is confirmed, so later changes to the settings
 * never rewrite past deposits.
 */
/** The fee on a deposit of `amount` units at `feeBps` (100 = 1%). */
export function depositFeeFor(amount: number, feeBps: number): number {
  return Math.floor((amount * feeBps) / 10_000);
}

export function depositCharges(amount: number, fee: number, taxBps: number) {
  const tax = Math.floor(((amount + fee) * taxBps) / 10_000);
  return { fee, tax, received: amount + fee - tax, houseShare: fee - tax };
}

let ready: Promise<void> | null = null;

/** Adds the fee and tax columns on databases created before they existed. Safe to run repeatedly. */
export function ensureFeeColumns(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await db.execute(sql`ALTER TABLE settings ADD COLUMN IF NOT EXISTS deposit_fee bigint NOT NULL DEFAULT 0`);
      await db.execute(sql`ALTER TABLE settings ADD COLUMN IF NOT EXISTS export_tax_bps integer NOT NULL DEFAULT 0`);
      await db.execute(sql`ALTER TABLE settings ADD COLUMN IF NOT EXISTS paused_games jsonb NOT NULL DEFAULT '[]'::jsonb`);
      await db.execute(sql`ALTER TABLE settings ADD COLUMN IF NOT EXISTS deposit_fee_bps integer NOT NULL DEFAULT 0`);
      await db.execute(sql`ALTER TABLE transfers ADD COLUMN IF NOT EXISTS fee bigint NOT NULL DEFAULT 0`);
      await db.execute(sql`ALTER TABLE transfers ADD COLUMN IF NOT EXISTS tax bigint NOT NULL DEFAULT 0`);
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}
