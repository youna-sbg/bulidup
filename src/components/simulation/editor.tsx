import { useText } from "@/i18n/provider";
import { LocalInput } from "@/i18n/input";
import { useState } from "react";
import type { RecordView } from "@/modules/model/domain/catalog";
import { labels, drivers, type Plan, type Driver } from "@/modules/sim/domain/v1/types";

export type Draft = {action:"baseline"|"branch"|"edit"|"duplicate";version?:string;plan:Plan;facts:RecordView[]};
const groups: [string,Driver[]][]=[
  ["Demand and pricing",["demand","price","discount","unitCost","replenish","capacity","resourceUse"]],
  ["Costs and staffing",["variable","fixed","staffing","hours","wage"]],
  ["Payment timing",["collection","supplier","delay","payDelay","expenses","payroll"]],
  ["Financing",["financing","repayment","interest"]],
];
const hints:Partial<Record<Driver,string>>={price:"Effective list price",unitCost:"Item cost",capacity:"Schedule or unlimited",
  collection:"Customer terms",supplier:"Supplier terms",expenses:"Required for expenses",payroll:"Required for payroll",
  staffing:"Active employees",hours:"Required with staff",wage:"Employee rates"};

export function Editor({draft,onSave,cancel,busy}:{draft:Draft;onSave:(plan:Plan)=>void;cancel:()=>void;busy:boolean}) {
  const tr = useText();
  const [p,set]=useState(draft.plan);
  const early=p.earlyRepayments??[];
  const facilities=draft.facts.filter(r=>!r.archived && r.values.basis==="fact" && r.kind==="facility" && r.values.state==="active" && r.values.currency===p.currency);
  function changeEarly(index:number,patch:Partial<typeof early[number]>) {
    set({...p,earlyRepayments:early.map((e,i)=>i===index?{...e,...patch}:e)});
  }
  const options=(key:"item"|"resource"|"customer"|"supplier"|"variant",title:string,empty:string)=>
    <label>{tr.ui(title)}<select required={key==="item"} value={p[key]} onChange={e=>set({...p,[key]:e.target.value,...(key==="item"?{variant:""}:{})})}>
      <option value="">{tr.ui(empty)}</option>
      {draft.facts.filter(r=>{
        if(key==="customer"||key==="supplier") return r.kind==="party" && [key,"both"].includes(r.values.kind);
        return r.kind===key && (key!=="variant"||r.values.item===p.item);
      }).map(r=><option key={r.values.code} value={r.values.code}>{r.values.code} · {r.values.name}</option>)}
    </select></label>;
  function range(type:"changes"|"variables",i:number) {
    const row=p[type][i];
    function change(patch:object) {
      set({...p,[type]:p[type].map((r,j)=>i===j?{...r,...patch}:r)});
    }
    const distribution="distribution" in row?row.distribution:null;
    return <div key={i} className="sim-range">
      <label>{tr.t("Driver")}<select value={row.key} onChange={e=>change({key:e.target.value})}>
        {drivers.map(k=><option key={k} value={k}>{tr.ui(labels[k])}</option>)}
      </select></label>
      {(["from","to"] as const).map(k=><label key={k}>{k==="from"?tr.t("From period"):tr.t("Through period")}<LocalInput type="number" min="1" max={p.periods} required value={row[k]||""} onChange={e=>change({[k]:+e.target.value})}/></label>)}
      {"value" in row?<label>{tr.t("Value")}<LocalInput inputMode="decimal" required value={row.value} onChange={e=>change({value:e.target.value})}/></label>:<>
        <label>{tr.t("Distribution")}<select value={row.distribution} onChange={e=>change({distribution:e.target.value})}>
          <option value="uniform">{tr.t("Uniform")}</option><option value="normal">{tr.t("Bounded normal")}</option><option value="triangular">{tr.t("Triangular")}</option>
        </select></label>
        {(["min","max","center","deviation"] as const).map(k=>
          (k==="center" && distribution==="uniform") || (k==="deviation" && distribution!=="normal")?null:
          <label key={k}>{k==="center"?(distribution==="normal"?tr.t("Mean"):tr.t("Mode")):k==="deviation"?tr.t("Standard deviation"):k==="min"?tr.t("Minimum"):tr.t("Maximum")}
            <LocalInput inputMode="decimal" required value={row[k]} onChange={e=>change({[k]:e.target.value})}/></label>)}
      </>}
      <button type="button" onClick={()=>set({...p,[type]:p[type].filter((_,j)=>i!==j)})}>{tr.t("Remove")}</button>
    </div>;
  }
  return <form className="sim-panel" onSubmit={e=>{e.preventDefault();onSave(p);}}>
    <h2>{tr.ui({baseline:"New baseline",branch:"Branch scenario",duplicate:"Duplicate scenario",edit:"New scenario version"}[draft.action])}</h2>
    <p>{draft.action==="baseline"?tr.t("Capture all active factual records at save time."):tr.t("Uses the original snapshot. Changes never update business records.")}</p>
    <div className="sim-grid">
      <label>{tr.t("Scenario name")}<LocalInput required maxLength={100} value={p.name} onChange={e=>set({...p,name:e.target.value})}/></label>
      {draft.action!=="duplicate" && <>
        {options("item","Product or service","Choose item")}
        {options("variant","Variant","Unspecified variant")}
        <label>{tr.t("Start date")}<LocalInput type="date" required value={p.start} onChange={e=>set({...p,start:e.target.value})}/></label>
        <label>{tr.t("Granularity")}<select value={p.frequency} onChange={e=>set({...p,frequency:e.target.value as Plan["frequency"]})}>
          <option value="month">{tr.t("Monthly")}</option><option value="week">{tr.t("Weekly")}</option><option value="day">{tr.t("Daily")}</option>
        </select></label>
        <label>{tr.t("Periods")}<LocalInput type="number" min="1" max="120" required value={p.periods||""} onChange={e=>set({...p,periods:+e.target.value})}/></label>
        <label>{tr.t("Currency")}<LocalInput required maxLength={3} placeholder={tr.t("ISO code")} value={p.currency} onChange={e=>set({...p,currency:e.target.value.toUpperCase()})}/></label>
        <label>{tr.t("Opening cash")}<LocalInput placeholder={tr.t("Unknown")} inputMode="decimal" value={p.opening} onChange={e=>set({...p,opening:e.target.value})}/></label>
        <label>{tr.t("Cash reserve")}<LocalInput required inputMode="decimal" value={p.reserve} onChange={e=>set({...p,reserve:e.target.value})}/></label>
        <label>{tr.t("Opening inventory")}<LocalInput placeholder={tr.t("Latest balances")} inputMode="decimal" value={p.stock} onChange={e=>set({...p,stock:e.target.value})}/></label>
        <label>{tr.t("Overdue settlement · days from start")}<LocalInput inputMode="decimal" value={p.overdue} onChange={e=>set({...p,overdue:e.target.value})}/></label>
        {options("resource","Capacity resource","No resource constraint")}
        {options("customer","Customer for extra sales","Use explicit terms")}
        {options("supplier","Supplier for replenishment","Use explicit terms")}
      </>}
    </div>
    {draft.action!=="duplicate" && <>
      <h3>{tr.t("Per-period assumptions")}</h3>
      <p>{tr.t("One item’s sales and inventory, with organization-wide payroll, operating expenses, invoices and commitments. Quantities are in the item’s unit. For a scheduled resource, enter its units consumed per output. Direct capacity overrides the schedule. Zero days means same-day payment.")}</p>
      {groups.map(([group,keys])=><fieldset key={group}><legend>{tr.ui(group)}</legend><div className="sim-grid">
        {keys.map(k=><label key={k}>{tr.ui(labels[k])}<LocalInput inputMode="decimal" placeholder={tr.ui(hints[k]??"No additional change")} value={p.base[k]??""}
          onChange={e=>set({...p,base:{...p.base,[k]:e.target.value}})}/></label>)}
      </div></fieldset>)}
      <h3>{tr.t("Early facility repayments")}</h3>
      <p>{tr.t("Move unpaid principal forward from the next explicit installments on a drawn facility. Recorded payments, interest and fees stay unchanged. The financing drivers above are separate, incremental cash flows: do not enter the same draw or payment twice.")}</p>
      {early.map((e,i)=><div key={i} className="sim-range">
        <label>{tr.t("Facility")}<select required value={e.facility} onChange={event=>changeEarly(i,{facility:event.target.value})}>
          <option value="">{tr.t("Select drawn facility")}</option>{facilities.map(({values:f})=><option key={f.code} value={f.code}>{f.code} · {f.name}</option>)}
        </select></label>
        <label>{tr.t("Early payment date")}<LocalInput required type="date" min={p.start} value={e.date} onChange={event=>changeEarly(i,{date:event.target.value})}/></label>
        <label>{tr.t("Principal to advance")}<LocalInput required inputMode="decimal" value={e.principal} onChange={event=>changeEarly(i,{principal:event.target.value})}/></label>
        <button type="button" onClick={()=>set({...p,earlyRepayments:early.filter((_,j)=>i!==j)})}>{tr.t("Remove")}</button>
      </div>)}
      <button type="button" disabled={!facilities.length || early.length>=100} onClick={()=>set({...p,earlyRepayments:[...early,{facility:"",date:p.start,principal:""}]})}>{tr.t("+ Add early repayment")}</button>
      <h3>{tr.t("Period overrides")}</h3>
      <p>{tr.t("Replace a driver over an inclusive range. Period 1 starts on the selected date.")}</p>
      {p.changes.map((_,i)=>range("changes",i))}
      <button type="button" onClick={()=>set({...p,changes:[...p.changes,{key:"demand",from:1,to:1,value:""}]})}>{tr.t("+ Add change")}</button>
      <h3>{tr.t("Monte Carlo")}</h3>
      <p>{tr.t("Optional. Each variable gets one independent draw per trial, held over its range. Bounds clip normal draws. The reference path keeps deterministic values.")}</p>
      {p.variables.length>0 && <div className="sim-grid">
        <label>{tr.t("Trials")}<LocalInput type="number" min="2" max="5000" value={p.trials||""} required onChange={e=>set({...p,trials:+e.target.value})}/></label>
        <label>{tr.t("Random seed")}<LocalInput type="number" min="0" max="4294967295" required value={p.seed} onChange={e=>set({...p,seed:+e.target.value})}/></label>
      </div>}
      {p.variables.map((_,i)=>range("variables",i))}
      <button type="button" onClick={()=>set({...p,variables:[...p.variables,{key:"demand",from:1,to:p.periods,distribution:"uniform",min:"",max:"",center:"",deviation:""}]})}>{tr.t("+ Add uncertainty")}</button>
    </>}
    <div className="sim-actions"><button type="submit" className="accent" aria-busy={busy} disabled={busy}>{tr.t("Save scenario")}</button><button type="button" onClick={cancel}>{tr.t("Cancel")}</button></div>
  </form>;
}
