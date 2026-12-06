"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, useSession } from "./Client";
import { formatAmount, parseAmount } from "@/lib/money";
import { rankOf, suitOf, isRed, RANK_LABELS, SUIT_SYMBOLS } from "@/lib/blackjack";
import type { PokerView } from "@/lib/poker-store";
import ChipStack from "./ChipStack";

const POLL_MS = 1500;

function Card({ card, hidden, small }: { card: number | null; hidden?: boolean; small?: boolean }) {
  const face = card === null ? null : { rank: RANK_LABELS[rankOf(card)], suit: SUIT_SYMBOLS[suitOf(card)], red: isRed(card) };
  return (
    <div className={`pcard ${small ? "pk-small" : ""} ${hidden || !face ? "hidden" : ""}`}>
      <div className="pcard-inner">
        <div className="pcard-back" />
        <div className={`pcard-face ${face?.red ? "red" : ""}`}>
          {face && (
            <>
              <span className="corner"><span>{face.rank}</span><span>{face.suit}</span></span>
              <span className="pip-big" aria-hidden="true">{face.suit}</span>
              <span className="corner flip"><span>{face.rank}</span><span>{face.suit}</span></span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const STAGE: Record<string, string> = { preflop: "Pre-flop", flop: "Flop", turn: "Turn", river: "River" };
const describeCard = (c: number) => `${RANK_LABELS[rankOf(c)]}${SUIT_SYMBOLS[suitOf(c)]}`;

/** Seat positions around the oval, with the viewer's own seat always at the bottom. */
function seatPos(displayIndex: number, total: number) {
  const a = (Math.PI / 2) + (displayIndex * 2 * Math.PI) / total;
  return { x: 50 + 43 * Math.cos(a), y: 50 + 40 * Math.sin(a) };
}

export default function Poker() {
  const { user, loading, balance: sessionBalance, text } = useSession();
  const [view, setView] = useState<PokerView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [buyIn, setBuyIn] = useState("100");
  const [choosing, setChoosing] = useState<number | null>(null);
  const [raiseTo, setRaiseTo] = useState("");
  const [topUp, setTopUp] = useState("");
  const [balance, setBalance] = useState(0);
  const [, setTick] = useState(0);
  const table = "main";
  // Operators choose how their seat is backed: their own play gold, or the house's gold.
  const [mode, setMode] = useState<"play" | "house">("play");
  const skew = useRef(0);

  useEffect(() => { if (!loading) setBalance(sessionBalance); }, [loading, sessionBalance]);

  const accept = useCallback((v: PokerView) => {
    skew.current = v.serverNow - Date.now();
    setView(v);
  }, []);

  const load = useCallback(async () => {
    try { accept(await api<PokerView>(`/api/poker?table=${table}`)); setErr((e) => (e === "Connection lost" ? null : e)); }
    catch { setErr("Connection lost"); }
  }, [accept, table]);

  useEffect(() => {
    void load();
    const i = setInterval(() => void load(), POLL_MS);
    const t = setInterval(() => setTick((n) => n + 1), 250); // keeps the turn timer moving between polls
    return () => { clearInterval(i); clearInterval(t); };
  }, [load]);

  async function send(body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      accept(await api<PokerView>("/api/poker", { method: "POST", body: JSON.stringify({ ...body, table }) }));
      if (["sit", "topup", "leave"].includes(String(body.action))) {
        api<{ balance: number }>("/api/wallet").then((w) => setBalance(w.balance)).catch(() => {});
      }
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    } finally { setBusy(false); }
  }

  // Default the raise box to the minimum each time the turn comes round.
  const you = view?.you;
  const turnKey = view?.hand ? `${view.hand.no}-${view.hand.stage}-${view.hand.currentBet}` : "";
  useEffect(() => { if (you) setRaiseTo(formatAmount(you.minRaiseTo).replace(/,/g, "")); }, [turnKey, !!you]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!view) return <p className="text-neutral-500">{err ?? "Loading the table…"}</p>;

  const { limits, hand, seats, mySeat, lastResult } = view;
  const now = Date.now() + skew.current;
  const isOperator = user?.role === "operator";
  const me = mySeat !== null ? seats[mySeat] : null;
  const rotate = mySeat ?? 0;
  const potShown = hand?.pot ?? 0;
  let raiseUnits = 0;
  try { raiseUnits = parseAmount(raiseTo); } catch { raiseUnits = 0; }
  const nextHandIn = !hand && view.nextHandAt ? Math.max(0, Math.ceil((view.nextHandAt - now) / 1000)) : null;
  const seatedCount = seats.filter((s) => s && !s.sittingOut).length;

  return (
    <div className="space-y-4">
      <section className="card space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="eyebrow">Parlamentum · Texas Hold&rsquo;em</p>
            <h1 className="text-2xl font-semibold">{text.pokerTitle ?? "Poker"}</h1>
            <p className="mt-1 max-w-xl text-sm text-neutral-400">
              {text.pokerIntro ?? "No-limit Texas Hold'em for up to nine players. Chips cost 1 gold each, and the house takes 10% of every pot won."}
            </p>
          </div>
          <div className="stat text-right">
            <p className="stat-label">Wallet</p>
            <p className="stat-value gold">{user ? formatAmount(balance) : "—"}</p>
          </div>
        </div>

        {isOperator && (
          <div className="space-y-2">
            <div className="dice-tabs" role="tablist" aria-label="Play for">
              {(["play", "house"] as const).map((m) => {
                const current = me ? (me.house ? "house" : "play") : mode;
                return (
                  <button key={m} className="dice-tab" role="tab" aria-pressed={current === m}
                    disabled={busy || (!!me && me.inHand)}
                    onClick={() => { setMode(m); if (me && current !== m) void send({ action: "mode", mode: m }); }}>
                    {m === "play" ? "Play gold (can't win)" : "Play for the house"}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-neutral-500">
              {(me ? me.house : mode === "house")
                ? "Your chips are the house's real gold, not from your wallet. Players can win them, and anything you win goes to house profit."
                : "You play with your own play gold. If you win a pot, players get all their chips back; if a player wins, your play chips just disappear. Nothing moves in the house's figures."}
              {me?.inHand && " You can switch between hands."}
            </p>
          </div>
        )}

        <div className="poker-table" style={{ ["--cw" as string]: "clamp(2.1rem, 5.2vw, 3.2rem)" }}>
          <div className="poker-felt">
            <div className="poker-center">
              <p className="poker-stage">
                {hand ? `Hand #${hand.no} · ${STAGE[hand.stage]}` : seatedCount < 2 ? "Waiting for players" : nextHandIn !== null ? `Next hand in ${nextHandIn}s` : "Shuffling…"}
              </p>
              <div className="poker-board" aria-label={`Board: ${(hand?.board ?? lastResult?.board ?? []).map(describeCard).join(" ") || "no cards"}`}>
                {Array.from({ length: 5 }, (_, i) => {
                  const c = (hand?.board ?? lastResult?.board ?? [])[i];
                  return c === undefined ? <span key={i} className="poker-slot" /> : <Card key={`${hand?.no ?? lastResult?.no}-${i}`} card={c} />;
                })}
              </div>
              {hand && potShown > 0 && (
                <div className="poker-pot">
                  <ChipStack amount={potShown} size="lg" /><span className="sr-only">Pot {formatAmount(potShown)}</span>
                  {/* play-gold operators' chips are in the pot but are never real gold: say so */}
                  {(hand.playPot ?? 0) > 0 && <span className="poker-rake block">incl. {formatAmount(hand.playPot)} operator play gold</span>}
                </div>
              )}
              {!hand && lastResult && (
                <div className="poker-result" role="status">
                  {lastResult.winners.map((w) => (
                    <p key={w.seat}><strong>{w.handle}</strong> wins {formatAmount(w.amount)}{w.play ? " play gold" : w.house ? " for the house" : ""}{w.label ? ` · ${w.label}` : ""}</p>
                  ))}
                  {(lastResult.refunds ?? []).map((r) => (
                    <p key={`r${r.seat}`} className="poker-rake">{r.handle} gets {formatAmount(r.amount)} back{lastResult.split ? " (their share of the split pot)" : " (nothing lost to operator play gold)"}</p>
                  ))}
                  <p className="poker-rake">
                    {lastResult.split && <strong className="text-gold-bright">Split pot · </strong>}
                    Pot {formatAmount((lastResult.realIn ?? lastResult.pot) + (lastResult.playIn ?? 0))}
                    {(lastResult.playIn ?? 0) > 0 && <> (incl. {formatAmount(lastResult.playIn ?? 0)} operator play gold, which isn&rsquo;t real and is never paid out)</>}
                    {" "}· house {limits.rakeBps / 100}% {formatAmount(lastResult.rake)}
                  </p>
                </div>
              )}
            </div>
          </div>

          {seats.map((s, i) => {
            const d = (i - rotate + limits.seats) % limits.seats;
            const pos = seatPos(d, limits.seats);
            const betPos = { x: 50 + (pos.x - 50) * 0.58, y: 50 + (pos.y - 50) * 0.55 };
            const toAct = hand?.toAct === i;
            const left = toAct && hand?.deadline ? Math.max(0, (hand.deadline - now) / limits.actionMs) : 0;
            const winner = !hand && lastResult?.winners.some((w) => w.seat === i);
            return (
              <div key={i}>
                <div
                  className={`poker-seat ${s ? "" : "empty"} ${s?.isYou ? "is-you" : ""} ${toAct ? "is-acting" : ""} ${s?.folded ? "is-folded" : ""} ${winner ? "is-winner" : ""}`}
                  style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                >
                  {s ? (
                    <>
                      {(s.hasCards || s.cards) && (
                        <div className="poker-hole">
                          {s.cards
                            ? s.cards.map((c, k) => <Card key={k} card={c} small={!s.isYou} />)
                            : [0, 1].map((k) => <Card key={k} card={null} hidden small />)}
                        </div>
                      )}
                      <div className="poker-plate">
                        <span className="poker-name">{s.handle}{s.isYou ? " (you)" : ""}</span>
                        <span className="poker-stack">{formatAmount(s.stack)}</span>
                        {s.shownLabel && <span className="poker-tag">{s.shownLabel}</span>}
                        {s.play && <span className="poker-tag muted">Play gold</span>}
                        {s.house && <span className="poker-tag">House</span>}
                        {s.allIn && <span className="poker-tag">All in</span>}
                        {s.folded && <span className="poker-tag muted">Folded</span>}
                        {s.sittingOut && !s.inHand && <span className="poker-tag muted">Sitting out</span>}
                        {toAct && <span className="poker-timer" style={{ transform: `scaleX(${left})` }} />}
                      </div>
                      {hand?.dealer === i && <span className="poker-button" title="Dealer">D</span>}
                    </>
                  ) : (
                    <button
                      className="poker-sit"
                      disabled={!user || mySeat !== null}
                      onClick={() => setChoosing(i)}
                      title={!user ? "Sign in to play" : mySeat !== null ? "You already have a seat" : "Sit here"}
                    >
                      {mySeat === null && user ? "Sit here" : "Open"}
                    </button>
                  )}
                </div>
                {s && s.bet > 0 && (
                  <span className="poker-bet" style={{ left: `${betPos.x}%`, top: `${betPos.y}%` }}><ChipStack amount={s.bet} size="sm" /></span>
                )}
              </div>
            );
          })}
        </div>

        {/* buying in */}
        {choosing !== null && mySeat === null && (
          <div className="poker-panel">
            <p className="text-sm">
              Seat {choosing + 1}: buy in for {formatAmount(limits.minBuyIn)}–{formatAmount(limits.maxBuyIn)} chips ({isOperator ? (mode === "house" ? "the house's gold, not your wallet" : "1 chip = 1 play gold") : "1 chip = 1 gold"}).
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input className="max-w-[9rem]" value={buyIn} onChange={(e) => setBuyIn(e.target.value)} inputMode="decimal" aria-label="Buy-in amount" />
              <button disabled={busy} onClick={async () => {
                let amount = 0; try { amount = parseAmount(buyIn); } catch { setErr("Enter an amount"); return; }
                if (await send({ action: "sit", seat: choosing, amount: formatAmount(amount).replace(/,/g, ""), ...(isOperator ? { mode } : {}) })) setChoosing(null);
              }}>Buy in &amp; sit</button>
              <button className="ghost" onClick={() => setChoosing(null)}>Cancel</button>
            </div>
          </div>
        )}

        {/* acting */}
        {you && (
          <div className="poker-actions" role="group" aria-label="Your turn">
            <button className="danger" disabled={busy} onClick={() => send({ action: "fold" })}>Fold</button>
            {you.canCheck
              ? <button className="ghost" disabled={busy} onClick={() => send({ action: "check" })}>Check</button>
              : <button disabled={busy} onClick={() => send({ action: "call" })}>Call {formatAmount(you.toCall)}</button>}
            {you.maxRaiseTo > (hand?.currentBet ?? 0) && (
              <div className="poker-raise">
                <input
                  type="range" min={you.minRaiseTo} max={you.maxRaiseTo} step={100}
                  value={Math.min(Math.max(raiseUnits || you.minRaiseTo, you.minRaiseTo), you.maxRaiseTo)}
                  onChange={(e) => setRaiseTo(formatAmount(Number(e.target.value)).replace(/,/g, ""))}
                  aria-label="Raise amount"
                />
                <input className="w-24" value={raiseTo} onChange={(e) => setRaiseTo(e.target.value)} inputMode="decimal" aria-label="Raise to" />
                <button disabled={busy || raiseUnits < you.minRaiseTo || raiseUnits > you.maxRaiseTo}
                  onClick={() => send({ action: "raise", to: raiseTo })}>
                  {(hand?.currentBet ?? 0) === 0 ? "Bet" : "Raise to"} {raiseUnits ? formatAmount(raiseUnits) : ""}
                </button>
                <button className="ghost" disabled={busy} onClick={() => send({ action: "allin" })}>All in</button>
              </div>
            )}
          </div>
        )}

        {/* seat controls */}
        {me && (
          <div className="poker-panel flex flex-wrap items-center gap-2">
            <span className="text-sm text-neutral-400">Seat {mySeat! + 1} · {formatAmount(me.stack)} chips</span>
            {me.sittingOut
              ? <button disabled={busy} onClick={() => send({ action: "back" })}>I&rsquo;m back</button>
              : <button className="ghost" disabled={busy} onClick={() => send({ action: "sitout" })}>Sit out next hand</button>}
            <input className="w-24" value={topUp} onChange={(e) => setTopUp(e.target.value)} placeholder="Chips" inputMode="decimal" aria-label="Chips to add" />
            <button className="ghost" disabled={busy || !topUp} onClick={async () => { if (await send({ action: "topup", amount: topUp })) setTopUp(""); }}>Add chips</button>
            <button className="ghost" disabled={busy} onClick={() => send({ action: "leave" })}>Leave table &amp; cash out</button>
          </div>
        )}

        {err && <p className="text-sm text-red-400">{err}</p>}
        {!user && <p className="text-sm text-neutral-400">You&rsquo;re watching. <a href="/login" className="text-gold-bright underline">Sign in</a> to take a seat.</p>}
      </section>

      <section className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="card">
          <h2 className="font-medium">Table rules</h2>
          <ul className="mt-2 space-y-1 text-sm text-neutral-400">
            <li>No-limit Texas Hold&rsquo;em, up to {limits.seats} players.</li>
            <li>Blinds {formatAmount(limits.smallBlind)} / {formatAmount(limits.bigBlind)}. Buy in for {formatAmount(limits.minBuyIn)}–{formatAmount(limits.maxBuyIn)} chips.</li>
            <li>1 chip = 1 gold. Leave the table any time to cash your chips back into gold.</li>
            <li>The house takes {limits.rakeBps / 100}% of every pot won. Uncalled bets are returned in full.</li>
            <li>You have {limits.actionMs / 60_000} minutes to act, or you check (or fold) and sit out.</li>
            <li>After 2 hours without playing, you leave the table and your chips go back to your wallet.</li>
            <li>Operators sit with you either with play gold or for the house; their seat shows which. If a play-gold operator wins a pot, everyone gets their chips back in full. House chips are real: win them and they&rsquo;re yours.</li>
          </ul>
        </div>
        <div className="card">
          <h2 className="font-medium">Table log</h2>
          <ul className="mt-2 space-y-1 text-sm text-neutral-400">
            {[...view.log].reverse().map((l, i) => <li key={`${l.at}-${i}`}>{l.text}</li>)}
            {!view.log.length && <li>Nothing yet.</li>}
          </ul>
        </div>
      </section>
    </div>
  );
}
