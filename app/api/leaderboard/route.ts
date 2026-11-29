import { getLeaderboards } from "@/lib/leaderboard";
import { route, json } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async () => json(await getLeaderboards()));
