import { getSettings } from "@/lib/settings";
import { table } from "@/lib/dice";
import { route, json } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const s = await getSettings();
  return json({ paused: s.paused, minBet: s.minBet, maxWin: s.maxWin, table: await table() });
});
