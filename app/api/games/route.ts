import { getSettings } from "@/lib/settings";
import { route, json } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const s = await getSettings();
  return json({
    games: [
      { slug: "dice", name: "Dice", live: true },
      { slug: "memory", name: "Memory", live: true },
      { slug: "blackjack", name: "Blackjack", live: true },
      { slug: "roulette", name: "Roulette", live: true },
      { slug: "horses", name: "Horse Racing", live: true },
      { slug: "plinko", name: "Plinko", live: true },
    ],
    paused: s.paused,
  });
});
