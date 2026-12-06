"use client";
import { useEffect, useState } from "react";
import { api } from "@/components/Client";
import { formatAmount } from "@/lib/money";

type Row = {
  id: string; amount: number; refCode: string; gameTxId: string | null;
  handle: string | null; profileCode: string | null; role?: "player" | "operator";
};

export default function Page() {
  const [rows, setRows] = useState<Row[]>([]);
  const [fee, setFee] = useState(0);
  const load = () => api<{ rows: Row[]; depositFeeBps?: number }>("/api/admin/deposits").then((d) => {
    setRows(d.rows);
    setFee(d.depositFeeBps ?? 0); // fee in basis points
  }).catch(() => {});
  useEffect(() => { load(); const i = setInterval(load, 10_000); return () => clearInterval(i); }, []);

  const act = (id: string, action: string) =>
    api(`/api/admin/deposits/${id}/confirm`, { method: "POST", body: JSON.stringify({ action }) }).then(load);

  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold">Deposit queue</h1>
      <p className="text-sm text-neutral-500">
        Check the code below against the memo on the in-game transfer before confirming.
      </p>
      {!rows.length && <p className="text-sm text-neutral-500">Empty.</p>}
      {rows.map((r) => (
        <div key={r.id} className="card">
          <div className="flex justify-between gap-4">
            <div>
              <p className="font-medium">
                {formatAmount(r.amount)} gold — {r.handle}
                {r.role === "operator" && <span className="pill ml-2">Operator · play gold</span>}
              </p>
              {r.role === "operator" && (
                <p className="mt-1 text-xs text-neutral-500">
                  No in-game transfer needed. Operator gold is play money and never counts toward the treasury or profit.
                </p>
              )}
              {fee > 0 && r.role !== "operator" && (
                <p className="mt-1 text-xs text-neutral-400">
                  Expect {formatAmount(r.amount + Math.floor((r.amount * fee) / 10_000))} in-game ({formatAmount(r.amount)} + {fee / 100}% fee of {formatAmount(Math.floor((r.amount * fee) / 10_000))}), before export tax.
                </p>
              )}
              <p className="mono mt-1 text-amber-400">code: {r.profileCode ?? "—"}</p>
              <p className="mono mt-1 text-neutral-500">tx: {r.gameTxId ?? "—"}</p>
              <p className="mono text-neutral-600">ticket: {r.refCode}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button onClick={() => act(r.id, "confirm")}>Confirm</button>
              <button className="danger" onClick={() => act(r.id, "reject")}>Reject</button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
