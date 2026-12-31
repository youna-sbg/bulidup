import { useState } from "react";
import { columns, label, type Entity } from "@/modules/model/domain/catalog";
import { send, message, type Result } from "./client";

export function Importer({org,entity,refresh}:{org:string;entity:Entity;refresh:()=>Promise<void>}) {
  const [file,setFile] = useState<File>();
  const [sheet,setSheet] = useState<Result>();
  const [mapping,map] = useState<Record<string,number>>({});
  const [report,setReport] = useState<Result>();
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [demo,setDemo] = useState(false);
  const [failed,setFailed] = useState<string>();
  async function submit(action:string,source=file) {
    if (demo && action!=="inspect") return;
    setBusy(true);setError("");setFailed(undefined);
    try {
      const result = await send(org,{action,kind:entity.key,mapping,confirmation:report?.confirmation},source);
      if (action==="inspect") {
        setSheet(result);
        const initial:Record<string,number>={};
        for (const f of columns(entity)) {
          const index = result.headers!.findIndex(h=>h.toLowerCase().replaceAll(" ","_")===f.id);
          if (index!==-1) initial[f.id]=index;
        }
        map(initial);
      } else {
        setReport(result);
        if (result.imported!==undefined) await refresh();
      }
    } catch (e) {setError(message(e));setFailed(action);}
    finally {setBusy(false);}
  }
  return <section className="panel">
    <h3>Import {entity.title.toLowerCase()}</h3>
    <label>File adapter mode<select disabled={busy} value={demo?"demo":"manual"} onChange={e=>{
      setDemo(e.target.value==="demo");setFile(undefined);setSheet(undefined);setReport(undefined);setFailed(undefined);setError("");
    }}><option value="manual">Manual import</option><option value="demo">Demo · preview only</option></select></label>
    {demo && <p>Inspect your file without importing records. Demo previews are not business facts.</p>}
    <p>UTF-8 CSV or XLSX sheet1 · 1 MB · 500 data rows · 64 columns. Use codes for relationships, YYYY-MM-DD for dates and ? for unknown optional values.</p>
    <input key={String(demo)} type="file" aria-label="Upload records" disabled={busy} accept=".csv,.xlsx" onChange={event=>{
      const source=event.target.files?.[0];
      setFile(source);setSheet(undefined);setReport(undefined);setError("");setFailed(undefined);
      if(source) void submit("inspect",source);
    }}/>
    {sheet && <>
      <h3>{sheet.count} source rows · first five shown</h3>
      <div className="scroll"><table><thead><tr>{sheet.headers?.map((h,i)=><th key={i}>{h}</th>)}</tr></thead>
        <tbody>{sheet.sample?.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div>
      {!demo && <><h3>Column mapping</h3>
      <p>Unmapped basis defaults to fact. Matching existing codes will be skipped.</p>
      <div className="fields">{columns(entity).map(f=><label key={f.id}>{label(f.id)}{!f.optional && f.id!=="basis" && " *"}
        <select disabled={busy} value={mapping[f.id]??""} onChange={event=>{
          const next={...mapping};
          if (event.target.value==="") delete next[f.id]; else next[f.id]=Number(event.target.value);
          map(next);setReport(undefined);setError("");setFailed(undefined);
        }}>
          <option value="">Unmapped</option>
          {sheet.headers?.map((name,i)=><option value={i} key={i}>{i+1}. {name}</option>)}
        </select><small>{f.type}</small>
      </label>)}</div>
      <button className="solid" disabled={busy} onClick={()=>submit("preview")}>Validate rows</button></>}
    </>}
    {busy && <p role="status">Processing file…</p>}
    {error && <p role="alert">{error} {failed && file && <button disabled={busy} onClick={()=>submit(failed)}>Retry {failed}</button>}</p>}
    {report && <div>
      <h3>{report.replay?"Already imported · ":""}{report.imported!==undefined ? report.imported+" imported" : report.valid+" valid"} · {report.errors?.length} skipped</h3>
      {report.preview?.map(v=><p key={v.code}>{v.code} · {v.name} · {v.basis}</p>)}
      <div className="issueList">{report.errors?.map((text,i)=><p key={i}>{text}</p>)}</div>
      {!!report.valid && <button className="solid" disabled={busy} onClick={()=>submit("commit")}>Import {report.valid} valid rows</button>}
    </div>}
  </section>;
}
