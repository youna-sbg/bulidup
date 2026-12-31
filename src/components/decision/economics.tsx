"use client";
import { useText } from "@/i18n/provider";
import { Explanation } from "@/components/explanation";
import { LocalInput } from "@/i18n/input";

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
  const tr = useText();
  return <div style={grid}>{fields.map(x=>{
    const val=data[x.key],set=(v:Draft[string])=>{const next={...data,[x.key]:v};if(x.optional&&v==="")delete next[x.key];onEdit(next);};
    if(x.kind==="group")return <fieldset style={box} key={x.key}><legend>{tr.ui(x.label)}</legend><Fields fields={x.fields!} data={val as Draft} onEdit={set}/></fieldset>;
    if(x.kind==="list") {const rows=val as Draft[];return <fieldset style={box} key={x.key}><legend>{tr.ui(x.label)}</legend>
      {rows.map((row,i)=><fieldset key={i} style={box}><legend>{tr.ui(x.label)} · {tr.format(i+1)}</legend><Fields fields={x.fields!} data={row} onEdit={v=>set(rows.map((r,j)=>j===i?v:r))}/>
        <button type="button" style={button} onClick={()=>set(rows.filter((_,j)=>j!==i))}>{tr.t("Remove row")} {tr.format(i+1)}</button></fieldset>)}
      <button type="button" style={button} disabled={rows.length>=x.max!} onClick={()=>set([...rows,empty(x.fields!)])}>{tr.t("Add row ·")} {tr.ui(x.label)}</button></fieldset>;}
    const style:CSSProperties={width:"100%",minWidth:0,font:"inherit",border:"1px solid var(--line)",borderRadius:6,padding:7,background:"white"};
    return <label key={x.key} style={{display:"grid",gap:4}}>{tr.ui(x.label)}{x.kind==="select"?<select style={style} value={String(val??"")} onChange={e=>set(e.target.value)}><option value="">{tr.t("Choose…")}</option>{x.options!.map(o=><option value={o} key={o}>{tr.ui(o)}</option>)}</select>:
      <LocalInput style={style} type={x.kind==="date"?"date":"text"} inputMode={x.kind==="integer"?"numeric":!x.kind?"decimal":undefined} maxLength={x.kind==="text"?80:24} value={String(val??"")} onChange={e=>{const t=e.target.value;set(x.kind==="integer" && /^\d+$/.test(t)?Number(t):t);}}/>}</label>;
  })}</div>;
}

type Results=ReturnType<typeof calculateEconomics>;
const title=(s:string)=>s.replace(/([a-z])([A-Z])/g,"$1 $2").replace(/^./,a=>a.toUpperCase());
function Details({data}:{data:unknown}) {
  const tr = useText();
  if(data===null||data===undefined)return <>{tr.t("Not applicable")}</>;
  if(typeof data!=="object")return <>{tr.ui(String(data))}</>;
  const entries=Object.entries(data);
  if(!entries.length)return <>{tr.t("None")}</>;
  return <dl style={{margin:"4px 0",paddingInlineStart:8,borderInlineStart:"2px solid var(--line)"}}>{entries.map(([k,v])=><div key={k} style={{marginBlock:3}}>
    <dt style={{fontWeight:600}}>{Array.isArray(data)?tr.ui(`Row ${Number(k)+1}`):tr.ui(title(k))}</dt><dd style={{marginInlineStart:8}}>{v!==null&&typeof v==="object"?<details><summary>{tr.t("View")} {Array.isArray(v)?tr.ui(`${v.length} rows`) :tr.t("details")}</summary><Details data={v}/></details>:/^(name|label|description|code|currency)$/.test(k)?<bdi>{String(v)}</bdi>:<Details data={v}/>}</dd></div>)}</dl>;
}
function Summary({r}:{r:Results}) {
  const tr = useText();
  const e=r.expedite,n=r.negotiation,f=r.financing;
  return <section aria-label={tr.t("Calculated economics")} style={{...box,background:"#f4f7fc",overflowWrap:"anywhere"}}><h4>{tr.t("Calculated results")}</h4>
    {e&&<><p><strong>{tr.t("Maximum justified premium:")} {e.accelerated.ceiling===null?tr.t("No justified fee established"):tr.ui(`${e.currency} ${e.accelerated.ceiling}`)}</strong></p>
      <p>{tr.t("Compare with")} {tr.ui(e.benchmark??"no feasible fallback")}{tr.t(". Avoided discounted cost:")} {tr.ui(e.accelerated.incrementalValue??"not available")}{tr.t("; cash above reserve:")} {tr.ui(e.accelerated.cashPath.headroom)}{tr.t(". Limit:")} {e.accelerated.limitingFactors.map(tr.ui).join(", ")}.</p>
      {e.downside&&<p>{tr.t("Downside ceiling:")} {tr.ui(e.downside.ceiling??"no justified fee")}.</p>}<Explanation text={tr.ui(e.limitation)}/></>}
    {n&&<><p><strong>{tr.ui(n.reservationMeaning)}: {n.reservation?tr.ui(`${n.currency} ${n.reservation}`):tr.t("No feasible tested price")}.</strong></p>
      <p>{tr.t("Feasible grid bounds:")} {tr.ui(n.feasibleFrom??"—")} {tr.t("to")} {tr.ui(n.feasibleTo??"—")}{tr.t(". Rejection adds")} {tr.ui(n.rejectionIncrementalValue)} {tr.t("deal value.")}</p>
      {[n.initial,n.target,...n.alternatives].map((o,i)=><p key={i}><b>{o.name}</b> {tr.t("· quote")} {tr.ui(o.quote)}{tr.t("; profit")} {tr.ui(o.profit)}{tr.t("; margin")} {o.marginPct===null?tr.t("undefined"):tr.ui(`${o.marginPct}%`)}{tr.t("; downside profit")} {tr.ui(o.downsideProfit)}{tr.t("; cash tied up")} {tr.ui(o.peakFundingRequired)}. {o.feasible?tr.t("Feasible"):o.reasons.map(tr.ui).join(", ")}</p>)}<Explanation text={tr.ui(n.limitation)}/></>}
    {f&&<><p><strong>{tr.t("Preferred funding:")} {tr.ui(f.expected.preferred)} {tr.t("(expected);")} {tr.ui(f.downside.preferred)} {tr.t("(downside).")}</strong></p><p>{tr.t("Total financing cost:")} {f.currency} {tr.ui(f.totalFinancingCost)}{tr.t(", including")} {tr.ui(f.totalInterest)} {tr.t("interest.")}</p>
      {(["expected","downside"] as const).map(k=><p key={k}><b>{tr.ui(title(k))}</b> {tr.t("· financing PV advantage")} {tr.ui(f[k].incrementalFinancingPV)}{tr.t("; minimum cash")} {tr.ui(f[k].self.cashPath.minimum)} {tr.t("self-funded /")} {tr.ui(f[k].financed.cashPath.minimum)} {tr.t("financed. Reserve breach:")} {tr.ui(f[k].self.cashPath.firstReserveBreach??"none")} / {tr.ui(f[k].financed.cashPath.firstReserveBreach??"none")}{tr.t(". First unfunded loan commitment:")} {tr.ui(f[k].financed.unfundedCommitments[0]?.date??"none")}.</p>)}<Explanation text={tr.ui(f.limitation)}/></>}
    <details><summary>{tr.t("Dated schedules, constraint checks and calculation details")}</summary><Details data={r}/></details></section>;
}

function decode(value:string):{data:Draft;error?:string} {
  if(!value)return {data:{}};
  try{const result=economicsSchema.safeParse(JSON.parse(value));if(result.success)return {data:result.data};}catch{/* Show recoverable error rather than applying unknown data. */}
  return {data:{},error:"Stored economics could not be read. Remove these inputs or replace them with a validated calculation."};
}

export function EconomicsEditor({value,onChange,standalone=true}:{value:string;onChange:(value:string)=>void;standalone?:boolean}) {
  const tr = useText();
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
  return <div style={{minWidth:0}}><p>{tr.t("Optional and independent of simulation runs. All amounts use one two-decimal currency per calculator; cash is netted by day. Blank is not zero. Only applied inputs are included in decision evidence.")}</p>
    {saved.error&&<p role="alert">{tr.error(saved.error)}</p>}
    {keys.filter(k=>standalone || k!=="financing" || !!data.financing).map(k=><div key={k} style={box}><label><LocalInput type="checkbox" checked={!!data[k]} onChange={ev=>{const next={...data};if(ev.target.checked)next[k]=empty(editors[k].fields);else delete next[k];edit(next);}}/> <strong>{tr.ui(editors[k].name)}</strong></label>
      {!standalone && k==="financing" && <p>{tr.t("This revision contains a historical hypothetical worksheet. Remove it and select a frozen facility before evaluating a new revision.")}</p>}
      {data[k]&&<><p>{tr.ui(editors[k].help)}</p><Fields fields={editors[k].fields} data={data[k] as Draft} onEdit={next=>edit({...data,[k]:next})}/></>}</div>)}
    {(dirty||saved.error)&&<><p role="status">{tr.t("Unapplied changes. Calculate to replace the inputs used by the decision.")}</p><button type="button" style={button} onClick={apply}>{Object.keys(data).length?tr.t("Calculate and apply economics"):tr.t("Remove economics from decision")}</button>
      {dirty&&<button type="button" style={button} onClick={()=>{setDraft(null);setIssues([]);}}>{tr.t("Discard edits")}</button>}</>}
    {issues.length>0&&<div role="alert"><b>{tr.t("Correct the following inputs:")}</b>{issues.map((m,i)=><div key={i}>{tr.error(m)}</div>)}</div>}
    {result&&!dirty&&<Summary r={result}/>}</div>;
}
