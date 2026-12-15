import { getSettings } from "@/lib/settings";
import { DIFFICULTIES, MEMORY_GUESSES, MEMORY_PAIRS, type Difficulty } from "@/lib/memory";
import { route, json } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const s = await getSettings();
  return json({
    paused: s.paused,
    cards: MEMORY_PAIRS * 2,
    guesses: MEMORY_GUESSES,
    difficulties: Object.fromEntries(
      (Object.keys(DIFFICULTIES) as Difficulty[]).map((k) => [
        k,
        { cost: DIFFICULTIES[k].cost, reward: DIFFICULTIES[k].reward },
      ]),
    ),
  });
});
