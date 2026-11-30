import { NextResponse } from "next/server";
import { getLeaderboards } from "@/lib/leaderboard";
import { route } from "@/lib/http";

export const dynamic = "force-dynamic";

// The leaderboard page is expected to be live. Allow at most a few seconds of server cache,
// rather than the longer cache used by the session/VIP check, and tell browsers and CDNs not to keep it at all.
export const GET = route(async () => {
  const { vipWinnerIds: _internal, ...data } = await getLeaderboards(5_000);
  void _internal;
  return NextResponse.json(data, { headers: { "cache-control": "no-store, max-age=0" } });
});
