/**
 * Games an operator can pause from each game's own page: the whole game, or one part of it
 * (a memory difficulty, a dice mode, a kind of roulette bet). Stored in settings.paused_games as
 * keys like "memory" (the whole game) or "memory:easy" (one part).
 */
export const GAMES = ["dice", "memory", "blackjack", "roulette", "horses", "poker", "plinko"] as const;
export type GameId = (typeof GAMES)[number];

export const GAME_NAMES: Record<GameId, string> = {
  dice: "Dice", memory: "Memory", blackjack: "Blackjack", roulette: "Roulette", horses: "Horse racing", poker: "Poker",
  plinko: "Plinko",
};

/** The parts of each game that can be paused on their own. */
export const GAME_PARTS: Record<GameId, { id: string; name: string }[]> = {
  dice: [{ id: "pick", name: "Pick a number" }, { id: "range", name: "Over / under" }],
  memory: [{ id: "easy", name: "Easy" }, { id: "normal", name: "Normal" }, { id: "hard", name: "Hard" }],
  blackjack: [],
  roulette: [
    { id: "number", name: "Single number" }, { id: "colour", name: "Red / black" },
    { id: "parity", name: "Odd / even" }, { id: "half", name: "1–18 / 19–36" },
  ],
  horses: [],
  poker: [],
  plinko: [{ id: "low", name: "Low risk" }, { id: "medium", name: "Medium risk" }, { id: "high", name: "High risk" }],
};

/** Which roulette part a bet type belongs to. */
export const ROULETTE_PART: Record<string, string> = {
  number: "number", red: "colour", black: "colour", odd: "parity", even: "parity", low: "half", high: "half",
};

export const pauseKey = (game: GameId, part?: string) => (part ? `${game}:${part}` : game);

/** Every valid pause key, for checking what an operator sends. */
export const PAUSE_KEYS: string[] = GAMES.flatMap((g) => [g, ...GAME_PARTS[g].map((p) => `${g}:${p.id}`)]);

export function pausedList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((k): k is string => typeof k === "string" && PAUSE_KEYS.includes(k)) : [];
}

/** True if the whole game, or this part of it, is paused. */
export function isPaused(paused: string[], game: GameId, part?: string): boolean {
  return paused.includes(game) || (!!part && paused.includes(pauseKey(game, part)));
}

export function pausedName(game: GameId, part?: string): string {
  const p = part && GAME_PARTS[game].find((x) => x.id === part);
  return p ? `${GAME_NAMES[game]}: ${p.name}` : GAME_NAMES[game];
}
