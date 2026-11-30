import { db } from "./db";
import { siteText } from "./db/schema";
import { eq } from "drizzle-orm";

/**
 * Small on/off switches the operators control from the site itself.
 *
 * They live in the existing site_text table under a "flag:" prefix, so they need no new table or
 * migration. getSiteText() only returns keys it knows about, so these never reach the public page
 * text or the Site text editor.
 */
const PREFIX = "flag:";

export async function getFlag(name: string, fallback = false): Promise<boolean> {
  try {
    const [row] = await db.select().from(siteText).where(eq(siteText.key, PREFIX + name)).limit(1);
    return row ? row.value === "1" : fallback;
  } catch (e) {
    // A switch that can't be read must never break the page that asks for it.
    console.error(`flag ${name} unavailable`, e);
    return fallback;
  }
}

export async function setFlag(name: string, value: boolean): Promise<void> {
  await db.insert(siteText).values({ key: PREFIX + name, value: value ? "1" : "0" })
    .onConflictDoUpdate({ target: siteText.key, set: { value: value ? "1" : "0" } });
}

export const LEADERBOARD_SHOW_OPERATORS = "leaderboardShowOperators";
