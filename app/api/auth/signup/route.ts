import { db } from "@/lib/db";
import { users, wallets } from "@/lib/db/schema";
import { sql } from "drizzle-orm";
import { createSession } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { newSeed, hashSeed } from "@/lib/fair";
import { signupInput } from "@/lib/validation";
import { refCode } from "@/lib/ref";
import { route, json, fail } from "@/lib/http";
import { limit, ip } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Sign-up. This file takes priority over the "signup" branch inside app/api/auth/[...action]/route.ts,
 * which matched usernames case-sensitively: with OPERATOR_HANDLES=Dylan, anyone could register "dylan"
 * (a different string, so not "taken") and be given the operator role.
 *
 * Usernames are now unique regardless of case, and a unique index on lower(handle) backs that up.
 */
const operatorHandles = () =>
  (process.env.OPERATOR_HANDLES ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

let indexReady: Promise<void> | null = null;
function ensureHandleIndex(): Promise<void> {
  if (!indexReady) {
    indexReady = db
      .execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS users_handle_lower_key ON users (lower(handle))`)
      .then(() => undefined)
      .catch((e) => {
        // Existing accounts that differ only by case stop the index being built. The check below still protects
        // every new sign-up; clear the duplicates (see README) and the index will be created on the next start.
        console.error("users_handle_lower_key not created", e);
        indexReady = null;
      });
  }
  return indexReady;
}

export const POST = route(async (req: Request) => {
  if (!limit(`su:${ip(req)}`, 5, 600_000)) return fail(429, "Slow down");
  const { username, password } = signupInput.parse(await req.json());
  await ensureHandleIndex();

  const [taken] = await db.select({ id: users.id }).from(users)
    .where(sql`lower(${users.handle}) = ${username.toLowerCase()}`).limit(1);
  if (taken) return fail(409, "That username is taken");

  const seed = newSeed();
  let userId: string;
  try {
    const [u] = await db.insert(users).values({
      handle: username,
      passwordHash: hashPassword(password),
      profileCode: refCode("USR"),
      linkedAt: new Date(),
      role: operatorHandles().includes(username.toLowerCase()) ? "operator" : "player",
      serverSeed: seed,
      serverSeedHash: hashSeed(seed),
    }).returning({ id: users.id });
    userId = u.id;
  } catch (e) {
    // Two sign-ups racing for the same name: the unique index lets only one through.
    const code = (e as { code?: string; cause?: { code?: string } })?.code ?? (e as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") return fail(409, "That username is taken");
    throw e;
  }

  await db.insert(wallets).values({ userId }).onConflictDoNothing();
  await createSession(userId);
  return json({ ok: true });
});
