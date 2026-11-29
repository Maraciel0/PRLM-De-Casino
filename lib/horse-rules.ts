/** Shared rules for the daily horse race. No database access here. */
import { SCALE } from "./money";

export const HORSE_MIN_BET = 5 * SCALE;
export const HORSE_HOUSE_CUT_BPS = 1000; // 10%
export const HORSE_RACE_MS = 3 * 60_000;
export const HORSE_RACE_HOUR = 17;
export const HORSE_BET_OPEN_HOUR = 19;
export const WONDER_BONUS = 75;

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const SLOPES = ["hilly", "flat"] as const;
export const SURFACES = ["concrete", "sandy", "grassy", "snowy"] as const;
export const DISTANCES = ["long", "short"] as const;
export const MODIFIERS = [-15, -10, -5, 0, 5, 10, 15] as const;
export const MODIFIER_MIN = MODIFIERS[0];
export const MODIFIER_MAX = MODIFIERS[MODIFIERS.length - 1];
export const MODIFIER_STEP = MODIFIERS[1] - MODIFIERS[0];
export type Slope = (typeof SLOPES)[number];
export type Surface = (typeof SURFACES)[number];
export type Distance = (typeof DISTANCES)[number];

/** The 42 developer-only horse numbers used for Wonder 2. */
export const WONDER_IDS: number[] = [];
for (let tens = 1; tens <= 6; tens++) {
  for (let ones = 1; ones <= 7; ones++) WONDER_IDS.push(tens * 10 + ones);
}

export type HorseStats = {
  hilly: number; flat: number;
  concrete: number; sandy: number; grassy: number; snowy: number;
  long: number; short: number; speed: number;
};
export type TrackTraits = { slope: Slope; surface: Surface; distance: Distance };

export function baseScore(horse: HorseStats, track: TrackTraits): number {
  return horse[track.slope] + horse[track.surface] + horse[track.distance] + horse.speed;
}

export function finalScore(base: number, wonder1: number, wonder2: number): number {
  return base + wonder1 + wonder2;
}

/** 10% of every race pool goes to the house. Everything else goes to the winners. */
export function houseCut(totalPool: number): number {
  return Math.floor((totalPool * HORSE_HOUSE_CUT_BPS) / 10_000);
}

/** Exact split using integer units, so rounding stays in the house favour. */
export function payoutFor(distributable: number, winningPool: number, bet: number): number {
  if (winningPool <= 0 || bet <= 0) return 0;
  return Number((BigInt(distributable) * BigInt(bet)) / BigInt(winningPool));
}

export const dateKey = (d: Date) => d.toISOString().slice(0, 10);
export function addDays(key: string, days: number): string {
  return new Date(Date.parse(`${key}T00:00:00.000Z`) + days * 86_400_000).toISOString().slice(0, 10);
}
export function weekdayOf(key: string): Weekday {
  return new Date(`${key}T00:00:00.000Z`).getUTCDay() as Weekday;
}
export function raceStart(key: string): Date {
  return new Date(`${key}T${String(HORSE_RACE_HOUR).padStart(2, "0")}:00:00.000Z`);
}
export function raceEnd(key: string): Date {
  return new Date(raceStart(key).getTime() + HORSE_RACE_MS);
}
export function bettingOpen(key: string): Date {
  return new Date(raceStart(key).getTime() - 22 * 60 * 60_000); // 19:00 UTC the day before
}

export type Schedule = {
  now: string;
  focusedDate: string; // active race while running, otherwise the next race
  targetDate: string; // the race bets are currently for
  activeDate: string | null;
  phase: "betting" | "running" | "between";
  bettingOpen: boolean;
  raceStartsAt: string;
  raceEndsAt: string;
  bettingOpensAt: string;
};

export function scheduleAt(now = new Date()): Schedule {
  const today = dateKey(now);
  const started = raceStart(today);
  const ended = raceEnd(today);
  const targetDate = now.getTime() >= started.getTime() ? addDays(today, 1) : today;
  const activeDate = now >= started && now < ended ? today : null;
  const phase: Schedule["phase"] = activeDate
    ? "running"
    : now < ended ? "betting" : now < bettingOpen(targetDate) ? "between" : "betting";
  return {
    now: now.toISOString(),
    focusedDate: activeDate ?? targetDate,
    targetDate,
    activeDate,
    phase,
    bettingOpen: !activeDate && now >= bettingOpen(targetDate) && now < started,
    raceStartsAt: raceStart(targetDate).toISOString(),
    raceEndsAt: raceEnd(targetDate).toISOString(),
    bettingOpensAt: bettingOpen(targetDate).toISOString(),
  };
}

export const DEFAULT_TRACKS = [
  { weekday: 0 as Weekday, name: "Sunlit Sands", slope: "flat" as Slope, surface: "sandy" as Surface, distance: "long" as Distance },
  { weekday: 1 as Weekday, name: "Marble Circuit", slope: "flat" as Slope, surface: "concrete" as Surface, distance: "short" as Distance },
  { weekday: 2 as Weekday, name: "Emerald Green", slope: "hilly" as Slope, surface: "grassy" as Surface, distance: "long" as Distance },
  { weekday: 3 as Weekday, name: "Cinder Oval", slope: "hilly" as Slope, surface: "sandy" as Surface, distance: "short" as Distance },
  { weekday: 4 as Weekday, name: "Crystal Mile", slope: "flat" as Slope, surface: "concrete" as Surface, distance: "long" as Distance },
  { weekday: 5 as Weekday, name: "Storm Track", slope: "hilly" as Slope, surface: "grassy" as Surface, distance: "short" as Distance },
  { weekday: 6 as Weekday, name: "Gold Coast", slope: "flat" as Slope, surface: "sandy" as Surface, distance: "short" as Distance },
];

const DEFAULT_NAMES = [
  "Sunburst", "Dust Devil", "Golden Mane", "Sirocco", "Caravan King", "Desert Rose",
  "Marble Prince", "Silver Vein", "Onyx Step", "Quartz Jump", "Alabaster", "Granite Lad",
  "Green Clover", "Emerald Dash", "Clover King", "Field Marshal", "Meadow Lark", "Ivy Runner",
  "Cinder Trail", "Ember Foot", "Ash Falcon", "Coal Dust", "Firebrand", "Smoke Hare",
  "Crystal Mile", "Glass Slipper", "Prism Star", "Clear View", "Mirror Bay", "Frost Lance",
  "Storm Chaser", "Thunder Hoof", "Rain Dancer", "Lightning Filly", "North Wind", "Tempest",
  "Gold Coast", "Champagne Run", "Royal Sands", "Palm Shadow", "Harbour Light", "Midnight Sun",
];

export const DEFAULT_HORSES = DEFAULT_TRACKS.flatMap((track, trackIndex) =>
  DEFAULT_NAMES.slice(trackIndex * 6, trackIndex * 6 + 6).map((name, horseIndex) => ({
    weekday: track.weekday,
    wonderId: (horseIndex + 1) * 10 + trackIndex + 1,
    name,
    hilly: 0, flat: 0, concrete: 0, sandy: 0, grassy: 0, snowy: 0, long: 0, short: 0,
    speed: 40 + ((trackIndex * 6 + horseIndex) % 21),
  })),
);
