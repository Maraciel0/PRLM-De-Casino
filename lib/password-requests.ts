import { sql } from "drizzle-orm";
import { db } from "./db";
import { hashPassword } from "./password";
import { refCode } from "./ref";

/**
 * Password-change requests from signed-out players.
 *
 * A player who can't sign in picks a new password and submits it with their username. It is stored
 * (hashed) as a pending request with a short code. They then message an operator on Parlamentum with
 * that code; the operator checks the message really comes from that player and approves it in
 * Admin → Passwords, which swaps the password in and signs out every existing session on the account.
 */
export const REQUEST_DAYS = 7;

let ready: Promise<void> | null = null;
export function ensurePasswordRequests(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await db.execute(sql`CREATE TABLE IF NOT EXISTS password_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        code text NOT NULL UNIQUE,
        password_hash text NOT NULL,
        status text NOT NULL DEFAULT 'pending',
        created_at timestamptz NOT NULL DEFAULT now(),
        handled_by uuid REFERENCES users(id),
        handled_at timestamptz)`);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS password_requests_status_idx ON password_requests (status, created_at)`);
      // Sessions issued before this time are no longer accepted (see getUser in lib/auth.ts).
      await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at timestamptz`);
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

/**
 * Files a request and returns its code. For a username that doesn't exist it returns a code too and
 * stores nothing, so the form never reveals which names are registered.
 */
export async function requestPasswordChange(username: string, password: string): Promise<string> {
  await ensurePasswordRequests();
  const code = refCode("PW");
  const found = await db.execute(sql`SELECT id FROM users WHERE lower(handle) = lower(${username}) LIMIT 1`);
  const user = (found as unknown as { id: string }[])[0];
  if (!user) return code;
  await db.transaction(async (tx) => {
    // only the newest request counts
    await tx.execute(sql`UPDATE password_requests SET status = 'replaced' WHERE user_id = ${user.id} AND status = 'pending'`);
    await tx.execute(sql`INSERT INTO password_requests (user_id, code, password_hash) VALUES (${user.id}, ${code}, ${hashPassword(password)})`);
  });
  return code;
}

export type PasswordRequest = { id: string; code: string; handle: string | null; role: string; createdAt: string };

export async function pendingPasswordRequests(): Promise<PasswordRequest[]> {
  await ensurePasswordRequests();
  await db.execute(sql`UPDATE password_requests SET status = 'expired'
    WHERE status = 'pending' AND created_at < now() - make_interval(days => ${REQUEST_DAYS})`);
  const rows = await db.execute(sql`SELECT r.id, r.code, u.handle, u.role, r.created_at AS "createdAt"
    FROM password_requests r JOIN users u ON u.id = r.user_id
    WHERE r.status = 'pending' ORDER BY r.created_at`);
  return rows as unknown as PasswordRequest[];
}

/** Approve (sets the new password and signs out old sessions) or reject a pending request. */
export async function handlePasswordRequest(id: string, approve: boolean, operatorId: string) {
  await ensurePasswordRequests();
  return db.transaction(async (tx) => {
    const rows = await tx.execute(sql`SELECT id, user_id AS "userId", password_hash AS "hash", code FROM password_requests
      WHERE id = ${id} AND status = 'pending' FOR UPDATE`);
    const r = (rows as unknown as { id: string; userId: string; hash: string; code: string }[])[0];
    if (!r) return null;
    if (approve) {
      await tx.execute(sql`UPDATE users SET password_hash = ${r.hash}, password_changed_at = now() WHERE id = ${r.userId}`);
    }
    await tx.execute(sql`UPDATE password_requests SET status = ${approve ? "approved" : "rejected"},
      handled_by = ${operatorId}, handled_at = now() WHERE id = ${r.id}`);
    await tx.execute(sql`INSERT INTO audit (operator_id, action, target, detail)
      VALUES (${operatorId}, ${approve ? "password.approve" : "password.reject"}, ${r.userId}, ${JSON.stringify({ code: r.code })}::jsonb)`);
    return { userId: r.userId, code: r.code };
  });
}
