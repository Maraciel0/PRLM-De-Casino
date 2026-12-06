import { z } from "zod";
import { requestPasswordChange } from "@/lib/password-requests";
import { handle } from "@/lib/validation";
import { route, json, fail } from "@/lib/http";
import { limit, ip } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const input = z.object({ username: handle, password: z.string().min(10).max(200) });

/**
 * A signed-out player asks to change their password. Always answers with a code, whether or not the
 * account exists, so this can't be used to find out which names are registered.
 */
export const POST = route(async (req: Request) => {
  if (!limit(`pwreq:${ip(req)}`, 5, 3_600_000)) return fail(429, "Too many requests. Try again later.");
  const { username, password } = input.parse(await req.json().catch(() => ({})));
  if (!limit(`pwreq-user:${username.toLowerCase()}`, 3, 3_600_000)) return fail(429, "Too many requests for this name. Try again later.");
  return json({ code: await requestPasswordChange(username, password) });
});
