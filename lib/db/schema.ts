import {
  pgTable, pgEnum, uuid, text, bigint, integer, timestamp, jsonb, boolean, index, uniqueIndex,
} from "drizzle-orm/pg-core";

export const role = pgEnum("role", ["player", "operator"]);
export const direction = pgEnum("direction", ["deposit", "withdraw"]);
export const status = pgEnum("status", [
  "awaiting_operator", "held", "paid", "confirmed", "rejected", "failed",
]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  role: role("role").notNull().default("player"),
  handle: text("handle").unique(),
  passwordHash: text("password_hash"),
  profileCode: text("profile_code").unique(),
  linkCode: text("link_code"),
  linkCodeExpiresAt: timestamp("link_code_expires_at", { withTimezone: true }),
  linkedAt: timestamp("linked_at", { withTimezone: true }),
  serverSeed: text("server_seed").notNull(),
  serverSeedHash: text("server_seed_hash").notNull(),
  clientSeed: text("client_seed").notNull().default(""),
  nonce: integer("nonce").notNull().default(0),
  revealedSeeds: jsonb("revealed_seeds").notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  houseEdgeBps: integer("house_edge_bps").notNull().default(300),
  minBet: bigint("min_bet", { mode: "number" }).notNull().default(10_000),
  maxWin: bigint("max_win", { mode: "number" }).notNull().default(1_000_000),
  maxPendingWithdrawals: integer("max_pending_withdrawals").notNull().default(3),
  bankroll: bigint("bankroll", { mode: "number" }).notNull().default(5_000_000),
  stopLossLiability: bigint("stop_loss_liability", { mode: "number" }).notNull().default(4_000_000),
  paused: boolean("paused").notNull().default(false),
  /** Games an operator has paused on their own page (see lib/games.ts). */
  pausedGames: jsonb("paused_games").notNull().default([]),
  payoutSlaMinutes: integer("payout_sla_minutes").notNull().default(30),
  /** No longer used: the old flat deposit fee. Kept so existing databases still match. */
  depositFee: bigint("deposit_fee", { mode: "number" }).notNull().default(0),
  /** Deposit fee as a share of each deposit, in basis points: 100 = 1%. The player sends it on top. */
  depositFeeBps: integer("deposit_fee_bps").notNull().default(0),
  /** Export tax on (deposit + fee), in basis points: 100 = 1%. The house never receives it. */
  exportTaxBps: integer("export_tax_bps").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const wallets = pgTable("wallets", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  balance: bigint("balance", { mode: "number" }).notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const transfers = pgTable("transfers", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  direction: direction("direction").notNull(),
  amount: bigint("amount", { mode: "number" }).notNull(),
  status: status("status").notNull(),
  refCode: text("ref_code").notNull().unique(),
  gameTxId: text("game_tx_id"),
  /** Deposits: the fee charged and the export tax lost on (amount + fee), fixed when confirmed. */
  fee: bigint("fee", { mode: "number" }).notNull().default(0),
  tax: bigint("tax", { mode: "number" }).notNull().default(0),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  operatorNote: text("operator_note"),
  handledBy: uuid("handled_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("transfers_status_idx").on(t.status, t.createdAt),
  index("transfers_user_idx").on(t.userId, t.createdAt),
]);

export const rounds = pgTable("rounds", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  game: text("game").notNull(),
  bet: bigint("bet", { mode: "number" }).notNull(),
  multiplierBps: integer("multiplier_bps").notNull(),
  chanceBps: integer("chance_bps").notNull(),
  rollBps: integer("roll_bps").notNull(),
  won: boolean("won").notNull(),
  payout: bigint("payout", { mode: "number" }).notNull(),
  nonce: integer("nonce").notNull(),
  clientSeed: text("client_seed").notNull(),
  serverSeedHash: text("server_seed_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("rounds_user_idx").on(t.userId, t.createdAt)]);

export const memoryRounds = pgTable("memory_rounds", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  deck: jsonb("deck").notNull(),
  backs: jsonb("backs").notNull().default([]),
  revealed: jsonb("revealed").notNull().default([]),
  difficulty: text("difficulty").notNull().default("normal"),
  guessesLeft: integer("guesses_left").notNull(),
  pairsFound: integer("pairs_found").notNull().default(0),
  payout: bigint("payout", { mode: "number" }).notNull().default(0),
  status: text("status").notNull().default("active"),
  phase: text("phase").notNull().default("play"),
  stepsLeft: integer("steps_left").notNull().default(0),
  movesLeft: integer("moves_left").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("memory_user_idx").on(t.userId, t.createdAt)]);

export const blackjackRounds = pgTable("blackjack_rounds", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** First 52 cards of the shuffled shoe, server-side only. Card = 0..51, rank = c % 13, suit = floor(c / 13). */
  shoe: jsonb("shoe").notNull(),
  next: integer("next").notNull().default(4),
  player: jsonb("player").notNull().default([]),
  dealer: jsonb("dealer").notNull().default([]),
  bet: bigint("bet", { mode: "number" }).notNull(),
  doubled: boolean("doubled").notNull().default(false),
  status: text("status").notNull().default("active"),
  result: text("result"),
  payout: bigint("payout", { mode: "number" }).notNull().default(0),
  nonce: integer("nonce").notNull(),
  clientSeed: text("client_seed").notNull(),
  serverSeedHash: text("server_seed_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("blackjack_user_idx").on(t.userId, t.status, t.createdAt)]);

export const rouletteRounds = pgTable("roulette_rounds", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  bet: bigint("bet", { mode: "number" }).notNull(),
  betType: text("bet_type").notNull(),
  /** Straight-up selection; null for colour, parity and half bets. */
  pick: integer("pick"),
  number: integer("number").notNull(),
  won: boolean("won").notNull(),
  payout: bigint("payout", { mode: "number" }).notNull().default(0),
  nonce: integer("nonce").notNull(),
  clientSeed: text("client_seed").notNull(),
  serverSeedHash: text("server_seed_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("roulette_user_idx").on(t.userId, t.createdAt)]);

export const plinkoRounds = pgTable("plinko_rounds", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  bet: bigint("bet", { mode: "number" }).notNull(),
  risk: text("risk").notNull(),
  /** Twelve left/right choices (0 = left, 1 = right), kept so the drop can be replayed. */
  path: jsonb("path").notNull(),
  bin: integer("bin").notNull(),
  multiplierBps: integer("multiplier_bps").notNull(),
  payout: bigint("payout", { mode: "number" }).notNull().default(0),
  nonce: integer("nonce").notNull(),
  clientSeed: text("client_seed").notNull(),
  serverSeedHash: text("server_seed_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("plinko_user_idx").on(t.userId, t.createdAt)]);

export const ledger = pgTable("ledger", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  delta: bigint("delta", { mode: "number" }).notNull(),
  balanceAfter: bigint("balance_after", { mode: "number" }).notNull(),
  kind: text("kind").notNull(),
  ref: text("ref"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("ledger_user_idx").on(t.userId, t.createdAt)]);

export const audit = pgTable("audit", {
  id: uuid("id").primaryKey().defaultRandom(),
  operatorId: uuid("operator_id").notNull().references(() => users.id),
  action: text("action").notNull(),
  target: text("target").notNull(),
  detail: jsonb("detail").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const announcements = pgTable("announcements", {
  id: uuid("id").primaryKey().defaultRandom(),
  body: text("body").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const chatMessages = pgTable("chat_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("chat_created_idx").on(t.createdAt)]);

export const horseTracks = pgTable("horse_tracks", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  weekday: integer("weekday").notNull(),
  slope: text("slope").notNull(),
  surface: text("surface").notNull(),
  distance: text("distance").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("horse_tracks_weekday_key").on(t.weekday)]);

export const horses = pgTable("horses", {
  id: uuid("id").primaryKey().defaultRandom(),
  trackId: uuid("track_id").notNull().references(() => horseTracks.id, { onDelete: "cascade" }),
  wonderId: integer("wonder_id").notNull(),
  name: text("name").notNull(),
  hilly: integer("hilly").notNull().default(0),
  flat: integer("flat").notNull().default(0),
  concrete: integer("concrete").notNull().default(0),
  sandy: integer("sandy").notNull().default(0),
  grassy: integer("grassy").notNull().default(0),
  snowy: integer("snowy").notNull().default(0),
  long: integer("long").notNull().default(0),
  short: integer("short").notNull().default(0),
  speed: integer("speed").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("horses_track_idx").on(t.trackId),
  uniqueIndex("horses_wonder_id_key").on(t.wonderId),
]);

export const horseRaces = pgTable("horse_races", {
  id: uuid("id").primaryKey().defaultRandom(),
  raceDate: text("race_date"),
  trackId: uuid("track_id").notNull().references(() => horseTracks.id),
  isTest: boolean("is_test").notNull().default(false),
  status: text("status").notNull().default("scheduled"),
  wonderId: integer("wonder_id"),
  serverSeed: text("server_seed").notNull(),
  serverSeedHash: text("server_seed_hash").notNull(),
  nonce: integer("nonce").notNull().default(0),
  winnerHorseId: uuid("winner_horse_id").references(() => horses.id, { onDelete: "set null" }),
  totalPool: bigint("total_pool", { mode: "number" }).notNull().default(0),
  winningPool: bigint("winning_pool", { mode: "number" }).notNull().default(0),
  houseCut: bigint("house_cut", { mode: "number" }).notNull().default(0),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("horse_races_date_key").on(t.raceDate),
  index("horse_races_track_idx").on(t.trackId, t.createdAt),
]);

export const horseBets = pgTable("horse_bets", {
  id: uuid("id").primaryKey().defaultRandom(),
  raceId: uuid("race_id").notNull().references(() => horseRaces.id, { onDelete: "cascade" }),
  horseId: uuid("horse_id").notNull().references(() => horses.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  amount: bigint("amount", { mode: "number" }).notNull(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("horse_bets_race_idx").on(t.raceId),
  index("horse_bets_user_idx").on(t.userId, t.createdAt),
  index("horse_bets_horse_idx").on(t.raceId, t.horseId),
]);

export const horseResults = pgTable("horse_results", {
  id: uuid("id").primaryKey().defaultRandom(),
  raceId: uuid("race_id").notNull().references(() => horseRaces.id, { onDelete: "cascade" }),
  horseId: uuid("horse_id").notNull().references(() => horses.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  baseScore: integer("base_score").notNull(),
  wonder1: bigint("wonder1", { mode: "number" }).notNull().default(0),
  wonder2: integer("wonder2").notNull().default(0),
  score: bigint("score", { mode: "number" }).notNull(),
  won: boolean("won").notNull().default(false),
}, (t) => [
  uniqueIndex("horse_results_race_horse_key").on(t.raceId, t.horseId),
  index("horse_results_horse_idx").on(t.horseId),
]);
export const siteText = pgTable("site_text", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/** One row per poker table. `state` is the whole table (see lib/poker.ts); `chips` is what it holds for players. */
export const pokerTables = pgTable("poker_tables", {
  id: text("id").primaryKey(),
  state: jsonb("state").notNull(),
  chips: bigint("chips", { mode: "number" }).notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Finished poker hands, for history and the house's figures. */
export const pokerHands = pgTable("poker_hands", {
  id: uuid("id").primaryKey().defaultRandom(),
  tableId: text("table_id").notNull(),
  handNo: integer("hand_no").notNull(),
  pot: bigint("pot", { mode: "number" }).notNull(),
  rake: bigint("rake", { mode: "number" }).notNull(),
  /** What house-backed operator seats won minus what they put in. */
  houseNet: bigint("house_net", { mode: "number" }).notNull().default(0),
  /** What house-backed operator seats put into the pot. */
  houseIn: bigint("house_in", { mode: "number" }).notNull().default(0),
  /** Each player's result for the hand in real gold: [{ userId, net }]. */
  nets: jsonb("nets").notNull().default([]),
  winners: jsonb("winners").notNull(),
  board: jsonb("board").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("poker_hands_table_idx").on(t.tableId, t.createdAt)]);

/** The poker room's own chat, separate from the players' chat. */
export const pokerChat = pgTable("poker_chat", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("poker_chat_created_idx").on(t.createdAt)]);
