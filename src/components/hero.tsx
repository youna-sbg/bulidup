"use client";
import { useText } from "@/i18n/provider";
export function Hero({ title, description, label }: { title: string; description: string; label: string }) {
  const tr = useText();
  return (
    <section className="hero">
      <div className="intro">
        <div className="eyebrow">{tr.ui(label)}</div>
        <h1>{tr.ui(title)}</h1>
        <p>{tr.ui(description)}</p>
      </div>
      <svg className="drawing" viewBox="0 0 420 270" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="top" x1="0" x2="1" y1="0" y2="1">
            <stop stopColor="#edf8ff"/><stop offset="1" stopColor="#81b1ff"/>
          </linearGradient>
          <pattern id="grid" width="72" height="36" patternUnits="userSpaceOnUse">
            <path d="M0 0L72 36M0 36L72 0" stroke="#a9caff" strokeOpacity=".22"/>
          </pattern>
          <g id="tile" stroke="#b3d5ff" strokeLinejoin="round">
            <path d="M0 0L60 30V47L0 17Z" fill="#5286ff"/>
            <path d="M60 30L120 0V17L60 47Z" fill="#2044bd"/>
            <path d="M0 0L60 -30L120 0L60 30Z" fill="url(#top)"/>
          </g>
        </defs>
        <path fill="url(#grid)" d="M0 0H420V270H0Z"/>
        <g stroke="#c1deff" strokeDasharray="4 5" opacity=".8">
          <path d="M78 158L210 92L342 158L210 224Z M210 92V18 M342 158V83 M210 224V148 M78 158V83"/>
          <path d="M12 200L396 8M46 10L418 196M18 94L348 259"/>
        </g>
        <use href="#tile" x="150" y="92"/>
        <use href="#tile" x="84" y="125"/>
        <use href="#tile" x="150" y="158"/>
        <path d="M216 125L276 95L336 125L276 155Z" fill="#123bad" stroke="#fff" strokeDasharray="4 4"/>
        <path d="M216 125V65M336 125V65M276 155V95" stroke="#fff" strokeDasharray="3 4"/>
        <use href="#tile" x="216" y="48"/>
        <g fill="#e1edff"><circle cx="78" cy="158" r="3"/><circle cx="210" cy="224" r="3"/><circle cx="342" cy="158" r="3"/></g>
      </svg>
    </section>
  );
}
