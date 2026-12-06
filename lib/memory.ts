import { randomInt } from "node:crypto";
import { SCALE } from "./money";

export type Difficulty = "easy" | "normal" | "hard";

export const MEMORY_CARDS = 10;
export const MEMORY_PAIRS = MEMORY_CARDS / 2;
export const MEMORY_GUESSES = Math.floor(MEMORY_PAIRS * 1.4);
const REWARD_DIVISOR = 1.3;

export const DIFFICULTIES: Record<
  Difficulty,
  {
    label: string;
    cost: number;
    reward: number;
    moveMs: number;
    swapsPerStep: number;
    stepMs: number;
    steps: number;
    gather: boolean;
    uniqueBacks: boolean;
  }
> = {
  easy: { label: "Easy", cost: 10 * SCALE, reward: Math.floor((3 * SCALE) / REWARD_DIVISOR), moveMs: 1100, swapsPerStep: 1, stepMs: 1300, steps: 14, gather: false, uniqueBacks: false },
  normal: { label: "Normal", cost: 20 * SCALE, reward: Math.floor((6 * SCALE) / REWARD_DIVISOR), moveMs: 900, swapsPerStep: 4, stepMs: 1000, steps: 8, gather: false, uniqueBacks: false },
  hard: { label: "Hard", cost: 30 * SCALE, reward: Math.floor((9 * SCALE) / REWARD_DIVISOR), moveMs: 500, swapsPerStep: 6, stepMs: 620, steps: 10, gather: true, uniqueBacks: true },
};

export const maxPayout = (d: Difficulty) => MEMORY_PAIRS * DIFFICULTIES[d].reward;

export const breakevenPairs = (d: Difficulty) =>
  Math.ceil(DIFFICULTIES[d].cost / DIFFICULTIES[d].reward);

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function hasAdjacentPair(deck: number[]) {
  for (let i = 0; i < deck.length; i++) {
    if (i + 1 < deck.length && deck[i] === deck[i + 1]) return true;
    if (i + MEMORY_PAIRS < deck.length && deck[i] === deck[i + MEMORY_PAIRS]) return true;
  }
  return false;
}

export function buildDeck(): number[] {
  const base = Array.from({ length: MEMORY_CARDS }, (_, i) => Math.floor(i / 2));
  // Reject layouts where a matching pair starts side by side or stacked.
  // Roughly a third of shuffles qualify, so this settles almost immediately.
  for (let attempt = 0; attempt < 50; attempt++) {
    const deck = shuffleInPlace([...base]);
    if (!hasAdjacentPair(deck)) return deck;
  }
  return shuffleInPlace([...base]);
}

export function buildBacks(): number[] {
  return shuffleInPlace(Array.from({ length: MEMORY_CARDS }, (_, i) => Math.floor(i / 2)));
}
