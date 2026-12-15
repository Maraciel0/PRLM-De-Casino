import { z } from "zod";
import { parseAmount } from "./money";
import { CHANCES_BPS } from "./dice";
import { DISTANCES, MODIFIERS, SLOPES, SURFACES, WONDER_IDS } from "./horse-rules";

const amount = z.string().trim()
  .refine((v) => { try { return parseAmount(v) > 0; } catch { return false; } }, "Bad amount")
  .transform(parseAmount);

export const handle = z.string().trim().min(2).max(32).regex(/^[a-zA-Z0-9_.-]+$/);

export const depositInput = z.object({
  amount, idempotencyKey: z.string().uuid(),
  gameTxId: z.string().trim().min(3).max(120),
});

export const withdrawInput = z.object({ amount, idempotencyKey: z.string().uuid() });

export const rollInput = z.object({
  bet: amount,
  chanceBps: z.number().int().refine((v) => CHANCES_BPS.includes(v), "Pick a listed chance"),
  direction: z.enum(["under", "over"]),
  idempotencyKey: z.string().uuid(),
});

export const settingsInput = z.object({
  houseEdgeBps: z.number().int().min(100).max(1000).optional(),
  minBet: z.number().int().min(1).optional(),
  maxWin: z.number().int().min(1000).optional(),
  maxPendingWithdrawals: z.number().int().min(1).max(20).optional(),
  bankroll: z.number().int().min(1000).optional(),
  stopLossLiability: z.number().int().min(1000).optional(),
  paused: z.boolean().optional(),
  payoutSlaMinutes: z.number().int().min(5).max(1440).optional(),
  depositFeeBps: z.number().int().min(0).max(5000).optional(),
  exportTaxBps: z.number().int().min(0).max(5000).optional(),
});

/** An operator recording gold received from, or paid out to, a player outside the request queue. */
export const manualTransferInput = z.object({
  handle: z.string().trim().min(1).max(40),
  kind: z.enum(["deposit", "withdraw"]),
  amount,
  /** Deposits only; defaults to the current deposit fee. */
  fee: z.string().trim().optional(),
  gameTxId: z.string().trim().max(120).optional(),
  note: z.string().trim().max(300).optional(),
  idempotencyKey: z.string().uuid(),
});

export const signupInput = z.object({
  username: handle,
  password: z.string().min(10).max(200),
});

export const loginInput = z.object({
  username: handle,
  password: z.string().min(1).max(200),
});

export const passwordInput = z.object({
  current: z.string().min(1),
  next: z.string().min(10).max(200),
});

export const announcementInput = z.object({ body: z.string().trim().min(1).max(2000) });


export const memoryGuessInput = z.object({
  roundId: z.string().uuid(),
  a: z.number().int().min(0),
  b: z.number().int().min(0),
});

export const memoryStartInput = z.object({
  difficulty: z.enum(["easy", "normal", "hard"]),
});

export const blackjackStartInput = z.object({ bet: amount });

export const blackjackActInput = z.object({
  roundId: z.string().uuid(),
  action: z.enum(["hit", "stand", "double"]),
});

export const plinkoDropInput = z.object({
  bet: amount,
  risk: z.enum(["low", "medium", "high"]),
});

export const rouletteSpinInput = z.object({
  bet: amount,
  betType: z.enum(["number", "red", "black", "odd", "even", "low", "high"]),
  pick: z.number().int().min(0).max(36).optional(),
}).refine((v) => v.betType !== "number" || v.pick !== undefined, {
  path: ["pick"], message: "Pick a number",
});

export const chatMessageInput = z.object({
  body: z.string().trim().min(1).max(280).regex(/^[^\u0000-\u001F\u007F]+$/, "Bad characters"),
});

export const horseBetInput = z.object({
  horseId: z.string().uuid(),
  amount,
  idempotencyKey: z.string().uuid(),
});

const modifier = z.number().int().refine(
  (v) => (MODIFIERS as readonly number[]).includes(v),
  "Modifier must be a multiple of 5 from -15 to 15",
);

export const horseConfigInput = z.object({
  tracks: z.array(z.object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(60),
    weekday: z.number().int().min(0).max(6),
    slope: z.enum(SLOPES),
    surface: z.enum(SURFACES),
    distance: z.enum(DISTANCES),
  })).length(7),
  horses: z.array(z.object({
    id: z.string().uuid(),
    trackId: z.string().uuid(),
    wonderId: z.number().int().refine((v) => WONDER_IDS.includes(v), "Bad horse number"),
    name: z.string().trim().min(1).max(60),
    speed: z.number().int().min(0).max(1000),
    hilly: modifier, flat: modifier,
    concrete: modifier, sandy: modifier, grassy: modifier, snowy: modifier,
    long: modifier, short: modifier,
  })).length(42),
}).superRefine((value, ctx) => {
  const weekdays = new Set(value.tracks.map((t) => t.weekday));
  const trackIds = new Set(value.tracks.map((t) => t.id));
  const horseIds = new Set(value.horses.map((h) => h.id));
  const wonderIds = new Set(value.horses.map((h) => h.wonderId));
  if (weekdays.size !== 7) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Each weekday needs one track" });
  if (trackIds.size !== 7) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Duplicate track" });
  if (horseIds.size !== 42) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Duplicate horse" });
  if (wonderIds.size !== 42) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Duplicate horse number" });
  if (value.horses.some((h) => !trackIds.has(h.trackId))) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Horse has an unknown track" });
  }
});

/** Poker requests. Amounts arrive as gold strings and are checked against the table limits in the store. */
export const pokerTableInput = z.enum(["main"]).default("main");
export const pokerInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("sit"), seat: z.number().int().min(0).max(8), amount, mode: z.enum(["play", "house"]).optional() }),
  z.object({ action: z.literal("mode"), mode: z.enum(["play", "house"]) }),
  z.object({ action: z.literal("topup"), amount }),
  z.object({ action: z.literal("raise"), to: amount }),
  z.object({ action: z.enum(["leave", "sitout", "back", "fold", "check", "call", "allin"]) }),
]);
