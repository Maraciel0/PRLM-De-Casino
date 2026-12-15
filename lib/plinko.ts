import { createHmac } from "node:crypto";

/** A board of 12 peg rows leaves 13 bins along the bottom. */
export const PLINKO_ROWS = 12;
export const PLINKO_BINS = PLINKO_ROWS + 1;

export type Risk = "low" | "medium" | "high";
export const RISKS: Risk[] = ["low", "medium", "high"];

/** How many of the 2^12 equally likely paths end in each bin (binomial coefficients). */
const BINOMIAL_12 = [1, 12, 66, 220, 495, 792, 924, 792, 495, 220, 66, 12, 1];

/**
 * Payout multipliers in basis points, left to right. Each table is symmetric and tuned to
 * return about 99% of stakes across the 12-row binomial, so the house keeps roughly 1%.
 * Low risk keeps the middle bins close to 1x; high risk pushes almost everything to the edges.
 */
export const PLINKO_MULTIPLIERS_BPS: Record<Risk, number[]> = {
  low: [
    50_000, 20_000, 15_000, 13_000, 11_000, 9_000, 8_000,
    9_000, 11_000, 13_000, 15_000, 20_000, 50_000,
  ],
  medium: [
    200_000, 80_000, 34_000, 22_000, 11_000, 6_000, 4_000,
    6_000, 11_000, 22_000, 34_000, 80_000, 200_000,
  ],
  high: [
    500_000, 180_000, 70_000, 26_000, 8_000, 3_000, 2_000,
    3_000, 8_000, 26_000, 70_000, 180_000, 500_000,
  ],
};

/** Long-run return of a risk table, in basis points of the stake. */
export function plinkoRtpBps(risk: Risk): number {
  const weights = PLINKO_MULTIPLIERS_BPS[risk];
  const total = weights.reduce((sum, multiplier, bin) => sum + multiplier * BINOMIAL_12[bin], 0);
  return Math.round(total / (1 << PLINKO_ROWS));
}

/**
 * The ball's twelve left/right choices. One low bit from each of the first twelve bytes of the
 * same HMAC-SHA256(serverSeed, `${clientSeed}:${nonce}`) digest the dice rolls use, so a drop can
 * be replayed once the server seed is revealed.
 */
export function plinkoPath(serverSeed: string, clientSeed: string, nonce: number): number[] {
  const digest = createHmac("sha256", serverSeed).update(`${clientSeed}:${nonce}`).digest();
  return Array.from({ length: PLINKO_ROWS }, (_, row) => digest[row] & 1);
}

/** 0 = every step went left, 12 = every step went right. */
export function binOf(path: number[]): number {
  return path.reduce((sum, step) => sum + step, 0);
}

export function plinkoMultiplierBps(risk: Risk, bin: number): number {
  return PLINKO_MULTIPLIERS_BPS[risk][bin] ?? 0;
}

export function plinkoPayout(bet: number, risk: Risk, bin: number): number {
  return Math.floor((bet * plinkoMultiplierBps(risk, bin)) / 10_000);
}

/** Largest stake whose best-case payout still fits under the house max win. */
export function maxPlinkoBet(risk: Risk, maxWin: number): number {
  const best = Math.max(...PLINKO_MULTIPLIERS_BPS[risk]);
  return Math.floor((maxWin * 10_000) / best);
}
