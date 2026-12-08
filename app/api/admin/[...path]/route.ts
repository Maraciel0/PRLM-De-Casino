import { db } from "@/lib/db";
import { transfers, users, audit, announcements, siteText, ledger, wallets } from "@/lib/db/schema";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { requireOperator, assertCsrf } from "@/lib/auth";
import { getFeeTotals, getLiability, getPlayMoney, getTreasury } from "@/lib/liability";
import { depositCharges, depositFeeFor, ensureFeeColumns } from "@/lib/fees";
import { refCode } from "@/lib/ref";
import { parseAmount } from "@/lib/money";
import { getSettings, updateSettings } from "@/lib/settings";
import { PAUSE_KEYS, pausedList } from "@/lib/games";
import { getAllAnnouncements } from "@/lib/announcements";
import { getSiteText } from "@/lib/site-text";
import { getGameStats } from "@/lib/game-stats";
import { weekWindow } from "@/lib/week";
import { settingsInput, announcementInput, manualTransferInput } from "@/lib/validation";
import { applyDelta } from "@/lib/wallet";
import { route, json, fail } from "@/lib/http";

type Ctx = { params: Promise<{ path: string[] }> };
export const dynamic = "force-dynamic";

export const GET = route(async (_req: Request, ctx: Ctx) => {
  await requireOperator();
  await ensureFeeColumns();
  const seg = (await ctx.params).path;

  if (seg[0] === "deposits") {
    const rows = await db.select({
      id: transfers.id, amount: transfers.amount, refCode: transfers.refCode,
      gameTxId: transfers.gameTxId, createdAt: transfers.createdAt,
      handle: users.handle, profileCode: users.profileCode, role: users.role,
    }).from(transfers).innerJoin(users, eq(users.id, transfers.userId))
      .where(and(eq(transfers.direction, "deposit"), eq(transfers.status, "awaiting_operator")))
      .orderBy(asc(transfers.createdAt)).limit(100);
    const { depositFeeBps, exportTaxBps } = await getSettings();
    return json({ rows, depositFeeBps, exportTaxBps });
  }

  if (seg[0] === "withdrawals") {
    // A withdrawal is taken off the player's balance as soon as they ask (so it can't be spent twice).
    // The ledger entry written at that moment gives the balance just after; before = after + amount.
    const rows = await db.select({
      id: transfers.id, amount: transfers.amount, refCode: transfers.refCode,
      status: transfers.status, createdAt: transfers.createdAt,
      handle: users.handle, profileCode: users.profileCode,
      balanceAfterRequest: sql<number | null>`(select ${ledger.balanceAfter} from ${ledger}
        where ${ledger.ref} = ${transfers.id}::text and ${ledger.kind} = 'withdraw_hold' limit 1)`,
      balanceNow: sql<number | null>`(select ${wallets.balance} from ${wallets} where ${wallets.userId} = ${transfers.userId})`,
    }).from(transfers).innerJoin(users, eq(users.id, transfers.userId))
      .where(and(eq(transfers.direction, "withdraw"), inArray(transfers.status, ["held", "awaiting_operator"])))
      .orderBy(asc(transfers.createdAt)).limit(100);
    return json({ rows: rows.map((r) => ({
      ...r,
      balanceAfterRequest: r.balanceAfterRequest === null ? null : Number(r.balanceAfterRequest),
      balanceBeforeRequest: r.balanceAfterRequest === null ? null : Number(r.balanceAfterRequest) + r.amount,
      balanceNow: r.balanceNow === null ? null : Number(r.balanceNow),
    })) });
  }

  if (seg[0] === "settings") return json({ settings: await getSettings() });

  if (seg[0] === "announcements") return json({ rows: await getAllAnnouncements() });

  if (seg[0] === "content") return json({ text: await getSiteText() });

  if (seg[0] === "stats") {
    // Balances (gold on hand, owed) are all time. Profit is reported per UTC week, Sunday 00:00 to Sunday 00:00.
    const thisWeek = weekWindow();
    const lastWeek = { start: new Date(thisWeek.start.getTime() - 7 * 86_400_000), end: thisWeek.start };
    const [s, t, l, games, lastGames, playMoney, feesAll, fees, lastFees] = await Promise.all([
      getSettings(), getTreasury(), getLiability(), getGameStats(thisWeek), getGameStats(lastWeek), getPlayMoney(),
      getFeeTotals(), getFeeTotals(thisWeek), getFeeTotals(lastWeek),
    ]);
    const week = (g: typeof games, f: typeof fees) => ({
      games: g, fees: f.fees, tax: f.tax,
      profit: g.reduce((a, x) => a + x.profit, 0) + f.fees - f.tax,
    });
    return json({
      treasury: t,
      owed: l.owed,
      held: l.held,
      allTimeProfit: t - l.total,
      shortfall: Math.max(0, l.total - t),
      stopLoss: s.stopLossLiability,
      bankroll: s.bankroll,
      paused: s.paused,
      playMoney,
      feesCollected: feesAll.fees,
      exportTax: feesAll.tax,
      depositFeeBps: s.depositFeeBps,
      exportTaxBps: s.exportTaxBps,
      weekStart: thisWeek.start.toISOString(),
      weekEnd: thisWeek.end.toISOString(),
      thisWeek: week(games, fees),
      lastWeek: week(lastGames, lastFees),
      // kept for older callers: this week's figures
      profit: week(games, fees).profit,
      games,
    });
  }

  return fail(404, "Not found");
});

export const PATCH = route(async (req: Request, ctx: Ctx) => {
  await assertCsrf(req);
  await requireOperator();
  const seg = (await ctx.params).path;

  if (seg[0] === "settings") {
    await updateSettings(settingsInput.parse(await req.json()));
    return json({ settings: await getSettings() });
  }

  if (seg[0] === "announcements") {
    const { id, active } = await req.json();
    await db.update(announcements).set({ active: Boolean(active) }).where(eq(announcements.id, id));
    return json({ ok: true });
  }

  // Pause or resume a game, or one part of it: { key: "memory" | "memory:easy", paused: boolean }
  if (seg[0] === "pause") {
    const { key, paused } = (await req.json().catch(() => ({}))) as { key?: string; paused?: boolean };
    if (!key || !PAUSE_KEYS.includes(key)) return fail(400, "Unknown game");
    const now = pausedList((await getSettings()).pausedGames);
    const next = paused ? [...new Set([...now, key])] : now.filter((k) => k !== key);
    await updateSettings({ pausedGames: next });
    const op = await requireOperator();
    await db.insert(audit).values({ operatorId: op.id, action: paused ? "game.pause" : "game.resume", target: key });
    return json({ paused: next });
  }

  if (seg[0] === "content") {
    const body = (await req.json()) as Record<string, string>;
    for (const [k, v] of Object.entries(body)) {
      await db.insert(siteText).values({ key: k, value: String(v) })
        .onConflictDoUpdate({ target: siteText.key, set: { value: String(v) } });
    }
    return json({ ok: true });
  }

  return fail(404, "Not found");
});

export const POST = route(async (req: Request, ctx: Ctx) => {
  await assertCsrf(req);
  const op = await requireOperator();
  await ensureFeeColumns();
  const seg = (await ctx.params).path;
  const body = await req.json().catch(() => ({}));

  if (seg[0] === "deposits" && seg[2] === "confirm") {
    const [t] = await db.select().from(transfers).where(eq(transfers.id, seg[1])).limit(1);
    if (!t || t.status !== "awaiting_operator") return fail(409, "Not pending");

    if (body.action === "reject") {
      await db.update(transfers).set({ status: "rejected", handledBy: op.id, updatedAt: new Date() }).where(eq(transfers.id, t.id));
      await db.insert(audit).values({ operatorId: op.id, action: "deposit.reject", target: t.id });
      return json({ ok: true });
    }

    // The player is credited the deposit; the fee (less export tax) is the house's.
    const settings = await getSettings();
    const { fee, tax } = depositCharges(t.amount, depositFeeFor(t.amount, settings.depositFeeBps), settings.exportTaxBps);
    await db.transaction(async (tx) => {
      await applyDelta(tx, t.userId, t.amount, "deposit", t.id);
      await tx.update(transfers).set({ status: "confirmed", fee, tax, handledBy: op.id, updatedAt: new Date() }).where(eq(transfers.id, t.id));
    });
    await db.insert(audit).values({ operatorId: op.id, action: "deposit.confirm", target: t.id, detail: { amount: t.amount, fee, tax } });
    return json({ ok: true });
  }

  if (seg[0] === "withdrawals" && seg[2] === "paid") {
    const [t] = await db.select().from(transfers).where(eq(transfers.id, seg[1])).limit(1);
    if (!t || !["held", "awaiting_operator"].includes(t.status)) return fail(409, "Not pending");

    if (body.action === "reject") {
      await db.transaction(async (tx) => {
        await applyDelta(tx, t.userId, t.amount, "withdraw_refund", t.id);
        await tx.update(transfers).set({ status: "rejected", handledBy: op.id, updatedAt: new Date() }).where(eq(transfers.id, t.id));
      });
      await db.insert(audit).values({ operatorId: op.id, action: "withdraw.reject", target: t.id });
      return json({ ok: true });
    }

    await db.update(transfers).set({
      status: "paid", gameTxId: body.gameTxId ?? null, handledBy: op.id, updatedAt: new Date(),
    }).where(eq(transfers.id, t.id));
    await db.insert(audit).values({ operatorId: op.id, action: "withdraw.paid", target: t.id, detail: { amount: t.amount } });
    return json({ ok: true });
  }

  // Record gold received from, or paid out to, a player outside the request queue.
  if (seg[0] === "manual") {
    const input = manualTransferInput.parse(body);
    const [dup] = await db.select().from(transfers).where(eq(transfers.idempotencyKey, input.idempotencyKey)).limit(1);
    if (dup) return json({ transfer: dup, replay: true });

    const [player] = await db.select({ id: users.id, handle: users.handle }).from(users)
      .where(sql`lower(${users.handle}) = lower(${input.handle})`).limit(1);
    if (!player) return fail(404, `No account called ${input.handle}`);
    const amount = input.amount;

    if (input.kind === "deposit") {
      const settings = await getSettings();
      let feeUnits = depositFeeFor(amount, settings.depositFeeBps); // the operator can type a different fee
      if (input.fee !== undefined && input.fee !== "") {
        try { feeUnits = input.fee === "0" ? 0 : parseAmount(input.fee); } catch { return fail(400, "Bad fee"); }
      }
      const { fee, tax } = depositCharges(amount, feeUnits, settings.exportTaxBps);
      const t = await db.transaction(async (tx) => {
        const [row] = await tx.insert(transfers).values({
          userId: player.id, direction: "deposit", amount, fee, tax, status: "confirmed",
          refCode: refCode("DEP"), gameTxId: input.gameTxId || null, idempotencyKey: input.idempotencyKey,
          operatorNote: input.note || "Recorded by operator", handledBy: op.id,
        }).returning();
        await applyDelta(tx, player.id, amount, "deposit", row.id);
        return row;
      });
      await db.insert(audit).values({ operatorId: op.id, action: "deposit.manual", target: t.id, detail: { handle: player.handle, amount, fee, tax } });
      return json({ transfer: t });
    }

    // A payout already sent in-game: take it off the player's balance and record it as paid.
    const t = await db.transaction(async (tx) => {
      const [row] = await tx.insert(transfers).values({
        userId: player.id, direction: "withdraw", amount, status: "paid",
        refCode: refCode("WDR"), gameTxId: input.gameTxId || null, idempotencyKey: input.idempotencyKey,
        operatorNote: input.note || "Recorded by operator", handledBy: op.id,
      }).returning();
      await applyDelta(tx, player.id, -amount, "withdraw", row.id);
      return row;
    });
    await db.insert(audit).values({ operatorId: op.id, action: "withdraw.manual", target: t.id, detail: { handle: player.handle, amount } });
    return json({ transfer: t });
  }

  if (seg[0] === "announcements") {
    const { body: text } = announcementInput.parse(body);
    const [row] = await db.insert(announcements).values({ body: text }).returning();
    return json({ row });
  }

  return fail(404, "Not found");
});

export const DELETE = route(async (req: Request, ctx: Ctx) => {
  await assertCsrf(req);
  await requireOperator();
  const seg = (await ctx.params).path;

  if (seg[0] !== "announcements") return fail(404, "Not found");

  const { id } = await req.json();
  await db.delete(announcements).where(eq(announcements.id, id));
  return json({ ok: true });
});
