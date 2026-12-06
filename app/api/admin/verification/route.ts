import { z } from "zod";
import { db } from "@/lib/db";
import { users, audit, siteText } from "@/lib/db/schema";
import { desc, eq, ilike, inArray, ne, and } from "drizzle-orm";
import { requireOperator, assertCsrf } from "@/lib/auth";
import { setModerator, moderatorsAmong } from "@/lib/staff";
import { DEFAULT_TEXT } from "@/lib/site-text";
import {
  listRequests, listTags, tagsFor, setTag, clearTag, dismissRequest, sameName, sameCode,
} from "@/lib/verification";
import { route, json, fail } from "@/lib/http";

export const dynamic = "force-dynamic";
const NOTICE_KEY = "notFoundNotice";

/**
 * Operator tools for the verified / not-found tags and for moderators.
 * GET ?q=<handle>: the waiting requests, the notice text, and the accounts that match (newest 30 if no search).
 */
export const GET = route(async (req: Request) => {
  await requireOperator();
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 40).replace(/[%_\\]/g, "");

  const [requests, allTags, noticeRow] = await Promise.all([
    listRequests(), listTags(),
    db.select().from(siteText).where(eq(siteText.key, NOTICE_KEY)),
  ]);

  const rows = await db.select({ id: users.id, handle: users.handle })
    .from(users)
    .where(q ? and(ne(users.role, "operator"), ilike(users.handle, `%${q}%`)) : ne(users.role, "operator"))
    .orderBy(desc(users.createdAt)).limit(30);

  const ids = [...new Set([...rows.map((r) => r.id), ...requests.map((r) => r.userId)])];
  const [people, mods, tags] = await Promise.all([
    ids.length ? db.select({ id: users.id, handle: users.handle, code: users.profileCode }).from(users).where(inArray(users.id, ids)) : Promise.resolve([]),
    moderatorsAmong(ids),
    tagsFor(ids),
  ]);
  const byId = new Map(people.map((p) => [p.id, p]));
  const waiting = new Set(requests.map((r) => r.userId));

  return json({
    notice: noticeRow[0]?.value ?? DEFAULT_TEXT[NOTICE_KEY],
    defaultNotice: DEFAULT_TEXT[NOTICE_KEY],
    counts: {
      verified: [...allTags.values()].filter((t) => t.kind === "verified").length,
      notfound: [...allTags.values()].filter((t) => t.kind === "notfound").length,
    },
    requests: requests
      .filter((r) => byId.has(r.userId))
      .map((r) => ({ userId: r.userId, handle: byId.get(r.userId)?.handle ?? null, code: byId.get(r.userId)?.code ?? null, at: r.at, tag: tags.get(r.userId) ?? null })),
    users: rows.map((r) => ({ id: r.id, handle: r.handle, tag: tags.get(r.id) ?? null, moderator: mods.has(r.id), waiting: waiting.has(r.id) })),
  });
});

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("tag"), userId: z.string().uuid(), tag: z.enum(["verified", "notfound", "none"]) }),
  z.object({ action: z.literal("verify"), userId: z.string().uuid(), name: z.string().max(80), code: z.string().max(80) }),
  z.object({ action: z.literal("dismiss"), userId: z.string().uuid() }),
  z.object({ action: z.literal("notice"), text: z.string().trim().max(1000) }),
  z.object({ action: z.literal("moderator"), userId: z.string().uuid(), value: z.boolean() }),
]);

export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  const op = await requireOperator();
  const body = input.parse(await req.json().catch(() => ({})));
  const log = (action: string, target: string, detail: Record<string, unknown>) =>
    db.insert(audit).values({ operatorId: op.id, action, target, detail });

  if (body.action === "notice") {
    // Empty text puts the original wording back.
    if (body.text === "") await db.delete(siteText).where(eq(siteText.key, NOTICE_KEY));
    else await db.insert(siteText).values({ key: NOTICE_KEY, value: body.text }).onConflictDoUpdate({ target: siteText.key, set: { value: body.text } });
    await log("notice.edit", NOTICE_KEY, { reset: body.text === "" });
    return json({ notice: body.text === "" ? DEFAULT_TEXT[NOTICE_KEY] : body.text });
  }

  const [target] = await db.select({ id: users.id, handle: users.handle, role: users.role, code: users.profileCode })
    .from(users).where(eq(users.id, body.userId)).limit(1);
  if (!target) return fail(404, "No such user");
  if (target.role === "operator") return fail(400, "Operator accounts don't take these tags");

  if (body.action === "moderator") {
    await setModerator(target.id, body.value);
    await log(body.value ? "moderator.add" : "moderator.remove", target.id, { handle: target.handle });
    return json({ ok: true });
  }

  if (body.action === "dismiss") {
    await dismissRequest(target.id);
    await log("verify.dismiss", target.id, { handle: target.handle });
    return json({ ok: true });
  }

  if (body.action === "verify") {
    if (!target.handle || !sameName(target.handle, body.name)) {
      return fail(400, "The in-game name you entered does not match this account's username.");
    }
    if (!sameCode(target.code, body.code)) {
      return fail(400, "The code you entered does not match this account's verification code.");
    }
    await setTag(target.id, op.id, "verified", body.name.trim());
    await log("verify.user", target.id, { handle: target.handle });
    return json({ ok: true });
  }

  // body.action === "tag": the operator switches an account between Verified, Not found and no tag.
  if (body.tag === "none") await clearTag(target.id);
  else await setTag(target.id, op.id, body.tag, target.handle ?? "");
  await log("verify.tag", target.id, { handle: target.handle, tag: body.tag });
  return json({ ok: true });
});
