import { requireUser, assertCsrf } from "@/lib/auth";
import { getVerification, requestVerification } from "@/lib/verification";
import { route, json, fail } from "@/lib/http";
import { limit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

async function view(userId: string, role: string) {
  // Operators run the house, so they never need verifying.
  if (role === "operator") {
    return { status: "verified" as const, pending: false, exempt: true };
  }
  const v = await getVerification(userId);
  return { status: v.status, pending: v.pending, exempt: false };
}

export const GET = route(async () => {
  const u = await requireUser();
  return json(await view(u.id, u.role));
});

/** The player says they've put their code in their Parlamentum profile and asks an operator to check it. */
export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  const u = await requireUser();
  if (!limit(`vfy:${u.id}`, 6, 60_000)) return fail(429, "Slow down");
  if (u.role !== "operator") {
    const current = await getVerification(u.id);
    // Not-found accounts may ask for a re-check; verified ones have nothing to ask for.
    if (current.status !== "verified" && !current.pending) await requestVerification(u.id);
  }
  return json(await view(u.id, u.role));
});
