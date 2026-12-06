import { requireStaff } from "@/lib/staff";
import { listThreads, unreadForStaff } from "@/lib/dm";
import { route, json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Every private conversation, those waiting for a reply first. */
export const GET = route(async () => {
  await requireStaff();
  const [threads, unread] = await Promise.all([listThreads(), unreadForStaff()]);
  return json({ threads, unread });
});
