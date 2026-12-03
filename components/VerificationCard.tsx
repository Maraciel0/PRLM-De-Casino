"use client";
import { useCallback, useEffect, useState } from "react";
import { api, useSession } from "./Client";
import { Tag } from "./Tag";

type State = { status: "verified" | "notfound" | "pending" | "unverified"; pending: boolean; exempt: boolean };

/** Lets a player prove they own the Parlamentum name they signed up with, and shows the result. */
export default function VerificationCard({ handle, code }: { handle: string | null; code: string | null }) {
  const { text } = useSession();
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    api<State>("/api/profile/verification").then(setState).catch((e) => setErr((e as Error).message));
  }, []);

  useEffect(() => {
    load();
    // While waiting for an operator, keep checking so the card updates by itself.
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, 20_000);
    return () => clearInterval(t);
  }, [load]);

  async function ask() {
    setBusy(true);
    setErr(null);
    try {
      setState(await api<State>("/api/profile/verification", { method: "POST", body: "{}" }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!state) return err ? <p className="text-sm text-red-400">{err}</p> : null;

  if (state.status === "verified") {
    return (
      <div className="card space-y-1">
        <div className="flex items-center gap-2">
          <h2 className="font-medium">In-game name</h2>
          <Tag kind={state.exempt ? "house" : "verified"} text={text} />
        </div>
        <p className="text-sm text-neutral-400">
          {state.exempt
            ? "Operator accounts don't need verifying."
            : <>An operator has confirmed that <span className="text-gold-bright">{handle}</span> is your Parlamentum name.</>}
        </p>
      </div>
    );
  }

  if (state.status === "notfound") {
    return (
      <div className="card status-blue space-y-2">
        <div className="flex items-center gap-2">
          <h2 className="font-medium">In-game name</h2>
          <Tag kind="notfound" text={text} />
        </div>
        <p className="text-sm">
          {text.notFoundNotice ?? "Your username does not exist on Parlamentum. If you think this is a misunderstanding, please contact Maraciel."}
        </p>
        <p className="text-sm text-neutral-400">
          You can <a className="underline" href="/messages">message the moderators</a>
          {state.pending ? ". Your request for a re-check is waiting for an operator." : ", or put your verification code in the right Parlamentum profile and ask for another check."}
        </p>
        {!state.pending && <button onClick={ask} disabled={busy || !code}>{busy ? "…" : "Ask for another check"}</button>}
        {err && <p className="text-sm text-red-400">{err}</p>}
      </div>
    );
  }

  return (
    <div className="card space-y-3">
      <div className="flex items-center gap-2">
        <h2 className="font-medium">Verify your in-game name</h2>
        <span className="pill">{state.status === "pending" ? "Waiting for an operator" : "Not verified"}</span>
      </div>
      <p className="text-sm text-neutral-400">
        This proves the Parlamentum name you signed up with is really yours. It doesn't change what you can play or deposit.
      </p>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-neutral-300">
        <li>
          Add your verification code <span className="mono text-gold-bright">{code ?? "…"}</span> to your Parlamentum profile.
          Make sure it is the profile called <span className="text-gold-bright">{handle}</span>.
        </li>
        <li>Come back here and press the button below.</li>
        <li>An operator opens your profile in the game, sees the code, and verifies you. You can remove the code afterwards.</li>
      </ol>
      {state.status === "unverified" ? (
        <button onClick={ask} disabled={busy || !code}>{busy ? "…" : "I've added it"}</button>
      ) : (
        <p className="text-sm text-neutral-400">Request sent. This card updates by itself once an operator has checked your profile.</p>
      )}
      {err && <p className="text-sm text-red-400">{err}</p>}
    </div>
  );
}
