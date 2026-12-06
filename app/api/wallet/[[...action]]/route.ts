import { db } from "@/lib/db";
import { wallets, ledger, transfers } from "@/lib/db/schema";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import { requireUser, assertCsrf } from "@/lib/auth";
import { depositInput, withdrawInput } from "@/lib/validation";
import { applyDelta } from "@/lib/wallet";
import { getSettings } from "@/lib/settings";
import { refCode } from "@/lib/ref";
import { route, json, fail } from "@/lib/http";
import { limit } from "@/lib/rate-limit";
import { ensureFeeColumns } from "@/lib/fees";

type Ctx = { params: Promise<{ action?: string[] }> };
export const dynamic = "force-dynamic";

export const GET = route(async (_req: Request, ctx: Ctx) => {
  if ((await ctx.params).action?.length) return fail(404, "Not found");
  const u = await requireUser();
  await ensureFeeColumns();
  const { depositFeeBps } = await getSettings();
  const [w] = await db.select({ b: wallets.balance }).from(wallets).where(eq(wallets.userId, u.id)).limit(1);
  const entries = await db.select().from(ledger).where(eq(ledger.userId, u.id)).orderBy(desc(ledger.createdAt)).limit(40);
  const moves = await db.select().from(transfers).where(eq(transfers.userId, u.id)).orderBy(desc(transfers.createdAt)).limit(20);
  return json({ balance: w?.b ?? 0, entries, transfers: moves, depositFeeBps });
});

export const POST = route(async (req: Request, ctx: Ctx) => {
  await assertCsrf(req);
  const [action] = (await ctx.params).action ?? [];
  const u = await requireUser();
  if (!u.linked) return fail(409, "Link your account first");
  await ensureFeeColumns();

  if (action === "deposit") {
    if (!limit(`dep:${u.id}`, 10, 60_000)) return fail(429, "Slow down");
    const { amount, idempotencyKey, gameTxId } = depositInput.parse(await req.json());
    const [dup] = await db.select().from(transfers).where(eq(transfers.idempotencyKey, idempotencyKey)).limit(1);
    if (dup) return json({ transfer: dup, replay: true });
    const [t] = await db.insert(transfers).values({
      userId: u.id, direction: "deposit", amount, status: "awaiting_operator",
      refCode: refCode("DEP"), gameTxId, idempotencyKey,
    }).returning();
    return json({ transfer: t });
  }

  if (action === "withdraw") {
    if (!limit(`wdr:${u.id}`, 10, 60_000)) return fail(429, "Slow down");
    const { amount, idempotencyKey } = withdrawInput.parse(await req.json());
    const s = await getSettings();
    const [dup] = await db.select().from(transfers).where(eq(transfers.idempotencyKey, idempotencyKey)).limit(1);
    if (dup) return json({ transfer: dup, replay: true });

    // Operator gold is play money (see lib/play-money.ts). It was never paid in, so nothing is sent
    // in-game: the withdrawal just removes it, straight away, without going through the queue.
    if (u.role === "operator") {
      const t = await db.transaction(async (tx) => {
        const [row] = await tx.insert(transfers).values({
          userId: u.id, direction: "withdraw", amount, status: "paid",
          refCode: refCode("WDR"), idempotencyKey, operatorNote: "Play gold removed; nothing sent in-game",
        }).returning();
        await applyDelta(tx, u.id, -amount, "withdraw_play", row.id);
        return row;
      });
      return json({ transfer: t, playMoney: true });
    }

    const [open] = await db.select({ c: count() }).from(transfers).where(and(
      eq(transfers.userId, u.id), eq(transfers.direction, "withdraw"),
      inArray(transfers.status, ["held", "awaiting_operator"])));
    if (Number(open.c) >= s.maxPendingWithdrawals) return fail(429, "Too many withdrawals pending");

    const [bal] = await db.select({ b: wallets.balance }).from(wallets).where(eq(wallets.userId, u.id)).limit(1);
    if (!bal || bal.b < amount) return fail(400, "Insufficient balance");

    const t = await db.transaction(async (tx) => {
      const [row] = await tx.insert(transfers).values({
        userId: u.id, direction: "withdraw", amount, status: "held",
        refCode: refCode("WDR"), idempotencyKey,
      }).returning();
      await applyDelta(tx, u.id, -amount, "withdraw_hold", row.id);
      return row;
    });
    return json({ transfer: t });
  }

  return fail(404, "Not found");
});
