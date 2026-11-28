/**
 * European roulette rules and wheel geometry. Pure functions only, shared by the browser and server.
 *
 * 37 pockets (0-36). Zero is green and loses even-money bets. The payout table targets a 96%
 * long-run return: 4.8 gold paid back for every 5 gold staked, so the house edge is 4%.
 * Multipliers are held in basis points so even-money bets can pay a fractional multiple.
 */

import { SCALE } from "./money";

export const ROULETTE_POCKETS = 37;
export const ROULETTE_RETURN_BPS = 9600;
export const ROULETTE_HOUSE_EDGE_BPS = SCALE - ROULETTE_RETURN_BPS;

/** Wheel order, clockwise from the top-left pocket. Index maps directly to the SVG sector. */
export const ROULETTE_ORDER = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
] as const;

export const ROULETTE_RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

export type RouletteColor = "green" | "red" | "black";

export const ROULETTE_COLORS: Record<RouletteColor, string> = {
  green: "#16834b",
  red: "#b92e36",
  black: "#20242d",
};

export function rouletteColor(n: number): RouletteColor {
  if (n === 0) return "green";
  return ROULETTE_RED.has(n) ? "red" : "black";
}

export const ROULETTE_BET_TYPES = ["number", "red", "black", "odd", "even", "low", "high"] as const;
export type RouletteBetType = (typeof ROULETTE_BET_TYPES)[number];

/** Total return in basis points, including the returned stake. */
const returnBps = (winningPockets: number) =>
  Math.round((ROULETTE_RETURN_BPS * ROULETTE_POCKETS) / winningPockets);

export const ROULETTE_MULTIPLIER_BPS: Record<RouletteBetType, number> = {
  number: returnBps(1),
  red: returnBps(18),
  black: returnBps(18),
  odd: returnBps(18),
  even: returnBps(18),
  low: returnBps(18),
  high: returnBps(18),
};

/** Total return multiple, including the returned stake. */
export const ROULETTE_MULTIPLIERS: Record<RouletteBetType, number> = {
  number: ROULETTE_MULTIPLIER_BPS.number / SCALE,
  red: ROULETTE_MULTIPLIER_BPS.red / SCALE,
  black: ROULETTE_MULTIPLIER_BPS.black / SCALE,
  odd: ROULETTE_MULTIPLIER_BPS.odd / SCALE,
  even: ROULETTE_MULTIPLIER_BPS.even / SCALE,
  low: ROULETTE_MULTIPLIER_BPS.low / SCALE,
  high: ROULETTE_MULTIPLIER_BPS.high / SCALE,
};

export const ROULETTE_BET_LABELS: Record<RouletteBetType, string> = {
  number: `Number (${ROULETTE_MULTIPLIERS.number}× total)`,
  red: `Red (${ROULETTE_MULTIPLIERS.red}× total)`,
  black: `Black (${ROULETTE_MULTIPLIERS.black}× total)`,
  odd: `Odd (${ROULETTE_MULTIPLIERS.odd}× total)`,
  even: `Even (${ROULETTE_MULTIPLIERS.even}× total)`,
  low: `1-18 (${ROULETTE_MULTIPLIERS.low}× total)`,
  high: `19-36 (${ROULETTE_MULTIPLIERS.high}× total)`,
};

export function rouletteWins(betType: RouletteBetType, pick: number | null, number: number): boolean {
  if (number < 0 || number >= ROULETTE_POCKETS) return false;
  switch (betType) {
    case "number": return pick === number;
    case "red": case "black": return rouletteColor(number) === betType;
    case "odd": return number !== 0 && number % 2 === 1;
    case "even": return number !== 0 && number % 2 === 0;
    case "low": return number >= 1 && number <= 18;
    case "high": return number >= 19 && number <= 36;
  }
}

export const roulettePayout = (bet: number, betType: RouletteBetType) =>
  Math.floor((bet * ROULETTE_MULTIPLIER_BPS[betType]) / SCALE);

/** Largest stake whose total payout still fits under the table's maxWin. */
export const maxRouletteBet = (betType: RouletteBetType, maxWin: number) =>
  Math.floor((maxWin * SCALE) / ROULETTE_MULTIPLIER_BPS[betType]);

/** Degrees the wheel must rotate to bring a pocket's centre under the top pointer. */
export function rotationForNumber(number: number, currentRotation: number): number {
  const index = ROULETTE_ORDER.indexOf(number as (typeof ROULETTE_ORDER)[number]);
  if (index < 0) return currentRotation;
  const step = 360 / ROULETTE_ORDER.length;
  const target = (360 - ((index + 0.5) * step) % 360) % 360;
  const current = ((currentRotation % 360) + 360) % 360;
  const alignment = (target - current + 360) % 360;
  return currentRotation + 360 * (6 + Math.floor(Math.random() * 3)) + alignment;
}
