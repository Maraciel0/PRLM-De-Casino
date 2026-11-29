import { getHorseLeaderboards } from "@/lib/horse-store";
import { route, json } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async () => json(await getHorseLeaderboards()));
