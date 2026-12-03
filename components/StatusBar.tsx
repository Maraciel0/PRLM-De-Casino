"use client";
import { useSession } from "./Client";
import { Tag } from "./Tag";
import { useMyStatus } from "@/lib/useMyStatus";

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** Notices that belong to the signed-in player: a ban, the not-found notice, and unread messages. */
export default function StatusBar() {
  const s = useMyStatus();
  const { text } = useSession();
  if (!s?.signedIn) return null;

  const notices: React.ReactNode[] = [];

  if (s.ban) {
    notices.push(
      <div key="ban" className="status status-ban" role="alert">
        <p className="font-medium">You are banned until {when(s.ban.until)}.</p>
        {s.ban.reason && <p className="text-sm opacity-90">Reason: {s.ban.reason}</p>}
        <p className="text-xs opacity-80">
          You can't play, chat or deposit during a ban. You can still withdraw, and you can <a className="underline" href="/messages">message the moderators</a>.
        </p>
      </div>,
    );
  }

  if (s.tag === "notfound") {
    notices.push(
      <div key="nf" className="status status-blue" role="status">
        <p className="flex flex-wrap items-center gap-2">
          <Tag kind="notfound" text={text} />
          <span>{text.notFoundNotice ?? "Your username does not exist on Parlamentum. If you think this is a misunderstanding, please contact Maraciel."}</span>
        </p>
      </div>,
    );
  }

  if ((s.unread ?? 0) > 0) {
    notices.push(
      <div key="dm" className="status status-info" role="status">
        <p>
          You have {s.unread} new private message{s.unread === 1 ? "" : "s"} from the moderators.{" "}
          <a className="underline" href="/messages">Read {s.unread === 1 ? "it" : "them"}</a>
        </p>
      </div>,
    );
  }

  if (s.staff && (s.staffUnread ?? 0) > 0) {
    notices.push(
      <div key="staff" className="status status-info" role="status">
        <p>
          {s.staffUnread} unread player message{s.staffUnread === 1 ? "" : "s"}.{" "}
          <a className="underline" href="/moderation">Open moderation</a>
        </p>
      </div>,
    );
  }

  if (!notices.length) return null;
  return <div className="statusbar">{notices}</div>;
}
