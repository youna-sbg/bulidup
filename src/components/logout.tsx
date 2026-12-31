"use client";
import { useText } from "@/i18n/provider";

import { useState } from "react";

export function Logout() {
  const tr = useText();
  const [failed, setFailed] = useState(false);
  return <button className="back" onClick={async () => {
    const response = await fetch("/api/auth/sign-out", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
    }).catch(() => null);
    if (response?.ok) window.location.replace("/login");
    else setFailed(true);
  }}>{failed ? tr.t("Retry sign out") : tr.t("Sign out")}</button>;
}
