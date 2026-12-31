"use client";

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
  if (!data) return error ? <div><p role="alert">{error}</p><button onClick={refresh}>Retry</button></div> : <p role="status">Loading business records…</p>;
  const entity=definition(kind)!;
  const {records,issues,batches,editable,profile}=data;
  const active=records.filter(r=>!r.archived);
  const current=records.find(r=>r.kind===kind && r.values.code===code);
  const today=new Date().toISOString().slice(0,10);
  const capacity=current?.kind==="resource"?capacityAt(records,current.values.code,current.values.basis,today):null;
  const position=current?.kind==="stock" ? inventoryPosition(records,current.values.item,current.values.variant,current.values.location,
    today,current.values.basis):null;
  const visible=records.filter(r=>r.kind===kind &&
    (filter==="all" || (filter==="archived" ? r.archived : !r.archived && (filter==="active" || r.values.basis===filter))) &&
    Object.values(r.values).some(v=>v.toLowerCase().includes(query.trim().toLowerCase())))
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
    (r.values.direction==="sale"?"Receivable ":"Payable ")+remaining(r.values,records)+" "+r.values.currency : null;
  return <div className="modeling">
    <Link className="back" href="/"><ArrowLeft size={16}/>Back to overview</Link>
    <h1>Business Modeling</h1>
    <p>{editable?"Manage the records behind your business decisions.":"Read-only access · Ask a manager to change records."}</p>
    <p>External business feeds: disconnected · No live sync. File imports: manual · {batches[0]
      ? <>Last committed import <time dateTime={batches[0].created}>{batches[0].created}</time> ({batches[0].file}). This is the upload time, not the age of source records.</>
      : "No committed import yet."}</p>
    <div className="summary">
      <button onClick={()=>reset("profile")}><strong>{profile.complete} / {profile.total}</strong>Profile fields complete</button>
      <button onClick={()=>show("issues")}><strong>{active.length}</strong>Active records · {new Set(active.map(r=>r.kind)).size} types</button>
      <button onClick={()=>show("issues")}><strong>{issues.length}</strong>Readiness issues</button>
      <button onClick={()=>show("batches")}><strong>{batches.length}</strong>Import batches</button>
    </div>
    <div className="toolbar">
      <select aria-label="Record type" value={kind} onChange={e=>reset(e.target.value as Kind)}>
        {[...new Set(catalog.map(t=>t.group))].map(group=><optgroup label={group} key={group}>
          {catalog.filter(t=>t.group===group).map(t=><option key={t.key} value={t.key}>{t.title}</option>)}
        </optgroup>)}
      </select>
      {mode!=="list" && <button onClick={()=>reset(kind)}>View list</button>}
      {editable && <>
        <button onClick={()=>{reset(kind);show("import");}}><Upload size={16}/>Import file</button>
        <button className="solid" onClick={()=>{reset(kind);show("edit");}}><Plus size={16}/>New record</button>
      </>}
    </div>
    {error && <p role="alert">{error}</p>}
    {mode==="list" && <section className="panel">
      <h2>{entity.title}</h2>
      <div className="toolbar"><input type="search" aria-label="Search records" placeholder="Search any field…" value={query} onChange={e=>search(e.target.value)}/>
        <select aria-label="Filter records" value={filter} onChange={e=>status(e.target.value)}>
          {["active","archived","all","fact","assumption","forecast","calculated"].map(key=><option key={key} value={key}>{label(key)}</option>)}
        </select>
      </div>
      {!visible.length ? <p>{query || filter!=="active"?"No records match these filters.":"No active records yet. "+(editable?"Add a record or import a file.":"")}</p> :
      <div className="scroll"><table><thead><tr><th>Code</th><th>Name</th><th>Basis</th><th>Status</th><th>Updated</th></tr></thead>
        <tbody>{visible.map(row=><tr key={row.values.code}>
          <td><button onClick={()=>detail(row)}>{row.values.code}</button></td><td>{row.values.name}<small>{amount(row)}</small></td>
          <td>{row.values.basis}</td><td>{row.archived?"Archived":"Active"}</td><td>{row.updated.slice(0,10)}</td>
        </tr>)}</tbody></table></div>}
    </section>}
    {mode==="edit" && <Editor key={kind+code} org={org} current={current} rows={records} entity={entity} cancel={()=>reset(kind)} finish={async row=>{await refresh();await detail(row);}}/>}
    {mode==="detail" && current && <section className="panel">
      <h2>{current.values.name}</h2>
      <p>{amount(current)}</p>
      {kind==="resource" && <p>Current capacity (UTC day): {capacity?`${capacity.supplied} supplied · ${capacity.free??"Unknown"} free`:"No scheduled capacity"}</p>}
      {position && <p>Current stock (UTC day): {position.onHand??"Unknown"} on hand · {position.reserved} reserved · {position.available??"Unknown"} available</p>}
      <div className="fields">{columns(entity).map(f=>{
        const value=current.values[f.id],target=f.type.startsWith("@") && records.find(r=>r.kind===f.type.slice(1) && r.values.code===value);
        return <div key={f.id}><small>{label(f.id)}</small>{target?<button onClick={()=>detail(target)}>{value} · {target.values.name}</button>:
          value==="?"?"Unknown":value||"Missing"}</div>;
      })}</div>
      <p>{current.archived?"Archived":"Active"} · Version {current.version} · {current.batch ? "Imported from "+batches.find(b=>b.id===current.batch)?.file+" · row "+current.sourceRow:"Manual entry"}</p>
      {editable && kind!=="entry" && <div className="toolbar">
        {!current.archived && <button className="solid" onClick={()=>show("edit")}>Edit record</button>}
        <button disabled={busy} onClick={()=>change(current)}>{current.archived?"Restore":"Archive"}</button>
      </div>}
      <h3>Revision history</h3>
      {busy && <p>Loading…</p>}
      {history.map(h=><details key={h.record.version}><summary>v{h.record.version} · {h.action} · {new Date(h.record.updated).toLocaleString()}</summary>
        <p>Actor {h.actor}</p>{Object.entries(h.record.values).map(([field,value])=>{
          const source=h.lineage?.[field];
          const detail=!source?"Source not recorded":source.source==="prior"?`Unchanged from v${source.version}`:
            source.source==="file"?`${batches.find(b=>b.id===source.batch)?.file??source.batch} · row ${source.row}, column ${source.column} · ${source.adapter} · ${source.transform} · input: ${source.input} · artifact: ${source.digest}`:
            `${source.source} · ${source.transform} · input: ${source.input??"not supplied"}`;
          return <p key={field}>{label(field)} · {value||"Missing"}<small>{detail}</small></p>;
        })}
      </details>)}
    </section>}
    {mode==="import" && <Importer key={kind} org={org} entity={entity} refresh={refresh}/>}
    {mode==="issues" && <section className="panel"><h2>Readiness checks</h2>
      <p>Checks cover active records. Missing types have no records to validate.</p>
      {!issues.length && <p>No issues detected in current records.</p>}
      {issues.map((issue,i)=><div className="issue" key={i}><button onClick={()=>{
        const row=active.find(r=>r.kind===issue.kind && r.values.code===issue.code);
        if (row) void detail(row); else reset(issue.kind);
      }}>{definition(issue.kind)?.title} {issue.code}</button> {issue.message}</div>)}
      <h3>Coverage by record type</h3>
      <div className="scroll"><table><thead><tr><th>Records</th><th>Active facts</th><th>Other bases</th><th>Issues</th></tr></thead>
        <tbody>{catalog.map(t=>{
          const rows=active.filter(r=>r.kind===t.key);
          const facts=rows.filter(r=>r.values.basis==="fact").length;
          return <tr key={t.key}><td><button onClick={()=>reset(t.key)}>{t.title}</button></td>
            <td>{facts||"No facts"}</td><td>{rows.length-facts}</td><td>{issues.filter(i=>i.kind===t.key).length}</td></tr>;
        })}</tbody></table></div>
    </section>}
    {mode==="batches" && <section className="panel"><h2>Import history</h2>
      {!batches.length && <p>No files imported yet.</p>}
      {batches.map(b=><details key={b.id}><summary>{b.file} · {definition(b.kind)?.title} · {b.imported} imported · {b.errors.length} skipped</summary>
        <p>{new Date(b.created).toLocaleString()} · Actor {b.actor}</p><p>Batch {b.id}</p><p>Digest {b.digest}</p>
        <p>{Object.entries(b.mapping).map(([k,i])=>label(k)+" ← column "+(i+1)).join(" · ")}</p>
        {b.errors.map((error,i)=><p key={i}>{error}</p>)}
      </details>)}
    </section>}
  </div>;
}
