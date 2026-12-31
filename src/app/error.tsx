"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <section><h1>Unable to load this page</h1><button className="back" onClick={reset}>Try again</button></section>;
}
