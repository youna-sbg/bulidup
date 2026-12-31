"use client";
import { useText } from "@/i18n/provider";

import { useState, type FormEvent } from "react";

export default function Login() {
  const tr = useText();
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const result = await fetch("/api/auth/" + (signup ? "sign-up" : "sign-in") + "/email", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      });
      if (result.ok) {
        // Discard any previously cached workspace tree when the account changes.
        window.location.replace("/organizations");
        return;
      }
      setMessage(result.status === 429 ? "Too many attempts. Try again later." :
        result.status >= 500 ? "Authentication is unavailable." :
        signup ? "Unable to register. Check your details or sign in." : "Check your email and password.");
    } catch { setMessage("Unable to reach the server."); }
    setBusy(false);
  }
  return <main className="account">
    <div className="eyebrow">{tr.t("Last Piece")}</div>
    <h1>{signup ? tr.t("Create account") : tr.t("Sign in")}</h1>
    <p>{signup ? tr.t("Start with a personal organization.") : tr.t("Access your business workspace.")}</p>
    <form onSubmit={submit}>
      {signup && <label>{tr.t("Name")}<input dir="auto" name="name" autoComplete="name" required maxLength={100}/></label>}
      <label>{tr.t("Email")}<input dir="ltr" name="email" type="email" autoComplete="email" required/></label>
      <label>{tr.t("Password")}<input name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={12} maxLength={128}/></label>
      {signup && <p>{tr.t("Use at least 12 characters.")}</p>}
      {message && <p role="alert">{tr.error(message)}</p>}
      <button className="primary" aria-busy={busy} disabled={busy || tr.saving}>{signup ? tr.t("Register") : tr.t("Sign in")}</button>
    </form>
    <button className="back" disabled={busy} onClick={() => {setSignup(!signup); setMessage("");}}>
      {signup ? tr.t("Sign in instead") : tr.t("Create account")}
    </button>
  </main>;
}
