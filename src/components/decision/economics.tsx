"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { calculateEconomics, economicsSchema } from "@/modules/decision/domain/economics";

type Field = {key:string; label:string; kind?:"date"|"integer"|"text"|"select"|"group"|"list"; fields?:Field[]; options?:string[]; optional?:boolean; max?:number};
type Draft = {[key:string]:string|number|Draft|Draft[]};
const f=(key:string,label:string,kind?:Field["kind"]):Field=>({key,label,kind});
const group=(key:string,label:string,fields:Field[]):Field=>({key,label,fields,kind:"group"});
const list=(key:string,label:string,fields:Field[],max:number):Field=>({key,label,fields,kind:"list",max});
const select=(key:string,label:string,options:string[]):Field=>({key,label,options,kind:"select"});
const flow=[f("label","Cash flow description","text"),f("date","Posting date","date"),f("amount","Signed amount (+ receipt / − payment)")];
const common=[f("currency","Currency code","text"),f("start","Valuation / opening date","date"),f("opening","Opening cash"),f("reserve","Minimum cash reserve"),
  f("discountRate","Annual opportunity / discount rate (%)"),list("common","Other cash flows common to all options",flow,40)];
const path=[f("name","Action name","text"),f("arrival","Arrival date","date"),f("cost","Upfront action cost (exclude premium)"),f("lostMargin","Lost contribution due to delay"),
  f("penalty","Penalty paid"),f("disruption","Disruption cost"),f("shortage","Additional shortage / capacity loss"),select("feasible","Operationally feasible?",["yes","no"])];
const terms=[f("name","Offer name","text"),f("price","List unit price"),f("discount","Discount (%)"),f("quantity","Committed units"),f("delivery","Delivery date","date"),
  f("obligation","Other contract costs at delivery"),list("installments","Contract installments",[f("date","Payment date","date"),f("share","Share of contract total (%)")],12)];
const editors={
  expedite:{name:"Expedite ceiling",help:"Compare the no-premium accelerated path with standard delivery and any substitutes. Enter unrelated cash flows once, then enter each action’s distinct losses. State zero explicitly when no loss applies.", fields:[...common,
    f("due","Required delivery date","date"),f("dailyDelayCost","Additional cost per late day"),{...f("policyCap","Premium policy limit (optional)"),optional:true},
    {...f("downsideArrival","Downside accelerated arrival (optional)","date"),optional:true},group("standard","Standard delivery",path),group("accelerated","Accelerated delivery",path),list("alternatives","Fallback actions",path,6)]},
  negotiation:{name:"Counteroffer negotiation",help:"Compare the initial offer, your target, rejection, and alternative terms. The target’s installments and discount stay fixed while the evaluator searches every list-price tick.", fields:[...common,
    select("side","Negotiating as",["sell","buy"]),f("unitCountervalue","Unit cost (seller) / resale proceeds (buyer), at delivery"),f("capacity","Maximum available units"),f("deadline","Latest acceptable delivery","date"),
    f("minProfit","Minimum deal contribution"),{...f("minMarginPct","Minimum contribution margin (%, optional)"),optional:true},f("maxWorkingCapital","Maximum cash tied up in this deal"),f("maxDownsideLoss","Maximum downside loss"),f("receiptLossPct","Downside haircut on deal receipts (%)"),
    f("receiptDelayDays","Downside collection delay (days)","integer"),f("priceFrom","Lowest list price to test"),f("priceTo","Highest list price to test"),f("tick","Price tick"),group("initial","Initial offer",terms),group("target","Target terms",terms),list("alternatives","Counteroffer alternatives",terms,4)]},
  financing:{name:"Financing vs. self-funding",help:"Both options make the same purchase. Enter all project cash flows separately for the expected and downside cases (not differences); an empty schedule means no project receipts or payments in that case. Exclude the purchase and loan from those schedules.",fields:[...common,
    f("purchaseDate","Purchase settlement","date"),f("purchase","Purchase amount"),list("operating","Expected project cash flows",flow,40),list("downside","Downside project cash flows",flow,40),f("drawDate","Loan draw date","date"),
    f("principal","Financing amount"),f("interestRate","Annual simple interest (%)"),select("dayCount","Contract day-count basis",["ACT/365","ACT/360"]),f("fee","Fee at draw"),
    list("repayments","Repayment schedule",[f("date","Payment date","date"),f("principal","Principal due (0 for interest-only)")],36)]}
} satisfies Record<string,{name:string;help:string;fields:Field[]}>;
type Section=keyof typeof editors;
const keys=Object.keys(editors) as Section[];
const empty=(fields:Field[]):Draft=>Object.fromEntries(fields.filter(x=>!x.optional).map(x=>[x.key,x.kind==="list"?[]:x.kind==="group"?empty(x.fields!):""]));
const grid:CSSProperties={display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%, 180px),1fr))",gap:12,alignItems:"start"};
const box:CSSProperties={minWidth:0,gridColumn:"1 / -1",border:"1px solid var(--line)",borderRadius:8,padding:12,margin:"8px 0"};
const button:CSSProperties={border:"1px solid var(--line)",borderRadius:6,padding:"5px 10px",margin:"6px 4px 6px 0"};

function Fields({fields,data,onEdit}:{fields:Field[];data:Draft;onEdit:(next:Draft)=>void}) {
  return <div style={grid}>{fields.map(x=>{
    const val=data[x.key],set=(v:Draft[string])=>{const next={...data,[x.key]:v};if(x.optional&&v==="")delete next[x.key];onEdit(next);};
    if(x.kind==="group")return <fieldset style={box} key={x.key}><legend>{x.label}</legend><Fields fields={x.fields!} data={val as Draft} onEdit={set}/></fieldset>;
    if(x.kind==="list") {const rows=val as Draft[];return <fieldset style={box} key={x.key}><legend>{x.label}</legend>
      {rows.map((row,i)=><fieldset key={i} style={box}><legend>{x.label} · {i+1}</legend><Fields fields={x.fields!} data={row} onEdit={v=>set(rows.map((r,j)=>j===i?v:r))}/>
        <button type="button" style={button} onClick={()=>set(rows.filter((_,j)=>j!==i))}>Remove row {i+1}</button></fieldset>)}
      <button type="button" style={button} disabled={rows.length>=x.max!} onClick={()=>set([...rows,empty(x.fields!)])}>Add row · {x.label}</button></fieldset>;}
    const style:CSSProperties={width:"100%",minWidth:0,font:"inherit",border:"1px solid var(--line)",borderRadius:6,padding:7,background:"white"};
    return <label key={x.key} style={{display:"grid",gap:4}}>{x.label}{x.kind==="select"?<select style={style} value={String(val??"")} onChange={e=>set(e.target.value)}><option value="">Choose…</option>{x.options!.map(o=><option key={o}>{o}</option>)}</select>:
      <input style={style} type={x.kind==="date"?"date":"text"} inputMode={x.kind==="integer"?"numeric":!x.kind?"decimal":undefined} maxLength={x.kind==="text"?80:24} value={String(val??"")} onChange={e=>{const t=e.target.value;set(x.kind==="integer" && /^\d+$/.test(t)?Number(t):t);}}/>}</label>;
  })}</div>;
}

type Results=ReturnType<typeof calculateEconomics>;
const title=(s:string)=>s.replace(/([a-z])([A-Z])/g,"$1 $2").replace(/^./,a=>a.toUpperCase());
function Details({data}:{data:unknown}) {
  if(data===null||data===undefined)return <>Not applicable</>;
  if(typeof data!=="object")return <>{String(data)}</>;
  const entries=Object.entries(data);
  if(!entries.length)return <>None</>;
  return <dl style={{margin:"4px 0",paddingInlineStart:8,borderInlineStart:"2px solid var(--line)"}}>{entries.map(([k,v])=><div key={k} style={{marginBlock:3}}>
    <dt style={{fontWeight:600}}>{Array.isArray(data)?`Row ${Number(k)+1}`:title(k)}</dt><dd style={{marginInlineStart:8}}>{v!==null&&typeof v==="object"?<details><summary>View {Array.isArray(v)?`${v.length} rows`:"details"}</summary><Details data={v}/></details>:<Details data={v}/>}</dd></div>)}</dl>;
}
function Summary({r}:{r:Results}) {
  const e=r.expedite,n=r.negotiation,f=r.financing;
  return <section aria-label="Calculated economics" style={{...box,background:"#f4f7fc",overflowWrap:"anywhere"}}><h4>Calculated results</h4>
    {e&&<><p><strong>Maximum justified premium: {e.accelerated.ceiling===null?"No justified fee established":`${e.currency} ${e.accelerated.ceiling}`}</strong></p>
      <p>Compare with {e.benchmark??"no feasible fallback"}. Avoided discounted cost: {e.accelerated.incrementalValue??"not available"}; cash above reserve: {e.accelerated.cashPath.headroom}. Limit: {e.accelerated.limitingFactors.join(", ")}.</p>
      {e.downside&&<p>Downside ceiling: {e.downside.ceiling??"no justified fee"}.</p>}<p>{e.limitation}</p></>}
    {n&&<><p><strong>{n.reservationMeaning}: {n.reservation?`${n.currency} ${n.reservation}`:"No feasible tested price"}.</strong></p>
      <p>Feasible grid bounds: {n.feasibleFrom??"—"} to {n.feasibleTo??"—"}. Rejection adds {n.rejectionIncrementalValue} deal value.</p>
      {[n.initial,n.target,...n.alternatives].map((o,i)=><p key={i}><b>{o.name}</b> · quote {o.quote}; profit {o.profit}; margin {o.marginPct===null?"undefined":`${o.marginPct}%`}; downside profit {o.downsideProfit}; cash tied up {o.peakFundingRequired}. {o.feasible?"Feasible":o.reasons.join(", ")}</p>)}<p>{n.limitation}</p></>}
    {f&&<><p><strong>Preferred funding: {f.expected.preferred} (expected); {f.downside.preferred} (downside).</strong></p><p>Total financing cost: {f.currency} {f.totalFinancingCost}, including {f.totalInterest} interest.</p>
      {(["expected","downside"] as const).map(k=><p key={k}><b>{title(k)}</b> · financing PV advantage {f[k].incrementalFinancingPV}; minimum cash {f[k].self.cashPath.minimum} self-funded / {f[k].financed.cashPath.minimum} financed. Reserve breach: {f[k].self.cashPath.firstReserveBreach??"none"} / {f[k].financed.cashPath.firstReserveBreach??"none"}. First unfunded loan commitment: {f[k].financed.unfundedCommitments[0]?.date??"none"}.</p>)}<p>{f.limitation}</p></>}
    <details><summary>Dated schedules, constraint checks and calculation details</summary><Details data={r}/></details></section>;
}

function decode(value:string):{data:Draft;error?:string} {
  if(!value)return {data:{}};
  try{const result=economicsSchema.safeParse(JSON.parse(value));if(result.success)return {data:result.data};}catch{/* Show recoverable error rather than applying unknown data. */}
  return {data:{},error:"Stored economics could not be read. Remove these inputs or replace them with a validated calculation."};
}

export function EconomicsEditor({value,onChange,standalone=true}:{value:string;onChange:(value:string)=>void;standalone?:boolean}) {
  const saved=useMemo(()=>decode(value),[value]);
  const [draft,setDraft]=useState<{source:string;data:Draft}|null>(null);
  const [issues,setIssues]=useState<string[]>([]);
  const data=draft?.source===value?draft.data:saved.data;
  const result=useMemo(()=>Object.keys(saved.data).length?calculateEconomics(saved.data):null,[saved]);
  const edit=(next:Draft)=>{setIssues([]);setDraft({source:value,data:next});};
  const apply=()=>{
    if(!Object.keys(data).length){onChange("");setDraft(null);setIssues([]);return;}
    const parsed=economicsSchema.safeParse(data);
    if(!parsed.success){setIssues(parsed.error.issues.map(i=>`${i.path.map(String).join(" › ")}: ${i.message}`));return;}
    onChange(JSON.stringify(parsed.data));setDraft(null);setIssues([]);
  };
  const dirty=draft?.source===value;
  return <div style={{minWidth:0}}><p>Optional and independent of simulation runs. All amounts use one two-decimal currency per calculator; cash is netted by day. Blank is not zero. Only applied inputs are included in decision evidence.</p>
    {saved.error&&<p role="alert">{saved.error}</p>}
    {keys.filter(k=>standalone || k!=="financing" || !!data.financing).map(k=><div key={k} style={box}><label><input type="checkbox" checked={!!data[k]} onChange={ev=>{const next={...data};if(ev.target.checked)next[k]=empty(editors[k].fields);else delete next[k];edit(next);}}/> <strong>{editors[k].name}</strong></label>
      {!standalone && k==="financing" && <p>This revision contains a historical hypothetical worksheet. Remove it and select a frozen facility before evaluating a new revision.</p>}
      {data[k]&&<><p>{editors[k].help}</p><Fields fields={editors[k].fields} data={data[k] as Draft} onEdit={next=>edit({...data,[k]:next})}/></>}</div>)}
    {(dirty||saved.error)&&<><p role="status">Unapplied changes. Calculate to replace the inputs used by the decision.</p><button type="button" style={button} onClick={apply}>{Object.keys(data).length?"Calculate and apply economics":"Remove economics from decision"}</button>
      {dirty&&<button type="button" style={button} onClick={()=>{setDraft(null);setIssues([]);}}>Discard edits</button>}</>}
    {issues.length>0&&<div role="alert"><b>Correct the following inputs:</b>{issues.map((m,i)=><div key={i}>{m}</div>)}</div>}
    {result&&!dirty&&<Summary r={result}/>}</div>;
}
