import { getSettings } from "@/lib/settings";
import { pausedList } from "@/lib/games";
import { route, json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Which games (or parts of games) are paused, so each game page can say so. Public. */
export const GET = route(async () => {
  const s = await getSettings();
  return json({ paused: pausedList(s.pausedGames), all: s.paused });
});
