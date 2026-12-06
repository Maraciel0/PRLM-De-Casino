/**
 * No-Limit Texas Hold'em for one shared 9-seat table. Pure functions only: the store (lib/poker-store.ts)
 * loads the table under a row lock, calls these, and saves the result.
 *
 * Money is in the same units as wallets (1 gold = SCALE units). One chip costs one gold, so a stack of
 * 50 chips is 50 gold. The house takes POKER_RAKE_BPS of every pot that is won; uncalled bets are
 * returned first and are never raked.
 *
 * Cards are 0..51: rank = c % 13 (0 = Ace, 1..9 = 2..10, 10 J, 11 Q, 12 K), suit = floor(c / 13).
 */
import { randomInt } from "node:crypto";
import { SCALE } from "./money";

export const SEATS = 9;
export const SMALL_BLIND = 1 * SCALE;
export const BIG_BLIND = 2 * SCALE;
export const MIN_BUY_IN = 40 * SCALE;
export const MAX_BUY_IN = 400 * SCALE;
export const POKER_RAKE_BPS = 1000; // 10% of each pot won goes to the house
export const ACTION_MS = 120_000;          // each player has 2 minutes to act
export const SHOWDOWN_PAUSE_MS = 7_000;
export const FOLD_WIN_PAUSE_MS = 3_500;
export const IDLE_SIT_OUT_MS = 180_000;     // page closed (no check-in) this long: sit out
export const SITTING_OUT_LEAVE_MS = 2 * 60 * 60_000; // 2 hours without playing: cashed out and seat freed

export type Seat = {
  userId: string; handle: string; stack: number;
  /** Operator playing with play gold (lib/play-money.ts): sealed off from players' real gold in every pot. */
  play?: boolean;
  /** Operator playing for the house: the chips are the house's own gold, so players can win them and
   *  anything they win is house profit. Never counted as owed to anyone. */
  house?: boolean;
  sittingOut: boolean; lastSeen: number; sitOutSince: number | null;
} | null;

export type HandPlayer = {
  seat: number; userId: string; handle: string; hole: number[]; play?: boolean; house?: boolean;
  bet: number;   // chips in front of the player on this street
  total: number; // chips put in over the whole hand
  folded: boolean; allIn: boolean; acted: boolean; left: boolean;
};

export type Stage = "preflop" | "flop" | "turn" | "river";

export type Hand = {
  no: number; deck: number[]; board: number[];
  dealer: number; sbSeat: number; bbSeat: number;
  players: HandPlayer[]; stage: Stage;
  toAct: number | null; deadline: number | null;
  currentBet: number; minRaise: number;
};

export type Result = {
  no: number; board: number[]; pot: number; rake: number; endedAt: number; showdown: boolean;
  /** Play-gold operators' chips that were in this hand: never real, so not part of `pot`. */
  playIn?: number;
  /** All real gold put into this hand (players' and house seats'). */
  realIn?: number;
  /** More than one player shared the best hand. */
  split?: boolean;
  winners: { seat: number; userId: string; handle: string; amount: number; label: string | null; play?: boolean; house?: boolean }[];
  /** Real players' gold handed back when no real player was left in a pot (an operator won it). */
  refunds?: { seat: number; handle: string; amount: number }[];
  /** What house-backed seats won minus what they put in, this hand. */
  houseNet?: number;
  /** What house-backed seats put into the pot this hand. */
  houseIn?: number;
  /** Each player's result for the hand in real gold (won minus put in). Operators are left out. */
  nets?: { userId: string; net: number }[];
  shown: { seat: number; handle: string; cards: number[]; label: string }[];
  returned: { seat: number; amount: number } | null;
};

export type TableState = {
  seats: Seat[]; hand: Hand | null; lastResult: Result | null;
  nextHandAt: number | null; handNo: number; dealer: number;
  log: { at: number; text: string }[];
  /** Chips owed to players who left during a hand (a returned bet). The store pays them into wallets. */
  owed: { userId: string; amount: number; play?: boolean; house?: boolean }[];
};

export const emptyTable = (): TableState => ({
  seats: Array.from({ length: SEATS }, () => null), hand: null, lastResult: null,
  nextHandAt: null, handNo: 0, dealer: -1, log: [], owed: [],
});

/** Chips on the table that still belong to players: stacks plus everything bet in the current hand. */
export function chipsOnTable(s: TableState): number {
  // Players' real gold only: operators' play chips and the house's own chips are not owed to anyone.
  const stacks = s.seats.reduce((a, x) => a + (x && !x.play && !x.house ? x.stack : 0), 0);
  const inPot = s.hand?.players.reduce((a, p) => a + (p.play || p.house ? 0 : p.total), 0) ?? 0;
  const owed = (s.owed ?? []).reduce((a, o) => a + (o.play || o.house ? 0 : o.amount), 0);
  return stacks + inPot + owed;
}

// ------------------------------------------------------------------ hand ranking

const value = (c: number) => (c % 13 === 0 ? 14 : (c % 13) + 1);
export const CATEGORY = ["High card", "Pair", "Two pair", "Three of a kind", "Straight", "Flush", "Full house", "Four of a kind", "Straight flush"];

/** Score of exactly five cards; higher is better. [category, tiebreakers...] packed into one number. */
function score5(cards: number[]): number {
  const vals = cards.map(value).sort((a, b) => b - a);
  const flush = cards.every((c) => Math.floor(c / 13) === Math.floor(cards[0] / 13));
  const uniq = [...new Set(vals)];
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (vals[0] - vals[4] === 4) straightHigh = vals[0];
    else if (vals[0] === 14 && vals[1] === 5) straightHigh = 5; // A-2-3-4-5
  }
  const counts = new Map<number, number>();
  for (const v of vals) counts.set(v, (counts.get(v) ?? 0) + 1);
  // groups ordered by size, then by value
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const shape = groups.map((g) => g[1]).join("");
  const kick = groups.map((g) => g[0]);
  let cat: number; let tie: number[];
  if (straightHigh && flush) { cat = 8; tie = [straightHigh]; }
  else if (shape === "41") { cat = 7; tie = kick; }
  else if (shape === "32") { cat = 6; tie = kick; }
  else if (flush) { cat = 5; tie = vals; }
  else if (straightHigh) { cat = 4; tie = [straightHigh]; }
  else if (shape === "311") { cat = 3; tie = kick; }
  else if (shape === "221") { cat = 2; tie = kick; }
  else if (shape === "2111") { cat = 1; tie = kick; }
  else { cat = 0; tie = vals; }
  let n = cat;
  for (let i = 0; i < 5; i++) n = n * 15 + (tie[i] ?? 0);
  return n;
}

/** Best five of up to seven cards. */
export function bestHand(cards: number[]): { score: number; label: string; five: number[] } {
  let best = { score: -1, five: [] as number[] };
  const n = cards.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++)
    for (let d = c + 1; d < n; d++) for (let e = d + 1; e < n; e++) {
      const five = [cards[a], cards[b], cards[c], cards[d], cards[e]];
      const s = score5(five);
      if (s > best.score) best = { score: s, five };
    }
  return { ...best, label: CATEGORY[Math.floor(best.score / 15 ** 5)] };
}

// ------------------------------------------------------------------ helpers

function shuffledDeck(): number[] {
  const d = Array.from({ length: 52 }, (_, i) => i);
  for (let i = d.length - 1; i > 0; i--) { const j = randomInt(i + 1); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

const nextSeat = (from: number, ok: (seat: number) => boolean): number => {
  for (let i = 1; i <= SEATS; i++) { const s = (from + i) % SEATS; if (ok(s)) return s; }
  return -1;
};

function log(s: TableState, text: string, now: number) {
  s.log = [...s.log, { at: now, text }].slice(-30);
}

const player = (h: Hand, seat: number) => h.players.find((p) => p.seat === seat);
const live = (h: Hand) => h.players.filter((p) => !p.folded);
const canAct = (p: HandPlayer) => !p.folded && !p.allIn;

/** Seats that can be dealt in: present, not sitting out, holding at least a big blind. */
export const dealable = (s: TableState) =>
  s.seats.map((x, i) => (x && !x.sittingOut && x.stack >= BIG_BLIND ? i : -1)).filter((i) => i >= 0);

// ------------------------------------------------------------------ hand flow

function pay(s: TableState, h: Hand, p: HandPlayer, amount: number) {
  const seat = s.seats[p.seat];
  const stack = seat && seat.userId === p.userId ? seat.stack : 0;
  const put = Math.min(amount, stack);
  if (seat && seat.userId === p.userId) seat.stack -= put;
  p.bet += put; p.total += put;
  if (seat && seat.userId === p.userId && seat.stack === 0) p.allIn = true;
  return put;
}

export function startHand(s: TableState, now: number): boolean {
  const seats = dealable(s);
  if (seats.length < 2) return false;
  const inHand = new Set(seats);
  const dealer = nextSeat(s.dealer, (i) => inHand.has(i));
  const headsUp = seats.length === 2;
  const sbSeat = headsUp ? dealer : nextSeat(dealer, (i) => inHand.has(i));
  const bbSeat = nextSeat(sbSeat, (i) => inHand.has(i));
  const deck = shuffledDeck();
  s.handNo += 1;
  s.dealer = dealer;
  const players: HandPlayer[] = seats.map((i) => ({
    seat: i, userId: s.seats[i]!.userId, handle: s.seats[i]!.handle, hole: [], play: !!s.seats[i]!.play, house: !!s.seats[i]!.house,
    bet: 0, total: 0, folded: false, allIn: false, acted: false, left: false,
  }));
  // deal two cards each, one at a time, starting left of the dealer
  const order = [...players].sort((a, b) => ((a.seat - dealer + SEATS) % SEATS || SEATS) - ((b.seat - dealer + SEATS) % SEATS || SEATS));
  for (let r = 0; r < 2; r++) for (const p of order) p.hole.push(deck.pop()!);
  const h: Hand = {
    no: s.handNo, deck, board: [], dealer, sbSeat, bbSeat, players, stage: "preflop",
    toAct: null, deadline: null, currentBet: BIG_BLIND, minRaise: BIG_BLIND,
  };
  s.hand = h;
  s.nextHandAt = null;
  pay(s, h, player(h, sbSeat)!, SMALL_BLIND);
  pay(s, h, player(h, bbSeat)!, BIG_BLIND);
  h.currentBet = Math.max(...players.map((p) => p.bet));
  log(s, `Hand #${h.no}: ${s.seats[sbSeat]!.handle} posts the small blind, ${s.seats[bbSeat]!.handle} the big blind`, now);
  setToAct(s, h, bbSeat, now);
  return true;
}

/**
 * After an action (or at the start of a street), hand the turn to the next player after `from` who still
 * has to act, or move the hand on when nobody does.
 */
function setToAct(s: TableState, h: Hand, from: number, now: number) {
  if (live(h).length === 1) { finish(s, h, now); return; }
  const actors = h.players.filter(canAct);
  const pending = actors.filter((p) => !p.acted || p.bet < h.currentBet);
  // Street over: everyone has acted and matched, or a lone player with chips faces no bet to answer.
  if (pending.length === 0 || (actors.length === 1 && actors[0].bet >= h.currentBet)) { nextStreet(s, h, now); return; }
  const waiting = new Set(pending.map((p) => p.seat));
  h.toAct = nextSeat(from, (i) => waiting.has(i));
  h.deadline = now + ACTION_MS;
}

function nextStreet(s: TableState, h: Hand, now: number) {
  for (const p of h.players) { p.bet = 0; p.acted = false; }
  h.currentBet = 0; h.minRaise = BIG_BLIND; h.toAct = null; h.deadline = null;
  if (h.stage === "river") { finish(s, h, now); return; }
  h.deck.pop(); // burn
  if (h.stage === "preflop") { h.board.push(h.deck.pop()!, h.deck.pop()!, h.deck.pop()!); h.stage = "flop"; }
  else if (h.stage === "flop") { h.board.push(h.deck.pop()!); h.stage = "turn"; }
  else { h.board.push(h.deck.pop()!); h.stage = "river"; }
  // nobody (or only one player) can still bet: deal the rest without stopping
  if (h.players.filter(canAct).length < 2) { nextStreet(s, h, now); return; }
  setToAct(s, h, h.dealer, now);
}

/** Settle the hand: return any uncalled bet, split main and side pots, take the rake. */
function finish(s: TableState, h: Hand, now: number) {
  const contenders = live(h);
  const showdown = contenders.length > 1;
  if (showdown) while (h.board.length < 5) { h.deck.pop(); h.board.push(h.deck.pop()!); }

  // An uncalled bet goes straight back and is never raked.
  let returned: Result["returned"] = null;
  const byTotal = [...h.players].sort((a, b) => b.total - a.total);
  if (byTotal.length > 1 && byTotal[0].total > byTotal[1].total) {
    const top = byTotal[0];
    const extra = top.total - byTotal[1].total;
    top.total -= extra;
    credit(s, top, extra);
    returned = { seat: top.seat, amount: extra };
  }

  const scores = new Map(contenders.map((p) => [p.seat, bestHand([...p.hole, ...h.board])]));
  const levels = [...new Set(h.players.map((p) => p.total).filter((t) => t > 0))].sort((a, b) => a - b);
  const won = new Map<number, number>();
  const refunded = new Map<number, number>();
  const add = (m: Map<number, number>, seat: number, n: number) => { if (n > 0) m.set(seat, (m.get(seat) ?? 0) + n); };
  const rakeOf = (n: number) => Math.floor((n * POKER_RAKE_BPS) / 10_000);
  const leftOfDealer = (a: HandPlayer, b: HandPlayer) =>
    ((a.seat - h.dealer + SEATS) % SEATS || SEATS) - ((b.seat - h.dealer + SEATS) % SEATS || SEATS);
  const splitTo = (winners: HandPlayer[], amount: number) => {
    const each = Math.floor(amount / winners.length);
    let odd = amount - each * winners.length; // odd units go to the first winner left of the dealer
    for (const w of [...winners].sort(leftOfDealer)) { add(won, w.seat, each + (odd > 0 ? 1 : 0)); if (odd > 0) odd--; }
  };

  // Each pot (main, then side pots) is settled with the best hand among everyone still in it.
  // House-backed operator seats are real gold: they win and lose against players like anyone else.
  // Operators playing with play gold ("play") are kept apart from real gold:
  //  - If a player ties with a play-gold operator, the real gold is split one share per winner: the
  //    players keep theirs (less 10%) and the operator's shares go back to whoever put the gold in.
  //  - If a player (or house seat) holds the best hand, they win the real gold in the pot as usual,
  //    less the house's rake. The play-gold operator's chips simply disappear, so the house loses nothing.
  //    If the only real gold in the pot is the winner's own, it just goes back to them, untouched.
  //  - If only a play-gold operator holds the best hand, the hand doesn't count for real gold: everyone
  //    who put real gold into that pot gets all of it back, with nothing taken by the house. The operator
  //    is paid in play gold (the whole pot, less the rake).
  let prev = 0, carryReal = new Map<number, number>(), carryPlay = 0, potTotal = 0, rakeTotal = 0;
  for (const level of levels) {
    const inThis = new Map(carryReal);
    let playPot = carryPlay;
    for (const p of h.players) {
      const c = Math.min(p.total, level) - Math.min(p.total, prev);
      if (c <= 0) continue;
      if (p.play) playPot += c; else inThis.set(p.seat, (inThis.get(p.seat) ?? 0) + c);
    }
    prev = level;
    const eligible = contenders.filter((p) => p.total >= level);
    if (!eligible.length) { carryReal = inThis; carryPlay = playPot; continue; } // rolls into the next pot
    carryReal = new Map(); carryPlay = 0;
    const realPot = [...inThis.values()].reduce((a, b) => a + b, 0);

    const best = Math.max(...eligible.map((p) => scores.get(p.seat)!.score));
    const top = eligible.filter((p) => scores.get(p.seat)!.score === best);
    const realTop = top.filter((p) => !p.play);

    if (realPot > 0) {
      const ownOnly = [...inThis.keys()].every((seat) => realTop.some((p) => p.seat === seat));
      if (realTop.length && ownOnly) {
        // The only real gold here is the winners' own (they beat play gold): it simply goes back to them.
        for (const [seat, c] of inThis) add(refunded, seat, c);
      } else if (realTop.length && realTop.length === top.length) {
        const rake = rakeOf(realPot);
        splitTo(realTop, realPot - rake);
        rakeTotal += rake;
        potTotal += realPot;
      } else if (realTop.length) {
        // A tie between players and a play-gold operator. The real gold is split as in any tie, one share
        // per winner. The players' shares are theirs (less the house's 10%). The operator's shares go back
        // to the players who put the gold in, untouched, so nobody loses real gold to the operator.
        const perWinner = Math.floor(realPot / top.length);
        const playersPart = perWinner * realTop.length + (realPot - perWinner * top.length); // odd units to players
        const opsPart = realPot - playersPart;
        const rake = rakeOf(playersPart);
        splitTo(realTop, playersPart - rake);
        rakeTotal += rake;
        potTotal += playersPart;
        let left = opsPart;
        const contributors = [...inThis.entries()];
        contributors.forEach(([seat, c], i) => {
          const back = i === contributors.length - 1 ? left : Math.floor((opsPart * c) / realPot);
          left -= back;
          add(refunded, seat, back);
        });
      } else {
        for (const [seat, c] of inThis) add(refunded, seat, c); // a play-gold operator won: nobody loses real gold
      }
    }

    const opsTop = top.filter((p) => p.play);
    if (opsTop.length) {
      const whole = realPot + playPot;
      const share = Math.floor((whole - rakeOf(whole)) / top.length);
      for (const o of opsTop) add(won, o.seat, share);
    }
  }
  for (const [seat, amount] of won) credit(s, player(h, seat)!, amount);
  for (const [seat, amount] of refunded) credit(s, player(h, seat)!, amount);
  let houseNet = 0, houseIn = 0;
  const nets: { userId: string; net: number }[] = [];
  for (const p of h.players) {
    const back = (won.get(p.seat) ?? 0) + (refunded.get(p.seat) ?? 0);
    if (p.house) { houseNet += back - p.total; houseIn += p.total; }
    else if (!p.play) nets.push({ userId: p.userId, net: back - p.total });
  }

  const result: Result = {
    no: h.no, board: h.board, pot: potTotal, rake: rakeTotal, endedAt: now, showdown, returned,
    playIn: h.players.reduce((a, p) => a + (p.play ? p.total : 0), 0),
    realIn: h.players.reduce((a, p) => a + (p.play ? 0 : p.total), 0),
    split: showdown && (() => {
      const best = Math.max(...contenders.map((p) => scores.get(p.seat)!.score));
      return contenders.filter((p) => scores.get(p.seat)!.score === best).length > 1;
    })(),
    winners: [...won.entries()].map(([seat, amount]) => {
      const p = player(h, seat)!;
      return { seat, userId: p.userId, handle: p.handle, amount, label: showdown ? scores.get(seat)!.label : null, play: !!p.play, house: !!p.house };
    }),
    houseNet, houseIn, nets,
    refunds: [...refunded.entries()].map(([seat, amount]) => ({ seat, handle: player(h, seat)!.handle, amount })),
    shown: showdown ? contenders.map((p) => ({ seat: p.seat, handle: p.handle, cards: p.hole, label: scores.get(p.seat)!.label })) : [],
  };
  for (const w of result.winners) log(s, `${w.handle} wins ${fmt(w.amount)}${w.play ? " play gold" : w.house ? " for the house" : ""}${w.label ? ` with ${w.label.toLowerCase()}` : ""}`, now);
  for (const r of result.refunds ?? []) log(s, `${r.handle} gets ${fmt(r.amount)} back in full (play-gold hand)`, now);
  s.lastResult = result;
  s.hand = null;
  s.nextHandAt = now + (showdown ? SHOWDOWN_PAUSE_MS : FOLD_WIN_PAUSE_MS);
  return result;
}

function credit(s: TableState, p: HandPlayer, amount: number) {
  const seat = s.seats[p.seat];
  // A player who left folded, so they cannot win a pot, but an uncalled bet of theirs can come back.
  if (seat && seat.userId === p.userId) seat.stack += amount;
  else (s.owed ??= []).push({ userId: p.userId, amount, play: !!p.play, house: !!p.house });
}

const fmt = (units: number) => `${(units / SCALE).toLocaleString(undefined, { maximumFractionDigits: 4 })}`;

// ------------------------------------------------------------------ player actions

export type Action =
  | { type: "fold" } | { type: "check" } | { type: "call" }
  | { type: "raise"; to: number } | { type: "allin" };

export class PokerError extends Error {}

export function act(s: TableState, seat: number, action: Action, now: number) {
  const h = s.hand;
  if (!h || h.toAct !== seat) throw new PokerError("It isn't your turn");
  const p = player(h, seat)!;
  const stack = s.seats[seat]?.stack ?? 0;
  const toCall = h.currentBet - p.bet;
  const name = p.handle;

  if (action.type === "fold") { p.folded = true; log(s, `${name} folds`, now); }
  else if (action.type === "check") {
    if (toCall > 0) throw new PokerError("You can't check; there is a bet to call");
    log(s, `${name} checks`, now);
  } else if (action.type === "call") {
    if (toCall <= 0) throw new PokerError("Nothing to call");
    const put = pay(s, h, p, toCall);
    log(s, `${name} ${p.allIn ? "calls all in for" : "calls"} ${fmt(put)}`, now);
  } else {
    const maxTo = p.bet + stack;
    const to = action.type === "allin" ? maxTo : Math.floor(action.to);
    if (to > maxTo) throw new PokerError("You don't have that many chips");
    if (to <= h.currentBet) {
      if (action.type !== "allin") throw new PokerError("A raise must be more than the current bet");
      const put = pay(s, h, p, to - p.bet); // all in for less than a call
      log(s, `${name} calls all in for ${fmt(put)}`, now);
    } else {
      const raiseBy = to - h.currentBet;
      if (raiseBy < h.minRaise && to < maxTo) throw new PokerError(`The minimum raise is to ${fmt(h.currentBet + h.minRaise)}`);
      pay(s, h, p, to - p.bet);
      if (raiseBy >= h.minRaise) h.minRaise = raiseBy;
      const verb = h.currentBet === 0 ? "bets" : "raises to";
      h.currentBet = to;
      for (const o of h.players) if (o !== p && canAct(o)) o.acted = false;
      log(s, `${name} ${p.allIn ? "goes all in," : ""} ${verb} ${fmt(to)}`.replace(", bets", " for").replace(", raises to", " to"), now);
    }
  }
  p.acted = true;
  setToAct(s, h, seat, now);
}

/** Fold a player out of turn (they left the table). */
export function foldOut(s: TableState, seat: number, now: number, why: string) {
  const h = s.hand;
  const p = h && player(h, seat);
  if (!h || !p || p.folded) return;
  if (h.toAct === seat) { act(s, seat, { type: "fold" }, now); return; }
  p.folded = true;
  log(s, `${p.handle} folds (${why})`, now);
  if (live(h).length === 1) { finish(s, h, now); return; }
  // Re-check whether the street can still continue with the current player to act.
  const actors = h.players.filter(canAct);
  const pending = actors.filter((a) => !a.acted || a.bet < h.currentBet);
  if (pending.length === 0 || (actors.length === 1 && actors[0].bet >= h.currentBet)) nextStreet(s, h, now);
}

/** Timeouts, idle players and starting the next hand. Safe to call on every request. */
export function tick(s: TableState, now: number, opts: { noNewHands?: boolean } = {}) {
  const h = s.hand;
  if (h && h.toAct !== null && h.deadline !== null && now >= h.deadline) {
    const seat = h.toAct;
    const p = player(h, seat)!;
    const seatRow = s.seats[seat];
    if (p.bet >= h.currentBet) act(s, seat, { type: "check" }, now);
    else act(s, seat, { type: "fold" }, now);
    if (seatRow && seatRow.userId === p.userId && !seatRow.sittingOut) {
      seatRow.sittingOut = true; seatRow.sitOutSince = now;
      log(s, `${p.handle} ran out of time and is sitting out`, now);
    }
  }
  for (const seat of s.seats) {
    if (seat && !seat.sittingOut && now - seat.lastSeen > IDLE_SIT_OUT_MS) { seat.sittingOut = true; seat.sitOutSince = now; }
  }
  if (!s.hand && (s.nextHandAt === null || now >= s.nextHandAt)) {
    if (opts.noNewHands || !startHand(s, now)) s.nextHandAt = null;
  }
}
