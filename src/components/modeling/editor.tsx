import { useText } from "@/i18n/provider";
import { LocalInput } from "@/i18n/input";
import { useState } from "react";
import { columns, label, type Entity, type RecordView, type Values } from "@/modules/model/domain/catalog";
import { send, message } from "./client";

type Props = { org:string; entity:Entity; current?:RecordView; rows:RecordView[]; finish:(row:RecordView)=>Promise<void>; cancel:()=>void };

export function Editor({org,entity,current,rows,finish,cancel}:Props) {
  const tr = useText();
  const [values,set] = useState<Values>(current?.values??{basis:"fact"});
  const [busy,working] = useState(false);
  const [error,fail] = useState("");
  return <form className="panel" onSubmit={async event=>{
    event.preventDefault(); working(true);fail("");
    try {
      const result=await send(org,{action:current?"edit":"create",kind:entity.key,values,version:current?.version??0});
      await finish(result.saved!); tr.notify("Changes saved.");
    } catch(e) {fail(message(e)); tr.notify("Review your input.","error");} finally {working(false);}
  }}>
    <h3>{current?tr.t("Edit record"):tr.t("New record")} · {tr.ui(entity.title)}</h3>
    <p>{tr.t("Fields marked * are required.")} {tr.t("Use a unique, permanent code. Blank means missing. Mark unknown values explicitly.")} {tr.t("Code format: uppercase Latin letters, numbers, dots, dashes or underscores; no spaces.")}</p>
    <div className="fields">{columns(entity).map(f=>{
      const value=values[f.id]??"";
      const update=(v:string)=>set({...values,[f.id]:v});
      const ref=f.type.startsWith("@");
      const options=ref ? rows.filter(r=>!r.archived && r.kind===f.type.slice(1)).map(r=>[r.values.code,r.values.code+" · "+r.values.name]) :
        f.type.includes("/")?f.type.split("/").map(v=>[v,v]):null;
      const title=label(f.id);
      return <div key={f.id}><label>{tr.ui(title)}{!f.optional && " *"}
        {options ? <select aria-label={tr.ui(title)} value={value} required={!f.optional} onChange={e=>update(e.target.value)}>
          <option value="">{ref && !options.length?tr.ui("Create "+f.type.slice(1)+" first"):tr.t("Select…")}</option>
          {f.optional && <option value="?">{tr.t("Unknown")}</option>}
          {options.map(([key,text])=><option key={key} value={key}>{ref?text:tr.ui(text)}</option>)}
        </select> : <LocalInput inputMode={["money","positive","days","month","ordinal"].includes(f.type)?"decimal":undefined} aria-label={tr.ui(title)} required={!f.optional} readOnly={!!current && f.id==="code"} disabled={value==="?" && f.optional}
          type={f.type==="date"?"date":f.type==="email"?"email":"text"}
          placeholder={tr.ui(({currency:"ISO code",zone:"Area/City",month:"1–12",money:"0.00",positive:"Positive amount"} as Values)[f.type])}
          value={value==="?" && f.optional?"":value} maxLength={f.id==="code"?64:300} onChange={e=>update(e.target.value)}/>}
      </label>
      {f.optional && !options && <label className="unknown"><LocalInput type="checkbox" checked={value==="?"} onChange={e=>update(e.target.checked?"?":"")}/> {tr.t("Unknown")}</label>}
      </div>;
    })}</div>
    {error && <p role="alert">{tr.error(error)}</p>}
    <button className="solid" aria-busy={busy} disabled={busy}>{busy?tr.t("Saving…"):tr.t("Save record")}</button>
    <button type="button" disabled={busy} onClick={cancel}>{tr.t("Cancel")}</button>
  </form>;
}
