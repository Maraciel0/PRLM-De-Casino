"use client";
import { useEffect, useState } from "react";
import { api } from "@/components/Client";
import { formatAmount, parseAmount } from "@/lib/money";

type Kind = "deposit" | "withdraw";
type Stats = { depositFeeBps: number; exportTaxBps: number };

/** Record gold received from, or paid out to, a player outside the request queue. */
export default function Page() {
  const [kind, setKind] = useState<Kind>("deposit");
  const [handle, setHandle] = useState("");
  const [amount, setAmount] = useState("");
  // Fee box: empty means "the usual percentage"; type an amount to charge something else.
  const [fee, setFee] = useState("");
  const [gameTxId, setGameTxId] = useState("");
  const [note, setNote] = useState("");
  const [cfg, setCfg] = useState<Stats | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    api<Stats>("/api/admin/stats").then(setCfg).catch(() => {});
  }, []);

  let amt = 0, feeAmt = 0;
  try { amt = amount ? parseAmount(amount) : 0; } catch { amt = 0; }
  const defaultFee = cfg ? Math.floor((amt * cfg.depositFeeBps) / 10_000) : 0;
  try { feeAmt = fee ? parseAmount(fee) : defaultFee; } catch { feeAmt = defaultFee; }
  const tax = cfg ? Math.floor(((amt + feeAmt) * cfg.exportTaxBps) / 10_000) : 0;

  async function submit() {
    setMsg(null);
    setBusy(true);
    try {
      await api("/api/admin/manual", {
        method: "POST",
        body: JSON.stringify({
          handle, kind, amount, gameTxId, note, idempotencyKey: crypto.randomUUID(),
          ...(kind === "deposit" && fee ? { fee } : {}),
        }),
      });
      setMsg({
        ok: true,
        text: kind === "deposit"
          ? `Credited ${formatAmount(amt)} gold to ${handle}.`
          : `Took ${formatAmount(amt)} gold off ${handle}'s balance as paid out.`,
      });
      setAmount(""); setFee(""); setGameTxId(""); setNote("");
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Record transfer</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Write in gold you have received from a player, or paid out to one, in-game. It goes straight onto their
          balance and into the treasury, with no queue. Every entry is kept in the audit log.
        </p>
      </div>

      <div className="dice-tabs">
        <button className="dice-tab" aria-pressed={kind === "deposit"} onClick={() => setKind("deposit")}>Deposit received</button>
        <button className="dice-tab" aria-pressed={kind === "withdraw"} onClick={() => setKind("withdraw")}>Withdrawal paid out</button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="text-neutral-400">Player (in-game name)</span>
          <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="e.g. Dylan" />
        </label>
        <label className="block text-sm">
          <span className="text-neutral-400">{kind === "deposit" ? "Amount to credit" : "Amount paid out"}</span>
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="Gold" />
        </label>
        {kind === "deposit" && (
          <label className="block text-sm">
            <span className="text-neutral-400">Fee charged{cfg ? ` (usually ${cfg.depositFeeBps / 100}%)` : ""}</span>
            <input value={fee} onChange={(e) => setFee(e.target.value)} inputMode="decimal" placeholder={formatAmount(defaultFee)} />
          </label>
        )}
        <label className="block text-sm">
          <span className="text-neutral-400">In-game transaction ID (optional)</span>
          <input value={gameTxId} onChange={(e) => setGameTxId(e.target.value)} />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="text-neutral-400">Note (optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why this was entered by hand" />
        </label>
      </div>

      {kind === "deposit" && cfg && amt > 0 && (
        <p className="text-sm text-neutral-400">
          Player sent {formatAmount(amt + feeAmt)} · export tax {formatAmount(tax)} ({cfg.exportTaxBps / 100}%) ·
          house receives {formatAmount(amt + feeAmt - tax)} · player credited <strong>{formatAmount(amt)}</strong> ·
          profit {feeAmt - tax >= 0 ? "+" : ""}{formatAmount(feeAmt - tax)}
        </p>
      )}
      {kind === "withdraw" && (
        <p className="text-sm text-neutral-400">The amount comes off the player&rsquo;s balance. They need at least that much.</p>
      )}

      <button onClick={submit} disabled={busy || !handle.trim() || amt <= 0}>
        {busy ? "Saving…" : kind === "deposit" ? "Record deposit" : "Record withdrawal"}
      </button>
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.text}</p>}
    </div>
  );
}
