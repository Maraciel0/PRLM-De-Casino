import { sql, type AnyColumn, type SQL } from "drizzle-orm";
import { users } from "./db/schema";

/**
 * Operator gold is play money. Operators can credit themselves without sending real gold, so
 * nothing they hold, stake or win may count as the house's money:
 *   - it is left out of the treasury, the liability and house profit (lib/liability.ts),
 *   - it is left out of per-game profit (lib/game-stats.ts),
 *   - it never enters a shared pool such as the horse race pot (lib/horse-store.ts),
 *   - and withdrawing it just removes it, at once, with nothing sent in-game (app/api/wallet).
 * Whether gold is real is decided by the owner's role. Roles are fixed when an account is created
 * from OPERATOR_HANDLES, so this stays stable; changing a role by hand in the database would move
 * that account's whole history between real and play money.
 */
export function isRealMoney(userId: AnyColumn): SQL {
  return sql`${userId} in (select ${users.id} from ${users} where ${users.role} = 'player')`;
}

export function isPlayMoney(userId: AnyColumn): SQL {
  return sql`${userId} in (select ${users.id} from ${users} where ${users.role} = 'operator')`;
}
