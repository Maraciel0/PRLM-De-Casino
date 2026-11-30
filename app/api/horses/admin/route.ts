import { assertCsrf, requireOperator } from "@/lib/auth";
import { clearTestRaces, getAdminConfig, runTestRace, saveHorseConfig } from "@/lib/horse-store";
import { horseConfigInput } from "@/lib/validation";
import { route, json, fail } from "@/lib/http";
import { limit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  await requireOperator();
  return json(await getAdminConfig());
});

export const PUT = route(async (req: Request) => {
  await assertCsrf(req);
  const op = await requireOperator();
  const config = horseConfigInput.parse(await req.json());
  return json(await saveHorseConfig(config, op.id));
});

export const POST = route(async (req: Request) => {
  await assertCsrf(req);
  const op = await requireOperator();
  const body = await req.json().catch(() => ({}));
  if (body.action !== "test") return fail(400, "Unknown action");
  if (!limit(`horse-test:${op.id}`, 5, 60_000)) return fail(429, "Slow down");
  return json(await runTestRace(), 201);
});

export const DELETE = route(async (req: Request) => {
  await assertCsrf(req);
  const op = await requireOperator();
  if (!limit(`horse-test:${op.id}`, 5, 60_000)) return fail(429, "Slow down");
  return json(await clearTestRaces(op.id));
});
