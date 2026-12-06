import { z } from "zod";
import { assertCsrf, requireOperator } from "@/lib/auth";
import { handlePasswordRequest, pendingPasswordRequests } from "@/lib/password-requests";
import { route, json, fail } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Operators only: pending password-change requests. */
export const GET = route(async () => {
  await requireOperator();
  return json({ rows: await pendingPasswordRequests() });
});

const input = z.object({ id: z.string().uuid(), action: z.enum(["approve", "reject"]) });

export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  const op = await requireOperator();
  const { id, action } = input.parse(await req.json().catch(() => ({})));
  const done = await handlePasswordRequest(id, action === "approve", op.id);
  if (!done) return fail(409, "That request is no longer pending");
  return json({ ok: true });
});
