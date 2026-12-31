"use client";
import { useText } from "@/i18n/provider";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const tr = useText();
  return <section><h1>{tr.t("Unable to load this page")}</h1><button className="back" onClick={reset}>{tr.t("Try again")}</button></section>;
}
