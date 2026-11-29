import { getLeaderboards } from "@/lib/leaderboard";
import { route, json } from "@/lib/http";

export const dynamic = "force-dynamic";

// The leaderboard page is expected to be live. Allow at most a few seconds of cache,
// rather than the longer cache used by the session/VIP check.
export const GET = route(async () => json(await getLeaderboards(5_000)));
