"use client";

import { useState } from "react";

export function Logout() {
  const [failed, setFailed] = useState(false);
  return <button className="back" onClick={async () => {
    const response = await fetch("/api/auth/sign-out", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
    }).catch(() => null);
    if (response?.ok) window.location.replace("/login");
    else setFailed(true);
  }}>{failed ? "Retry sign out" : "Sign out"}</button>;
}
