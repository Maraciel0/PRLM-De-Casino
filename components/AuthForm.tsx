"use client";
import { useState } from "react";
import { api, useSession } from "./Client";

export default function AuthForm() {
  const { text } = useSession();
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [confirmPw, setConfirmPw] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    setErr(null);
    if (mode === "forgot") {
      if (password !== confirmPw) { setErr("The two passwords don't match"); return; }
      try {
        const r = await api<{ code: string }>("/api/auth/password-request", { method: "POST", body: JSON.stringify({ username, password }) });
        setCode(r.code);
      } catch (e) { setErr((e as Error).message); }
      return;
    }
    try {
      await api(`/api/auth/${mode}`, { method: "POST", body: JSON.stringify({ username, password }) });
      location.href = "/";
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <div className="card space-y-3">
      <div className="flex gap-3 text-sm">
        <button className={mode === "login" ? "" : "ghost"} onClick={() => { setMode("login"); setCode(null); }}>
          {text.loginSignIn ?? "Sign in"}
        </button>
        <button className={mode === "signup" ? "" : "ghost"} onClick={() => setMode("signup")}>
          {text.loginCreate ?? "Create account"}
        </button>
      </div>

      {mode === "forgot" ? (
        <p className="text-sm text-neutral-400">{text.passwordRequestIntro ?? "Choose a new password. An operator has to approve it before you can use it."}</p>
      ) : (
        <p className="text-sm text-neutral-400">{text.loginIntro ?? ""}</p>
      )}

      {mode === "forgot" && code ? (
        <div className="pw-done space-y-2" role="status">
          <p className="text-sm">{text.passwordRequestDone ?? "Save your new password somewhere safe. Then message an operator on Parlamentum (see the Info page for who to contact) and give them your request code below. Once they approve it, sign in with your new password."}</p>
          <p className="mono text-base text-gold-bright">Request code: {code}</p>
          <p className="text-sm"><a href="/about" className="text-gold-bright underline">Open the Info page</a> · <button className="ghost px-2.5 py-1" onClick={() => { setMode("login"); setCode(null); setPassword(""); setConfirmPw(""); }}>Back to sign in</button></p>
        </div>
      ) : (<>

      <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="In-game name" />
      <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === "forgot" ? "New password" : "Password"} />
      {mode === "forgot" && (
        <input type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} placeholder="New password again" />
      )}
      {mode !== "login" && <p className="text-xs text-neutral-500">At least 10 characters.</p>}

      <button disabled={!username || (mode !== "login" && password.length < 10) || (mode === "forgot" && !confirmPw)} onClick={submit}>
        {mode === "login" ? text.loginSignIn ?? "Sign in" : mode === "signup" ? text.loginCreate ?? "Create account" : "Request password change"}
      </button>
      {mode === "login" && (
        <button className="ghost w-fit px-2.5 py-1 text-xs" onClick={() => { setMode("forgot"); setErr(null); setPassword(""); }}>
          {text.loginForgot ?? "Forgot your password?"}
        </button>
      )}
      {mode === "forgot" && (
        <button className="ghost w-fit px-2.5 py-1 text-xs" onClick={() => { setMode("login"); setErr(null); }}>Back to sign in</button>
      )}
      </>)}

      {err && <p className="text-sm text-red-400">{err}</p>}
    </div>
  );
}
