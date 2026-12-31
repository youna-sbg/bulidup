"use client";
import { useText } from "@/i18n/provider";
import { normalizeNumber } from "@/i18n/format";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Plus, Upload } from "lucide-react";
import { catalog, columns, definition, label, type Kind, type Workspace, type RecordView, type Revision } from "@/modules/model/domain/catalog";
import { remaining } from "@/modules/model/domain/validation";
import { capacityAt,inventoryPosition } from "@/modules/model/domain/operations";
import { Editor } from "./editor";
import { Importer } from "./importer";
import { message, send } from "./client";
import "./workspace.css";

async function load(org:string,signal?:AbortSignal):Promise<Workspace> {
  const response=await fetch("/api/model",{headers:{"x-workspace":org}, cache:"no-store",signal});
  const result=await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

export function Modeling({org}:{org:string}) {
  const tr = useText();
  const [data,setData] = useState<Workspace>();
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [kind,select] = useState<Kind>("profile");
  const [mode,show] = useState<"list"|"edit"|"detail"|"import"|"issues"|"batches">("list");
  const [code,pick] = useState("");
  const [query,search] = useState("");
  const [filter,status] = useState("active");
  const [history,audit] = useState<Revision[]>([]);
  async function refresh() {
    try {
      const result=await load(org);
      setError("");setData(result);
    } catch (e) {setData(undefined);setError(message(e));}
  }
  useEffect(()=>{
    const request=new AbortController();
    load(org,request.signal).then(setData).catch(e=>{
      if (!request.signal.aborted) setError(message(e));
    });
    return ()=>request.abort();
  },[org]);
  if (!data) return error ? <div><p role="alert">{tr.error(error)}</p><button onClick={refresh}>{tr.t("Retry")}</button></div> : <p role="status">{tr.t("Loading business records…")}<span className="skeleton"/><span className="skeleton"/></p>;
  const entity=definition(kind)!;
  const {records,issues,batches,editable,profile}=data;
  const active=records.filter(r=>!r.archived);
  const current=records.find(r=>r.kind===kind && r.values.code===code);
  const today=new Date().toISOString().slice(0,10);
  const capacity=current?.kind==="resource"?capacityAt(records,current.values.code,current.values.basis,today):null;
  const position=current?.kind==="stock" ? inventoryPosition(records,current.values.item,current.values.variant,current.values.location,
    today,current.values.basis):null;
  const term=query.trim().toLowerCase();
  const visible=records.filter(r=>r.kind===kind &&
    (filter==="all" || (filter==="archived" ? r.archived : !r.archived && (filter==="active" || r.values.basis===filter))) &&
    Object.entries(r.values).some(([key,v])=>{
      if(v.toLowerCase().includes(term))return true;
      const type=columns(entity).find(f=>f.id===key)?.type;
      if(type==="date")return normalizeNumber(tr.format(v)).includes(normalizeNumber(term));
      if(type?.includes("/"))return tr.ui(v).toLowerCase().includes(term);
      return !!type && ["positive","money","ordinal","days","month"].includes(type) && v.includes(normalizeNumber(term));
    }))
    .sort((a,b)=>b.updated.localeCompare(a.updated));
  function reset(next:Kind) {
    select(next);show("list");pick("");search("");status("active");setError("");audit([]);
  }
  async function detail(row:RecordView) {
    reset(row.kind);pick(row.values.code);show("detail");setBusy(true);
    try { audit((await send(org,{action:"history",kind:row.kind,code:row.values.code})).history!); }
    catch(e){setError(message(e));} finally {setBusy(false);}
  }
  async function change(row:RecordView) {
    setError("");setBusy(true);
    try {
      await send(org,{action:row.archived?"restore":"archive",kind,values:row.values,version:row.version});
      await refresh();reset(kind);
    } catch(e) {setError(message(e));} finally {setBusy(false);}
  }
  const amount=(r:RecordView)=>r.kind==="invoice" && r.values.state==="issued" ?
    (r.values.direction==="sale"?tr.ui("Receivable "):tr.ui("Payable "))+tr.format(remaining(r.values,records))+" "+r.values.currency : null;
  return <div className="modeling">
    <Link className="back" href="/"><ArrowLeft size={16}/>{tr.t("Back to overview")}</Link>
    <h1>{tr.t("Business Modeling")}</h1>
    <p>{editable?tr.t("Manage the records behind your business decisions."):tr.t("Read-only access · Ask a manager to change records.")}</p>
    <p>{tr.t("External business feeds: disconnected · No live sync. File imports: manual ·")} {batches[0]
      ? <>{tr.t("Last committed import")} <time dateTime={batches[0].created}>{tr.format(batches[0].created)}</time> ({batches[0].file}{tr.t("). This is the upload time, not the age of source records.")}</>
      : tr.t("No committed import yet.")}</p>
    <div className="summary">
      <button onClick={()=>reset("profile")}><strong><bdi dir="ltr">{tr.ui(profile.complete)} / {tr.ui(profile.total)}</bdi></strong>{tr.t("Profile fields complete")}</button>
      <button onClick={()=>show("issues")}><strong>{tr.format(active.length)}</strong>{tr.t("Active records ·")} {tr.format(new Set(active.map(r=>r.kind)).size)} {tr.t("types")}</button>
      <button onClick={()=>show("issues")}><strong>{tr.format(issues.length)}</strong>{tr.t("Readiness issues")}</button>
      <button onClick={()=>show("batches")}><strong>{tr.format(batches.length)}</strong>{tr.t("Import batches")}</button>
    </div>
    <div className="toolbar">
      <select aria-label={tr.t("Record type")} value={kind} onChange={e=>reset(e.target.value as Kind)}>
        {[...new Set(catalog.map(t=>t.group))].map(group=><optgroup label={tr.ui(group)} key={group}>
          {catalog.filter(t=>t.group===group).map(t=><option key={t.key} value={t.key}>{tr.ui(t.title)}</option>)}
        </optgroup>)}
      </select>
      {mode!=="list" && <button onClick={()=>reset(kind)}>{tr.t("View list")}</button>}
      {editable && <>
        <button onClick={()=>{reset(kind);show("import");}}><Upload size={16}/>{tr.t("Import file")}</button>
        <button className="solid" onClick={()=>{reset(kind);show("edit");}}><Plus size={16}/>{tr.t("New record")}</button>
      </>}
    </div>
    {error && <p role="alert">{tr.error(error)}</p>}
    {mode==="list" && <section className="panel">
      <h2>{tr.ui(entity.title)}</h2>
      <div className="toolbar"><input type="search" aria-label={tr.t("Search records")} placeholder={tr.t("Search any field…")} value={query} onChange={e=>search(e.target.value)}/>
        <select aria-label={tr.t("Filter records")} value={filter} onChange={e=>status(e.target.value)}>
          {["active","archived","all","fact","assumption","forecast","calculated"].map(key=><option key={key} value={key}>{tr.ui(label(key))}</option>)}
        </select>
      </div>
      {!visible.length ? <p>{query || filter!=="active"?tr.t("No records match these filters."):tr.t("No active records yet.")+" "+(editable?tr.t("Add a record or import a file."):"")}</p> :
      <div className="scroll"><table><thead><tr><th>{tr.t("Code")}</th><th>{tr.t("Name")}</th><th>{tr.t("Basis")}</th><th>{tr.t("Status")}</th><th>{tr.t("Updated")}</th></tr></thead>
        <tbody>{visible.map(row=><tr key={row.values.code}>
          <td><button onClick={()=>detail(row)}><bdi>{row.values.code}</bdi></button></td><td><bdi>{row.values.name}</bdi><small>{amount(row)}</small></td>
          <td>{tr.ui(row.values.basis)}</td><td>{row.archived?tr.t("Archived"):tr.t("Active")}</td><td>{tr.format(row.updated.slice(0,10))}</td>
        </tr>)}</tbody></table></div>}
    </section>}
    {mode==="edit" && <Editor key={kind+code} org={org} current={current} rows={records} entity={entity} cancel={()=>reset(kind)} finish={async row=>{await refresh();await detail(row);}}/>}
    {mode==="detail" && current && <section className="panel">
      <h2><bdi>{current.values.name}</bdi></h2>
      <p>{amount(current)}</p>
      {kind==="resource" && <p>{tr.t("Current capacity (UTC day):")} {capacity?`${tr.format(capacity.supplied)} ${tr.t("supplied")} · ${tr.ui(capacity.free??"Unknown")} ${tr.t("free")}`:tr.t("No scheduled capacity")}</p>}
      {position && <p>{tr.t("Current stock (UTC day):")} {tr.ui(position.onHand??"Unknown")} {tr.t("on hand ·")} {tr.ui(position.reserved)} {tr.t("reserved ·")} {tr.ui(position.available??"Unknown")} {tr.t("available")}</p>}
      <div className="fields">{columns(entity).map(f=>{
        const value=current.values[f.id],target=f.type.startsWith("@") && records.find(r=>r.kind===f.type.slice(1) && r.values.code===value);
        return <div key={f.id}><small>{tr.ui(label(f.id))}</small>{target?<button onClick={()=>detail(target)}>{value} · {target.values.name}</button>:
          value==="?"?tr.t("Unknown"):!value?tr.t("Missing"):f.type.includes("/")?tr.ui(value):["money","positive","days","month","date"].includes(f.type)?<bdi dir="ltr">{tr.format(value)}</bdi>:<bdi>{value}</bdi>}</div>;
      })}</div>
      <p>{current.archived?tr.t("Archived"):tr.t("Active")} {tr.t("· Version")} {tr.ui(current.version)} · {current.batch ? tr.t("Imported from")+" "+batches.find(b=>b.id===current.batch)?.file+" "+tr.t("· row")+" "+tr.format(current.sourceRow):tr.t("Manual entry")}</p>
      {editable && kind!=="entry" && <div className="toolbar">
        {!current.archived && <button className="solid" onClick={()=>show("edit")}>{tr.t("Edit record")}</button>}
        <button disabled={busy} onClick={()=>change(current)}>{current.archived?tr.t("Restore"):tr.t("Archive")}</button>
      </div>}
      <h3>{tr.t("Revision history")}</h3>
      {busy && <p>{tr.t("Loading…")}</p>}
      {history.map(h=><details key={h.record.version}><summary>{tr.t("v")}{tr.ui(h.record.version)} · {tr.ui(h.action)} · {tr.format(h.record.updated)}</summary>
        <p>{tr.t("Actor")} {h.actor}</p>{Object.entries(h.record.values).map(([field,value])=>{
          const source=h.lineage?.[field];
          const detail=!source?tr.ui("Source not recorded"):source.source==="prior"?tr.t("Unchanged from v")+tr.format(source.version):
            source.source==="file"?`${batches.find(b=>b.id===source.batch)?.file??source.batch} ${tr.t("· row")} ${tr.format(source.row)}, ${tr.t("column")} ${tr.format(source.column)} · ${source.adapter} · ${source.transform} · ${tr.t("Input")}: ${source.input} · ${tr.t("artifact")}: ${source.digest}`:
            `${tr.ui(source.source)} · ${source.transform} · ${tr.t("Input")}: ${source.input??tr.t("not supplied")}`;
          return <p key={field}>{tr.ui(label(field))} · {value||tr.t("Missing")}<small>{detail}</small></p>;
        })}
      </details>)}
    </section>}
    {mode==="import" && <Importer key={kind} org={org} entity={entity} refresh={refresh}/>}
    {mode==="issues" && <section className="panel"><h2>{tr.t("Readiness checks")}</h2>
      <p>{tr.t("Checks cover active records. Missing types have no records to validate.")}</p>
      {!issues.length && <p>{tr.t("No issues detected in current records.")}</p>}
      {issues.map((issue,i)=><div className="issue" key={i}><button onClick={()=>{
        const row=active.find(r=>r.kind===issue.kind && r.values.code===issue.code);
        if (row) void detail(row); else reset(issue.kind);
      }}>{tr.ui(definition(issue.kind)?.title)} {issue.code}</button> {tr.error(issue.message)}</div>)}
      <h3>{tr.t("Coverage by record type")}</h3>
      <div className="scroll"><table><thead><tr><th>{tr.t("Records")}</th><th>{tr.t("Active facts")}</th><th>{tr.t("Other bases")}</th><th>{tr.t("Issues")}</th></tr></thead>
        <tbody>{catalog.map(t=>{
          const rows=active.filter(r=>r.kind===t.key);
          const facts=rows.filter(r=>r.values.basis==="fact").length;
          return <tr key={t.key}><td><button onClick={()=>reset(t.key)}>{tr.ui(t.title)}</button></td>
            <td>{tr.ui(facts||"No facts")}</td><td>{tr.ui(rows.length-facts)}</td><td>{tr.format(issues.filter(i=>i.kind===t.key).length)}</td></tr>;
        })}</tbody></table></div>
    </section>}
    {mode==="batches" && <section className="panel"><h2>{tr.t("Import history")}</h2>
      {!batches.length && <p>{tr.t("No files imported yet.")}</p>}
      {batches.map(b=><details key={b.id}><summary>{b.file} · {tr.ui(definition(b.kind)?.title)} · {tr.ui(b.imported)} {tr.t("imported ·")} {tr.format(b.errors.length)} {tr.t("skipped")}</summary>
        <p>{tr.format(b.created)} {tr.t("· Actor")} {b.actor}</p><p>{tr.t("Batch")} {b.id}</p><p>{tr.t("Digest")} {b.digest}</p>
        <p>{Object.entries(b.mapping).map(([k,i])=>tr.ui(label(k))+" "+tr.t("← column")+" "+tr.format(i+1)).join(" · ")}</p>
        {b.errors.map((error,i)=><p key={i}>{tr.error(error)}</p>)}
      </details>)}
    </section>}
  </div>;
}
