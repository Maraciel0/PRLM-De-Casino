"use client";
import { useEffect, useState } from "react";
import { api, useSession } from "./Client";
import { formatAmount, parseAmount } from "@/lib/money";
import RichText from "./RichText";

type T = { id: string; direction: string; amount: number; status: string; refCode: string };

export default function WalletPanel() {
  const { user, loading, text } = useSession();
  const signedIn = Boolean(user);
  // Operator gold is play money: it never counts as the house's money, and withdrawing it just removes it.
  const playMoney = user?.role === "operator";
  const [balance, setBalance] = useState(0);
  const [moves, setMoves] = useState<T[]>([]);
  // Wallet entries that carry a note for the player, such as chips returned from an idle poker seat.
  const [notes, setNotes] = useState<{ id: string; delta: number; ref: string | null; createdAt: string }[]>([]);
  const [depositFeeBps, setDepositFeeBps] = useState(0);
  const [amount, setAmount] = useState("");
  const [txId, setTxId] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const load = () =>
    api<{ balance: number; transfers: T[]; depositFeeBps?: number; entries?: { id: string; kind: string; delta: number; ref: string | null; createdAt: string }[] }>("/api/wallet").then((d) => {
      setNotes((d.entries ?? []).filter((e) => e.kind === "poker_idle_cashout"));
      setBalance(d.balance);
      setMoves(d.transfers);
      setDepositFeeBps(d.depositFeeBps ?? 0);
    });

  useEffect(() => {
    if (!user) return;
    load().catch(() => {});
  }, [user]);

  async function deposit() {
    setMsg(null);
    try {
      const r = await api<{ transfer: { refCode: string } }>("/api/wallet/deposit", {
        method: "POST",
        body: JSON.stringify({ amount, gameTxId: txId, idempotencyKey: crypto.randomUUID() }),
      });
      setMsg(`Ticket ${r.transfer.refCode} queued for review.`);
      load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  async function withdraw() {
    setMsg(null);
    try {
      const r = await api<{ playMoney?: boolean }>("/api/wallet/withdraw", {
        method: "POST",
        body: JSON.stringify({ amount, idempotencyKey: crypto.randomUUID() }),
      });
      setMsg(r.playMoney
        ? "Play gold removed. Nothing is sent in-game."
        : "Withdrawal held. The house sends within the stated SLA.");
      load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  if (loading) return <p className="text-neutral-500">Loading…</p>;

  return (
    <div className="space-y-5">
      <div className="card">
        <h1 className="text-lg font-semibold">{text.walletTitle ?? "Wallet"}</h1>
        <p className="mt-3 text-3xl font-semibold tabular-nums">
          {signedIn ? formatAmount(balance) : "—"} <span className="text-sm text-neutral-500">{playMoney ? "play gold" : "gold"}</span>
        </p>
        {playMoney && (
          <p className="mt-1 text-xs text-neutral-500">
            Operator gold is play money. It stays out of the house&rsquo;s figures and shared pools. Withdrawing it
            removes it straight away; nothing is sent in-game.
          </p>
        )}
        <input
          className="mt-4"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={text.walletAmountPlaceholder ?? "Amount"}
          inputMode="decimal"
          disabled={!signedIn}
        />
        <input
          className="mt-2"
          value={txId}
          onChange={(e) => setTxId(e.target.value)}
          placeholder={text.walletTxPlaceholder ?? "In-game transaction ID (deposits only)"}
          disabled={!signedIn}
        />
        <div className="mt-3 flex gap-2">
          <button onClick={deposit} disabled={!signedIn || !amount || !txId}>
            {text.walletDeposit ?? "Deposit"}
          </button>
          <button className="ghost" onClick={withdraw} disabled={!signedIn || !amount}>
            {text.walletWithdraw ?? "Withdraw"}
          </button>
        </div>
        {signedIn && depositFeeBps > 0 && !playMoney && (
          <p className="mt-3 text-xs text-neutral-400">
            Deposit fee: <strong>{depositFeeBps / 100}%</strong> of each deposit. Send the amount plus the fee in-game
            {(() => {
              try {
                if (!amount) return null;
                const units = parseAmount(amount);
                const fee = Math.floor((units * depositFeeBps) / 10_000);
                return <> (<strong>{formatAmount(units + fee)}</strong> for this deposit: {formatAmount(units)} + {formatAmount(fee)} fee)</>;
              } catch { return null; }
            })()}
            ; your balance is credited the amount.
          </p>
        )}
        {signedIn ? (
          <p className="mt-3 text-xs text-neutral-500">
            Send deposits in-game to <strong>{process.env.NEXT_PUBLIC_HOUSE ?? "the house account"}</strong> first, then submit the ticket.
          </p>
        ) : (
          <p className="mt-3 text-sm text-amber-400">
            {text.walletPreviewNote ?? "This is a preview. Sign in to see your balance and history, and to deposit or withdraw."}{" "}
            <a href="/login" className="text-gold-bright underline">
              {text.navSignIn ?? "Sign in"}
            </a>
          </p>
        )}
        {msg && <p className="mt-2 text-sm text-amber-400">{msg}</p>}
      </div>

      {/* Deposit and withdrawal instructions, edited under Admin → Site text (walletGuideTitle, walletGuideBody). */}
      {text.walletGuideBody?.trim() && (
        <section className="card" aria-labelledby="wallet-guide-title">
          <h2 id="wallet-guide-title" className="font-medium">{text.walletGuideTitle ?? "How to deposit and withdraw"}</h2>
          <RichText text={text.walletGuideBody} className="mt-3 text-sm" />
        </section>
      )}

      <div className="card">
        <h2 className="font-medium">{text.walletHistory ?? "History"}</h2>
        <ul className="mt-2 divide-y divide-neutral-800 text-sm">
          {moves.map((t) => (
            <li key={t.id} className="flex justify-between py-2">
              <span className={t.direction === "deposit" ? "text-emerald-400" : "text-red-400"}>
                {t.direction === "deposit" ? "+" : "−"}{formatAmount(t.amount)}
              </span>
              <span className="text-neutral-500">{t.refCode} · {t.status}</span>
            </li>
          ))}
          {notes.map((n) => (
            <li key={n.id} className="flex justify-between gap-3 py-2">
              <span className="text-emerald-400">+{formatAmount(n.delta)}</span>
              <span className="text-right text-neutral-500">{n.ref} · {new Date(n.createdAt).toLocaleDateString()}</span>
            </li>
          ))}
          {!signedIn && (
            <li className="py-2 text-neutral-500">
              {text.walletHistoryPreview ?? "Sign in to see your transfer history."}
            </li>
          )}
          {signedIn && !moves.length && <li className="py-2 text-neutral-500">{text.walletEmpty ?? "Nothing yet."}</li>}
        </ul>
      </div>
    </div>
  );
}
