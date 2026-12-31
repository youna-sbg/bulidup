"use client";
import { useText } from "@/i18n/provider";

import Link from "next/link";
import dynamic from "next/dynamic";
import { isMetric } from "@/modules/bi/domain/report";
import { useRef, useState, type ReactNode } from "react";
import styles from "./workspace.module.css";

type Next = "confirm" | "continue";
type Thread = { id: string; title: string };
type Event = {
  id: string; kind: "user" | "evidence" | "clarification" | "preview" | "error" | "audit";
  title: string; data: unknown; created: string; next: Next | null;
};
type Props = { org: string; threads: Thread[]; provider: { configured: boolean; model: string } };
const labels = { user: "Question", evidence: "Evidence", clarification: "Clarification", preview: "Action preview", error: "Error", audit: "Audit" };
const fieldLabels: Record<string, string> = { refs: "References", source: "Source reference", sources: "Source references" };
const EconomicsEditor = dynamic(() => import("@/components/decision/economics").then(m => m.EconomicsEditor));
const routes = { report: "/bi", simulation: "/simulation", model: "/modeling", decision: "/decisions" } as const;
const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const uuid = (v: unknown): v is string => typeof v === "string" && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(v);

function sourceLinks(data: unknown) {
  const links = new Map<string, string>();
  if (!object(data)) return links;
  for (const ref of [data.source, ...(Array.isArray(data.sources) ? data.sources : [])]) {
    if (!object(ref)) continue;
    if (uuid(ref.run)) {
      links.set(`${routes.report}?run=${ref.run}#forecast`, `View forecast for run ${ref.run}`);
    }
    if (uuid(ref.revision)) links.set(routes.simulation, "Open Simulation Engine");
    if (uuid(ref.id) && Number.isInteger(ref.version) && typeof ref.review === "string") links.set(routes.decision, "Open saved decisions");
    if (typeof ref.kind === "string" && typeof ref.code === "string" && Number.isInteger(ref.version)) links.set(routes.model, "Open Business Modeling");
    if (typeof ref.metric === "string" && isMetric(ref.metric) && typeof ref.from === "string" && /^\d{4}-\d\d-\d\d$/.test(ref.from)
      && typeof ref.to === "string" && /^\d{4}-\d\d-\d\d$/.test(ref.to) && typeof ref.currency === "string" && /^[A-Z]{3}$/.test(ref.currency)) {
      const query = new URLSearchParams({ metric: ref.metric, from: ref.from, to: ref.to, currency: ref.currency, grain: "year", bucket: "0" });
      if (typeof ref.unit === "string" && ref.unit.length <= 320) query.set("unit", ref.unit);
      if (typeof ref.cash === "string" && /^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(ref.cash)) query.set("cash", ref.cash);
      links.set(`${routes.report}?${query}#evidence`, "Inspect metric source evidence");
    }
  }
  return links;
}

function Sources({ data }: { data: unknown }) {
  const tr = useText();
  const links = sourceLinks(data);
  return links.size ? <div className={styles.links} aria-label={tr.t("Evidence links")}>{Array.from(links, ([href, label]) => <Link key={href} prefetch={false} href={href}>{tr.ui(label)}</Link>)}</div> : null;
}

function followups(event: Event | undefined) {
  if (!event || !object(event.data)) return [];
  const { source, choices, revisions } = event.data;
  const operation=event.data.operation??event.title;
  if(event.kind === "evidence" && operation === "Scenario minus baseline") return ["Give me a recommendation for those alternatives to maximize closing cash", "Give me a recommendation for those alternatives to maximize operating profit"];
  if(event.kind === "evidence" && operation === "Decision evaluation") return ["Save that recommendation"];
  if (object(source) && uuid(source.run)) return [`Show risk for run ${source.run}`, `Show calendar for run ${source.run}`];
  if (object(revisions) && Array.isArray(revisions.rows)) return revisions.rows.slice(0, 4).flatMap(row =>
    object(row) && uuid(row.id) && Number.isInteger(row.version) ? [`Show history for decision ${row.id} version ${row.version}`] : []);
  if (operation === "Choose a saved simulation run." && Array.isArray(choices)) return choices.slice(0, 4).flatMap(row =>
    object(row) && uuid(row.run) ? [`Use run ${row.run}`] : []);
  return [];
}

function Finding({event}:{event:Event}) {
  const tr = useText();
  const d=event.data;
  if(event.kind!=="evidence" || !object(d)||d.language==="fa")return null;
  if(object(d.source) && typeof d.value==="string" && typeof d.unit==="string" && typeof d.definition==="string")return <p><strong><bdi>{tr.ui(d.value)} {tr.ui(d.unit)}</bdi></strong> {tr.t("· Calculated from historical records,")} {tr.format(String(d.source.from))} {tr.t("through")} {tr.format(String(d.source.to))}. {tr.ui(d.definition)}</p>;
  if(Array.isArray(d.recommended) && d.recommended.every(v=>typeof v==="string") && typeof d.criterion==="string" && typeof d.objective==="string")return <p><strong>{d.recommended.length?tr.ui(`Recommended: ${d.recommended.join(", ")}`):tr.t("No feasible recommendation")}</strong> {tr.t("· Decision calculation for")} {tr.ui(d.objective)} {tr.t("under")} {tr.ui(d.criterion)}{tr.t(". Inspect the alternatives, constraints and source runs below. This is not an observed outcome.")}</p>;
  if(object(d.summary) && typeof d.currency==="string" && typeof d.from==="string" && typeof d.to==="string")return <p><strong>{tr.t("Saved forecast")}</strong> · {tr.format(d.from)} {tr.t("through")} {tr.format(d.to)}{tr.t(". Projected closing cash:")} <bdi>{typeof d.summary.cash==="string"?tr.ui(`${d.summary.cash} ${d.currency}`):tr.t("Unavailable")}</bdi>{tr.t(". Not historical cash.")}</p>;
  return null;
}

function Worksheet({ disabled, submit }: { disabled: boolean; submit: (text: string) => void }) {
  const tr = useText();
  const [inputs, setInputs] = useState("");
  const [editing, setEditing] = useState(true);
  const payload = inputs && `{"tool":"economics","inputs":${inputs}}`;
  return <fieldset className={styles.sheet} disabled={disabled}><legend>{tr.t("Economics worksheet")}</legend>
    <p>{tr.t("These are your explicit assumptions, not observed records. Choose financing, expedite or counteroffer terms, then calculate and review before sending.")}</p>
    {editing ? <><EconomicsEditor value={inputs} onChange={v => { setInputs(v); setEditing(!v); }} />
      {inputs && <button type="button" onClick={() => setEditing(false)}>{tr.t("Keep previously validated assumptions")}</button>}</> : <>
      <Disclosure label={tr.t("Review validated worksheet inputs")}><Fields value={JSON.parse(inputs)} /></Disclosure>
      {payload.length > 4000 && <p role="alert">{tr.t("This worksheet exceeds the 4,000-character message limit. Shorten it or submit one calculator at a time.")}</p>}
      <button type="button" onClick={() => setEditing(true)}>{tr.t("Edit assumptions")}</button>{" "}
      <button type="button" disabled={payload.length > 4000} className={styles.action} onClick={() => submit(payload)}>{tr.t("Send validated worksheet")}</button>
    </>}
  </fieldset>;
}

function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  const tr = useText();
  const [expanded, setExpanded] = useState(false);
  return <details className={styles.details} onToggle={e => setExpanded(e.currentTarget.open)}><summary>{tr.ui(label)}</summary>
    {expanded && children}</details>;
}

function Fields({ value, field }: { value: unknown; field?:string }) {
  const tr = useText();
  if (value === null || value === undefined) return <span>—</span>;
  if (Array.isArray(value)) return value.length ? <ul>{value.map((item, i) => <li key={i}><Fields value={item} field={field} /></li>)}</ul> : <span>{tr.t("None")}</span>;
  if (typeof value === "object") return <dl>{Object.entries(value).map(([key, item]) => <div key={key}>
    <dt dir="auto">{Object.hasOwn(fieldLabels, key) ? tr.ui(fieldLabels[key]) : tr.ui(key.replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " "))}</dt>
    <dd>{item && typeof item === "object" ? <Disclosure label={Array.isArray(item) ? tr.ui(`Show items (${item.length})`) : tr.ui(`Inspect ${key}`)}><Fields value={item} field={key} /></Disclosure> : <Fields value={item} field={key} />}</dd>
  </div>)}</dl>;
  return <span dir="auto" className={styles.value}>{field && /^(code|name|title|question|description|label|rationale|selected|recommended|currency|unit|id|item|variant|customer|supplier|location|email|file|actor|digest)$/.test(field)?String(value):tr.ui(String(value))}</span>;
}

function Evidence({ value }: { value: unknown }) {
  const tr = useText();
  if (!object(value)) return <Fields value={value} />;
  const entries = Object.entries(value);
  const headline = entries.filter(([, v]) => v === null || typeof v !== "object");
  const details = entries.filter(([, v]) => v !== null && typeof v === "object");
  return <>{headline.length > 0 && <Fields value={Object.fromEntries(headline)} />}
    {details.length > 0 && <Disclosure label={tr.t("Evidence details")}><Fields value={Object.fromEntries(details)} /></Disclosure>}</>;
}

async function request(org: string, url: string, body?: object) {
  const response = await fetch(url, {
    method: body ? "POST" : "GET", cache: "no-store",
    headers: { "x-workspace": org, ...(body && { "Content-Type": "application/json" }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof result?.error === "string" ? result.error : `Assistant request failed (${response.status}).`);
  if (!Array.isArray(result?.events) || (body && typeof result.thread !== "string")) throw new Error("The assistant returned an unreadable response.");
  return result as { thread: string; events: Event[] };
}

export function AssistantWorkspace({ org, provider, threads: initial }: Props) {
  const tr = useText();
  const [threads, setThreads] = useState(initial);
  const [thread, setThread] = useState<string | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [rtl, setRtl] = useState(false);
  const [worksheet, setWorksheet] = useState(false);
  const lock = useRef(false);
  const composer = useRef<HTMLTextAreaElement>(null);

  async function run(status: string, work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(status); setError("");
    try { await work(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to reach the assistant."); }
    finally { lock.current = false; setBusy(""); }
  }

  function open(id: string | null) {
    return run("Loading conversation…", async () => {
      const history = id ? (await request(org, `/api/assistant?thread=${encodeURIComponent(id)}`)).events : [];
      setThread(id); setEvents(history); setMessage(""); setWorksheet(false);
    });
  }

  function send(action: "ask" | Next, event?: string, worksheetMessage?: string) {
    const text = worksheetMessage ?? message.trim();
    if (!provider.configured || (action === "ask" ? !text : !thread || !event)) return;
    return run(action === "ask" ? "Processing question…" : "Updating action…", async () => {
      const result = await request(org, "/api/assistant", action === "ask"
        ? { action, thread: thread ?? undefined, message: text } : { action, thread, event });
      setThread(result.thread);
      setEvents(result.events);
      setThreads(previous => [previous.find(t => t.id === result.thread) ?? { id: result.thread, title: text.slice(0, 100) }, ...previous.filter(t => t.id !== result.thread)].slice(0, 100));
      if (worksheetMessage) setWorksheet(false);
      else {const last=result.events.at(-1);if(last?.kind==="clarification" && (last.title.startsWith("Provide an explicit expedite, negotiation or financing worksheet")||(object(last.data)&&String(last.data.operation).startsWith("Provide an explicit expedite, negotiation or financing worksheet"))))setWorksheet(true);}
      if (!worksheetMessage && action === "ask") setMessage("");
    });
  }

  const current = threads.find(t => t.id === thread);
  const disabled = !!busy || !provider.configured;
  return <section className={styles.workspace} dir={tr.locale==="fa" || rtl ? "rtl" : "ltr"} aria-labelledby="assistant-title">
    <div className={styles.intro}><div><h1 id="assistant-title">{tr.t("AI Decision Assistant")}</h1>
      <p>{tr.t("Ask business questions, inspect the evidence and review proposed actions.")}</p></div>
      <button type="button" hidden={tr.locale==="fa"} aria-pressed={rtl} onClick={() => setRtl(!rtl)}>{tr.t("Right-to-left layout")}</button></div>
    {provider.configured ? <p>{tr.t("Model:")} <bdi>{provider.model}</bdi></p> : <p className={styles.notice}>{tr.t("Assistant unavailable: no provider is configured. Saved conversations remain available.")}</p>}
    <div className={styles.layout}>
      <section className={styles.panel} aria-labelledby="history-title"><h2 id="history-title">{tr.t("History")}</h2>
        <p className={styles.note}>{tr.t("Up to 100 recent conversations. Each shows its latest 60 events.")}</p>
        <button disabled={!!busy} onClick={() => open(null)}>{tr.t("New conversation")}</button>
        {threads.length ? <ul className={styles.threads}>{threads.map(t => <li key={t.id}><button disabled={!!busy} aria-current={t.id === thread || undefined} onClick={() => open(t.id)}><bdi>{t.title}</bdi></button></li>)}</ul> : <p>{tr.t("No saved conversations.")}</p>}
      </section>
      <section className={styles.panel} aria-labelledby="conversation-title"><h2 id="conversation-title" dir="auto">{current?.title ?? tr.t("New conversation")}</h2>
        <p role="status">{tr.ui(busy)}</p>{error && <p role="alert">{tr.error(error)}</p>}
        <ol className={styles.timeline} aria-label={tr.t("Conversation events")} aria-busy={!!busy}>{events.map(e => <li key={e.id} className={styles.event}>
          <div className={styles.meta}><strong>{tr.ui(labels[e.kind])}</strong> <time dateTime={e.created}>{tr.format(e.created)}</time></div>
          {e.kind === "user" && e.title.startsWith('{"tool":"economics","inputs":') ? <Disclosure label={tr.t("Submitted economics worksheet")}><span dir="auto">{e.title}</span></Disclosure> : <h3 dir="auto">{e.kind==="user"?e.title:e.kind==="error"?tr.error(e.title):tr.ui(e.title)}</h3>}
          {e.kind !== "audit" && <Sources data={e.data} />}
          <Finding event={e} />
          {e.data != null && (e.kind === "audit" ? <Disclosure label={tr.t("Audit details")}><Fields value={e.data} /></Disclosure>
            : e.kind === "evidence" ? <Evidence value={e.data} /> : <Fields value={e.data} />)}
          {e.next && <button className={styles.action} disabled={disabled} onClick={() => send(e.next!, e.id)}>{e.next === "confirm" ? tr.t("Confirm this action") : tr.t("Continue this action")}</button>}
        </li>)}</ol>
        {!events.length && <p>{thread ? tr.t("No events in this conversation.") : tr.t("Start a conversation or open one from history.")}</p>}
        <button type="button" aria-expanded={worksheet} disabled={disabled} onClick={() => setWorksheet(!worksheet)}>{worksheet ? tr.t("Close economics worksheet") : tr.t("Open economics worksheet")}</button>
        {worksheet && <Worksheet disabled={disabled} submit={text => void send("ask", undefined, text)} />}
        <form className={styles.form} onSubmit={e => { e.preventDefault(); void send("ask"); }}>
          <div role="group" aria-label={tr.t("Suggested questions")} className={styles.suggestions}><strong>{tr.t("Suggested questions")}</strong>
            {[...followups(events.at(-1)), "Show products in my business model", "Show saved forecasts", "Show decision history"].map(prompt => <button type="button" key={prompt} disabled={disabled}
              onClick={() => { setMessage(tr.ui(prompt)); composer.current?.focus(); }}>{tr.ui(prompt)}</button>)}
          </div>
          <label htmlFor="assistant-message">{thread ? tr.t("Follow-up question") : tr.t("Question")}</label>
          <textarea ref={composer} id="assistant-message" dir="auto" rows={3} maxLength={4000} disabled={disabled} value={message} onChange={e => setMessage(e.target.value)} />
          <button className={styles.action} aria-busy={!!busy} disabled={disabled || !message.trim()}>{tr.t("Send question")}</button>
        </form>
      </section>
    </div>
    <Link href="/" className="back">{tr.t("Back to overview")}</Link>
  </section>;
}
