import { getUser } from "@/lib/auth";
import { getBan } from "@/lib/bans";
import { isModerator } from "@/lib/staff";
import { getVerification } from "@/lib/verification";
import { unreadForPlayer, unreadForStaff } from "@/lib/dm";
import { route, json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Everything the top-of-page notices and the nav badges need, in one cheap call. */
export const GET = route(async () => {
  const u = await getUser();
  if (!u) return json({ signedIn: false });

  const operator = u.role === "operator";
  const [ver, moderator, ban, unread] = await Promise.all([
    operator ? Promise.resolve(null) : getVerification(u.id),
    operator ? Promise.resolve(false) : isModerator(u.id),
    operator ? Promise.resolve(null) : getBan(u.id),
    unreadForPlayer(u.id).catch(() => 0),
  ]);
  const staff = operator || moderator;
  const staffUnread = staff ? await unreadForStaff().catch(() => 0) : 0;

  return json({
    signedIn: true,
    role: u.role,
    moderator,
    staff,
    tag: ver && (ver.status === "verified" || ver.status === "notfound") ? ver.status : null,
    pending: ver?.pending ?? false,
    ban: ban ? { until: ban.until, reason: ban.reason } : null,
    unread,
    staffUnread,
  });
});
