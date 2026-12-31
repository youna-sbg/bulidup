"use client";
import { Ui, useText } from "@/i18n/provider";
import { LocalInput } from "@/i18n/input";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import Decimal from "decimal.js";
import { drivers, labels, type Driver } from "@/modules/sim/domain/v1/types";
import type { DecisionEvidence } from "@/modules/decision/application/service";
import { EconomicsEditor } from "./economics";
import "./workspace.css";

const metrics = { operating: "Operating profit", revenue: "Revenue", cash: "Closing cash", minimum: "Minimum cash", volume: "Units sold", lost: "Unfilled units", outflow: "Cash outflow", netFlow:"Net cash flow",workingCapital:"Working capital",utilization:"Utilization (%)",shortfall:"Reserve shortfall",growth:"Revenue growth (%)",lossProbability:"Operating loss frequency (%)",shortfallProbability:"Reserve breach frequency (%)",fulfillmentPeriod:"Average fulfillment period (volume-weighted)" };
type Metric = keyof typeof metrics;
const metricKeys = Object.keys(metrics) as Metric[];
const criteria = { minimaxRegret: "Minimize worst regret", maximin: "Best worst-case outcome", maximax: "Best possible outcome", laplace: "Equal-weight average", weighted: "Condition-weighted average" };
type Criterion = keyof typeof criteria;
type Run = {id:string;name:string;baseline:boolean};
type Revision = {id:string;version:number;title:string;created:string};
type Props = {org:string;runs:Run[];history:Revision[];editable:boolean};
type World = {name:string;overrides:Partial<Record<Driver,string>>;weight?:number};
type Rule = {metric:Metric;op:">="|"<=";value:string};
type Draft = {title:string;category:string;objective:Metric;criterion:Criterion;baseWeight:number;directions:Partial<Record<Metric,"max"|"min">>;breakEvenTarget:string;alternatives:{name:string;run:string}[];conditions:World[];constraints:Rule[];pareto:Metric[];sensitivity:{key:Driver;low:string;high:string}[];thresholds:Rule[];recovery:World[];funding?:DecisionEvidence["spec"]["funding"]};
type Observed = {from:string;to:string;currency:string;unit?:string;metric:string;value:string|null;forecast:string|null;delta:string|null;method:string};
type Reply = {evidence:DecisionEvidence;id?:string;version?:number;observed?:Observed;review:string;replayed?:boolean};
const revisionKey = (r:Pick<Revision,"id"|"version">) => `${r.id}:${r.version}`;
const initial = (runs:Run[]):Draft => ({title:"", category:"Operations", objective:"operating", criterion:"minimaxRegret",baseWeight:1,directions:{},breakEvenTarget:"0", alternatives:[{name:"Baseline",run:runs.find(r=>r.baseline)?.id??""},{name:"Alternative 1",run:""}],conditions:[],constraints:[],pareto:["operating","minimum"],sensitivity:[],thresholds:[],recovery:[]});
const defaultDirection=(k:Metric)=>["lost","outflow","shortfall","lossProbability","shortfallProbability","fulfillmentPeriod"].includes(k)?"min":"max";
const replace = <T,>(a:T[], i:number, v:T) => a.map((x,j)=>j===i?v:x);
const remove = <T,>(a:T[], i:number) => a.filter((_,j)=>j!==i);
const human = (s:string) => s.replace(/([a-z])([A-Z])/g,"$1 $2").replace(/^./,c=>c.toUpperCase());
const metricOptions = metricKeys.map(k=><option key={k} value={k}>{<Ui value={metrics[k]}/>}</option>);
const observedMetrics = {revenue:"Revenue · organization", operating:"Operating profit · organization", inventory:"Ending inventory · item and variant"};

function Add({children,onClick,disabled}:{children:ReactNode;onClick:()=>void;disabled?:boolean}) {
  return <button type="button" disabled={disabled} onClick={onClick}><Plus size={14}/>{children}</button>;
}
function Remove({label,onClick}:{label:string;onClick:()=>void}) {
  const tr = useText();
  return <button type="button" className="dw-remove" aria-label={tr.ui(`Remove ${label}`)} onClick={onClick}>{tr.t("Remove")}</button>;
}
function Table({heads,rows,caption}:{heads:string[];rows:ReactNode[][];caption:string}) {
  const tr = useText();
  return <div className="dw-scroll" role="region" aria-label={tr.ui(caption)} tabIndex={0}><table><caption>{tr.ui(caption)}</caption><thead><tr>{heads.map((h,i)=><th scope="col" key={i}>{heads[0]==="Alternative" && caption===tr.t("Regret versus the best feasible alternative in each condition") && i>0 ? h : tr.ui(h)}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{r.map((c,j)=>j===0?<th scope="row" key={j}><bdi>{["Field","Kind","Metric","Observed value"].includes(heads[0])?tr.ui(c):c}</bdi></th>:<td key={j}><bdi>{heads[j]==="Record code" || heads[j]==="Action" || (heads[0]==="Field" && ["Rationale","Alternatives","Selected","Recommended","Conditions"].includes(String(r[0])))?c:typeof c==="string" || typeof c==="number" ? tr.ui(c) : c}</bdi></td>)}</tr>)}</tbody></table></div>;
}
function WorldEditor({rows,change,recovery=false}:{rows:World[];change:(v:World[])=>void;recovery?:boolean}) {
  const tr = useText();
  const kind = recovery?"recovery action":"condition";
  return <div className="dw-stack">{rows.map((w,i)=>{
    const update = (p:Partial<World>)=>change(replace(rows,i,{...w,...p}));
    const entries = Object.entries(w.overrides) as [Driver,string][];
    const next = drivers.find(k=>!(k in w.overrides));
    return <fieldset key={i} className="dw-box"><legend>{tr.ui(human(kind))} {tr.format(i+1)}</legend>
      <div className="dw-row"><label>{tr.ui(human(kind))} {tr.t("name")}<LocalInput maxLength={80} value={w.name} onChange={e=>update({name:e.target.value})}/></label>
        {!recovery && <label>{tr.t("Relative weight")}<LocalInput type="number" min="0" step="any" placeholder="1" value={w.weight??""} onChange={e=>update({weight:e.target.value===""?undefined:Number(e.target.value)})}/></label>}
        <Remove label={tr.ui(`${kind} ${i+1}`)} onClick={()=>change(remove(rows,i))}/></div>
      {entries.map(([key,val],j)=><div className="dw-row" key={j}><label>{tr.t("Override driver")}<select value={key} onChange={e=>{const overrides={...w.overrides};delete overrides[key];overrides[e.target.value as Driver]=val;update({overrides});}}>
        {drivers.map(k=><option key={k} value={k} disabled={k!==key && k in w.overrides}>{tr.ui(labels[k])}</option>)}</select></label>
        <label>{tr.t("Replacement value")}<LocalInput inputMode="decimal" value={val} onChange={e=>update({overrides:{...w.overrides,[key]:e.target.value}})}/></label>
        <Remove label={tr.ui(labels[key])+" "+tr.t("override")} onClick={()=>{const overrides={...w.overrides};delete overrides[key];update({overrides});}}/></div>)}
      <Add disabled={!next||entries.length>=8} onClick={()=>{if(next)update({overrides:{...w.overrides,[next]:""}});}}>{tr.t("Add driver")}</Add>
    </fieldset>;})}
    <div><Add disabled={rows.length>=(recovery?4:6)} onClick={()=>change([...rows,{name:`${human(kind)} ${rows.length+1}`,overrides:{demand:""},...(!recovery&&{weight:1})}])}>{tr.t("Add")} {tr.ui(kind)}</Add></div>
  </div>;
}
function Rules({rows,change,kind}:{rows:Rule[];change:(v:Rule[])=>void;kind:"constraint"|"threshold"}) {
  const tr = useText();
  return <div className="dw-stack">{rows.map((r,i)=>{
    const update=(p:Partial<Rule>)=>change(replace(rows,i,{...r,...p}));
    return <div key={i} className="dw-row"><label>{tr.ui(human(kind))} {tr.t("metric")}<select value={r.metric} onChange={e=>update({metric:e.target.value as Metric})}>{metricOptions}</select></label>
      <label>{tr.t("Relation")}<select value={r.op} onChange={e=>update({op:e.target.value as Rule["op"]})}><option value=">=">{tr.t("At least (≥)")}</option><option value="<=">{tr.t("At most (≤)")}</option></select></label>
      <label>{tr.t("Limit")}<LocalInput inputMode="decimal" value={r.value} onChange={e=>update({value:e.target.value})}/></label><Remove label={tr.ui(`${kind} ${i+1}`)} onClick={()=>change(remove(rows,i))}/></div>;})}
    <div><Add disabled={rows.length>=8} onClick={()=>change([...rows,{metric:"minimum",op:">=",value:""}])}>{tr.t("Add")} {tr.ui(kind)}</Add></div></div>;
}
function SpecEditor({p,change,runs,categoryDefault}:{p:Draft;change:(v:Draft)=>void;runs:Run[];categoryDefault:boolean}) {
  const tr = useText();
  const update=(patch:Partial<Draft>)=>change({...p,...patch});
  return <>
    <section className="dw-panel"><div className="dw-kicker">{tr.t("01 / Decision setup")}</div><h2>{tr.t("Define the decision")}</h2>
      <div className="dw-grid"><label>{tr.t("Decision title")}<LocalInput maxLength={100} value={p.title} placeholder={tr.t("e.g. Choose a replenishment plan")} onChange={e=>update({title:e.target.value})}/></label>
        <label>{tr.t("Category")}<LocalInput value={categoryDefault?tr.t("Operations"):p.category} maxLength={80} onChange={e=>update({category:e.target.value})}/></label>
        <label>{tr.t("Objective")}<select value={p.objective} onChange={e=>update({objective:e.target.value as Metric})}>{metricOptions}</select></label>
        <label>{tr.t("Objective direction")}<select value={p.directions[p.objective]??defaultDirection(p.objective)} onChange={e=>update({directions:{...p.directions,[p.objective]:e.target.value}})}><option value="max">{tr.t("Maximize")}</option><option value="min">{tr.t("Minimize")}</option></select></label>
        <label>{tr.t("Decision criterion")}<select value={p.criterion} onChange={e=>update({criterion:e.target.value as Criterion})}>{Object.entries(criteria).map(([k,v])=><option key={k} value={k}>{tr.ui(v)}</option>)}</select></label></div>
      <h3>{tr.t("Alternatives")}</h3><p>{tr.t("Start with a saved baseline. Add completed scenario runs for the same snapshot and horizon.")}</p>
      {!runs.length && <p className="dw-note">{tr.t("No finished simulation runs.")} <Link href="/simulation">{tr.t("Open Simulation Engine")}</Link> {tr.t("to create a baseline. The economics calculators below can be used separately.")}</p>}
      {p.alternatives.map((a,i)=>{const updateAlt=(patch:Partial<typeof a>)=>update({alternatives:replace(p.alternatives,i,{...a,...patch})});
        return <div className="dw-row" key={i}><label>{i===0?tr.t("Baseline name"):tr.ui(`Alternative ${i} name`)}<LocalInput value={a.name} maxLength={80} onChange={e=>updateAlt({name:e.target.value})}/></label>
          <label>{i===0?tr.t("Baseline run"):tr.ui(`Alternative ${i} run`)}<select value={a.run} onChange={e=>updateAlt({run:e.target.value})}><option value="">{tr.t("Choose a finished run")}</option>
            {a.run&&!runs.some(r=>r.id===a.run)&&<option value={a.run}>{tr.t("Saved run ·")} {a.run}</option>}
            {runs.filter(r=>i!==0||r.baseline).map(r=><option key={r.id} value={r.id} disabled={p.alternatives.some((row,j)=>i!==j && row.run===r.id)}>{r.name} · {r.baseline?tr.t("Baseline"):tr.t("Scenario")} · {r.id.slice(0,8)}</option>)}</select></label>
          {i>0&&p.alternatives.length>2&&<Remove label={tr.ui(`alternative ${i}`)} onClick={()=>update({alternatives:remove(p.alternatives,i)})}/>}</div>;})}
      <Add disabled={p.alternatives.length>=8} onClick={()=>update({alternatives:[...p.alternatives,{name:`Alternative ${p.alternatives.length}`,run:""}]})}>{tr.t("Add alternative")}</Add>
    </section>
    <section className="dw-panel"><div className="dw-kicker">{tr.t("02 / Model assumptions")}</div><h2>{tr.t("Conditions and constraints")}</h2>
      <p>{tr.t("The base condition uses each run unchanged. Additional conditions replace driver values across the entire horizon for every alternative.")}</p>
      {p.criterion==="weighted"&&<label>{tr.t("Base condition weight")}<LocalInput type="number" min="0" step="any" value={p.baseWeight} onChange={e=>update({baseWeight:Number(e.target.value)})}/></label>}
      <WorldEditor rows={p.conditions} change={conditions=>update({conditions})}/>
      <h3>{tr.t("Feasibility constraints")}</h3><p>{tr.t("A mandatory limit is checked against each modeled condition.")}</p><Rules rows={p.constraints} change={constraints=>update({constraints})} kind="constraint"/>
      <details><summary>{tr.t("Sensitivity ranges and material thresholds")}</summary><p>{tr.t("Change one driver at a time. Low and high are absolute values, not percentage changes.")}</p>
        <label>{tr.t("Break-even target ·")} {tr.ui(metrics[p.objective])}<LocalInput inputMode="decimal" value={p.breakEvenTarget} onChange={e=>update({breakEvenTarget:e.target.value})}/></label>
        {p.sensitivity.map((s,i)=>{const patch=(v:Partial<typeof s>)=>update({sensitivity:replace(p.sensitivity,i,{...s,...v})});return <div className="dw-row" key={i}>
          <label>{tr.t("Sensitivity driver")}<select value={s.key} onChange={e=>patch({key:e.target.value as Driver})}>{drivers.map(k=><option key={k} value={k} disabled={p.sensitivity.some((s,j)=>j!==i&&s.key===k)}>{tr.ui(labels[k])}</option>)}</select></label>
          {(["low","high"] as const).map(k=><label key={k}>{tr.ui(human(k))} {tr.t("value")}<LocalInput inputMode="decimal" value={s[k]} onChange={e=>patch({[k]:e.target.value})}/></label>)}<Remove label={tr.ui(`sensitivity range ${i+1}`)} onClick={()=>update({sensitivity:remove(p.sensitivity,i)})}/></div>;})}
        <Add disabled={p.sensitivity.length>=3} onClick={()=>update({sensitivity:[...p.sensitivity,{key:drivers.find(k=>!p.sensitivity.some(s=>s.key===k))!,low:"",high:""}]})}>{tr.t("Add sensitivity range")}</Add>
        <h3>{tr.t("Risk thresholds")}</h3><Rules rows={p.thresholds} change={thresholds=>update({thresholds})} kind="threshold"/></details>
      <details><summary>{tr.t("Recovery actions and Pareto objectives")}</summary><p>{tr.t("Test an explicit recovery action by replacing driver values. Choose objectives for the feasible trade-off set.")}</p>
        <WorldEditor recovery rows={p.recovery} change={recovery=>update({recovery})}/>
        <fieldset className="dw-box"><legend>{tr.t("Pareto objectives")}</legend><div className="dw-checks">{metricKeys.map(k=><label key={k}><LocalInput type="checkbox" checked={p.pareto.includes(k)} onChange={e=>update({pareto:e.target.checked?[...p.pareto,k]:p.pareto.filter(m=>m!==k)})}/>{tr.ui(metrics[k])}</label>)}</div>
          <div className="dw-grid">{p.pareto.map(k=><label key={k}>{tr.ui(metrics[k])} {tr.t("direction")}<select value={p.directions[k]??defaultDirection(k)} onChange={e=>update({directions:{...p.directions,[k]:e.target.value}})}><option value="max">{tr.t("Maximize")}</option><option value="min">{tr.t("Minimize")}</option></select></label>)}</div></fieldset></details>
    </section>
  </>;
}

const shown=(v:unknown)=>v==null?"Unavailable":String(v);
function Facts({value}:{value:unknown}) {
  const tr = useText();
  if(value==null || typeof value!=="object") return <bdi>{tr.ui(shown(value))}</bdi>;
  if(Array.isArray(value)) return value.length?<div className="dw-stack">{value.map((v,i)=><div key={i} className="dw-fact"><Facts value={v}/></div>)}</div>:<span>{tr.t("None")}</span>;
  return <dl className="dw-facts">{Object.entries(value).map(([k,v])=><div key={k}><dt>{tr.ui(human(k))}</dt><dd>{v!==null&&typeof v==="object"?<details><summary>{tr.t("View")} {Array.isArray(v)?tr.ui(`${v.length} entries`):tr.t("details")}</summary><Facts value={v}/></details>:/^(name|label|title|code|description|currency|rationale)$/.test(k)?<bdi>{String(v)}</bdi>:<Facts value={v}/>}</dd></div>)}</dl>;
}
function Observation({data,title}:{data:Observed;title:string}) {
  const tr = useText();
  return <div><h3>{tr.ui(title)}</h3><p><bdi>{tr.format(data.from)} – {tr.format(data.to)}</bdi> · {tr.ui(human(data.metric))} · {tr.ui(data.unit??data.currency)}</p>
    <Table caption={tr.ui(title)} heads={["Observed value","Forecast","Actual minus forecast"]} rows={[[shown(data.value),shown(data.forecast),shown(data.delta)]]}/><p>{tr.ui(data.method)}</p></div>;
}
type WorldResult = DecisionEvidence["analysis"]["worlds"][number];
function Frontier({world,axes}:{world:WorldResult;axes:Metric[]}) {
  const tr = useText();
  const [first,second]=axes;
  if(!first||!second) return <p>{tr.t("Select at least two Pareto objectives for a chart.")}</p>;
  const pts=world.rows.flatMap(r=>{
    const a=r.metrics[first],b=r.metrics[second];
    return !r.feasible||a==null||b==null||axes.some(k=>r.metrics[k]===null)?[]:[{name:r.name,x:Number(a),y:Number(b),frontier:world.frontier.includes(r.name)}];
  });
  if(!pts.length)return <p>{tr.t("No feasible points with both objective values.")}</p>;
  const minX=Math.min(...pts.map(p=>p.x)),maxX=Math.max(...pts.map(p=>p.x)),minY=Math.min(...pts.map(p=>p.y)),maxY=Math.max(...pts.map(p=>p.y));
  const x=(v:number)=>maxX===minX?235:50+365*(v-minX)/(maxX-minX),y=(v:number)=>maxY===minY?101:175-145*(v-minY)/(maxY-minY);
  return <figure className="dw-chart"><figcaption>{tr.t("Pareto trade-offs ·")} {world.name}</figcaption><p>{tr.t("Horizontal:")} {tr.ui(metrics[first])} {tr.t("· Vertical:")} {tr.ui(metrics[second])}{tr.t(". Filled points are non-dominated across all selected objectives.")}</p>
    <svg role="img" aria-label={[tr.t("Pareto plot of"),tr.ui(metrics[first]),tr.t("and"),tr.ui(metrics[second])].join(" ")} viewBox="0 0 465 210">
      <path d="M50 17 V175 H432" fill="none" stroke="#8595aa"/><text x="47" y="199">{tr.ui(minX)}</text><text x="422" y="199" textAnchor="end">{tr.ui(maxX)}</text>
      {pts.map((p,i)=><g key={p.name}><circle cx={x(p.x)} cy={y(p.y)} r="8" fill={p.frontier?"#2056b3":"white"} stroke="#2056b3" strokeWidth="2"><title>{p.name}: {tr.format(p.x)}, {tr.format(p.y)}</title></circle><text x={x(p.x)} y={y(p.y)-11} textAnchor="middle">{tr.format(i+1)}</text></g>)}
    </svg><p>{pts.map((p,i)=>`${tr.format(i+1)}. ${p.name}${p.frontier?" ("+tr.t("frontier")+")":""}`).join(" · ")}</p></figure>;
}
function Tornado({rows}:{rows:DecisionEvidence["analysis"]["sensitivity"]["tornado"]}) {
  const tr = useText();
  if(!rows.length)return <p>{tr.t("No driver ranges were evaluated.")}</p>;
  const [lo,hi]=rows.reduce(([a,b],r)=>{
    const v=[r.lowOutcome,r.highOutcome].filter(x=>x!=null).map(Number);return [Math.min(a,...v),Math.max(b,...v)];
  },[Infinity,-Infinity]);
  const pos=(v:string)=>hi===lo?50:(Number(v)-lo)/(hi-lo)*100;
  return <><figure className="dw-chart"><figcaption>{tr.t("Tornado · objective range by driver and alternative")}</figcaption>
    {rows.map((r,i)=>{
      return <div className="dw-tornado" key={i}><span>{r.name} · {tr.ui(labels[r.key])}</span>{r.lowOutcome==null||r.highOutcome==null?<small>{tr.t("Unavailable")}</small>:<div className="dw-track" dir="ltr"><i style={{left:`${Math.min(pos(r.lowOutcome),pos(r.highOutcome))}%`,width:`${Math.abs(pos(r.lowOutcome)-pos(r.highOutcome))}%`}}/></div>}</div>;
    })}{Number.isFinite(lo)&&<div dir="ltr" className="dw-axis"><span>{tr.ui(lo)}</span><span>{tr.ui(hi)}</span></div>}</figure>
    <Table caption={tr.t("Single-driver sensitivity")} heads={["Alternative","Driver","Low input","High input","Low outcome","High outcome","Impact","Slope","Break-even bracket"]} rows={rows.map(r=>[r.name,labels[r.key],r.low,r.high,shown(r.lowOutcome),shown(r.highOutcome),shown(r.impact),shown(r.slope),r.breakEven?`${r.breakEven.low} – ${r.breakEven.high}`:"Not bracketed"])}/></>;
}
function Analysis({e}:{e:DecisionEvidence}) {
  const tr = useText();
  const a=e.analysis,p=e.spec;
  const [worldName,setWorld]=useState("");
  const world=a.worlds.find(w=>w.name===worldName)??a.worlds[0];
  return <section className="dw-panel"><div className="dw-kicker">{tr.t("Analysis /")} {tr.ui(metrics[p.objective])}</div><h2>{tr.t("Decision analysis")}</h2>
    <div className="dw-callout"><strong>{a.recommended.length?a.recommended.join(" · "):tr.t("No eligible recommendation")}</strong><p>{tr.ui(criteria[p.criterion??"minimaxRegret"])} · {a.recommended.length>1?tr.t("Tied recommendations; selection requires judgment."):tr.t("Recommendation under the stated criterion, not an approval.")}</p></div>
    <p>{a.currency} · {a.directions[p.objective]==="max"?tr.t("Maximize"):tr.t("Minimize")} {tr.ui(metrics[p.objective])} {tr.t("· Baseline:")} {a.baseline}</p>
    <Table caption={tr.t("Decision criteria")} heads={["Alternative","Eligibility","Worst regret","Worst case","Best case","Equal-weight","Weighted"]} rows={a.criteria.map(r=>[r.name,r.eligible?"Eligible":"Ineligible",shown(r.minimaxRegret),shown(r.maximin),shown(r.maximax),shown(r.laplace),shown(r.weighted)])}/>
    <h3>{tr.t("Regret matrix")}</h3><p>{tr.t("Regret is the objective gap to the best feasible choice under the same condition. Zero means tied for best. An alternative must be feasible in every condition to qualify for an overall recommendation.")}</p><Table caption={tr.t("Regret versus the best feasible alternative in each condition")} heads={["Alternative",...a.worlds.map(w=>w.name)]} rows={p.alternatives.map(alt=>[alt.name,...a.worlds.map(w=>{const r=w.rows.find(r=>r.name===alt.name);return !r?"Unavailable":r.feasible?shown(r.regret):"Infeasible";})])}/>
    {world&&<><label>{tr.t("Inspect condition")}<select value={world.name} onChange={event=>setWorld(event.target.value)}>{a.worlds.map(w=><option key={w.name} value={w.name}>{w.name}</option>)}</select></label>
      <p>{tr.t("Best feasible objective:")} {tr.ui(shown(world.best))} {tr.t("· Winners:")} {world.winners.join(", ")||tr.t("None")}</p>
      <Table caption={tr.t("Outcomes by alternative")} heads={["Alternative","Feasibility","Objective change vs baseline",...metricKeys.map(k=>metrics[k])]} rows={world.rows.map(r=>{
        const base=world.rows[0],before=base?.metrics[p.objective],value=r.metrics[p.objective];
        return [r.name,r.feasible?"Feasible":r.reasons.join("; ")||"Infeasible",base?.feasible&&r.feasible&&before!=null&&value!=null?new Decimal(value).minus(before).toFixed():"Unavailable",...metricKeys.map(k=>shown(r.metrics[k]))];})}/>
      <Frontier world={world} axes={p.pareto??[]}/><p>{tr.t("Non-dominated feasible alternatives:")} {world.frontier.join(", ")||tr.t("None")}{tr.t(". Only the supplied alternatives were compared.")}</p>
      {world.paretoMissing.map(r=><p key={r.name}>{tr.t("Excluded from the Pareto comparison:")} {r.name} {tr.t("· missing")} {r.metrics.map(k=>tr.ui(metrics[k])).join(", ")}.</p>)}</>}
    <details><summary>{tr.t("Risk, distributions and threshold crossings")}</summary><p>{tr.t("Percentages describe saved trial frequencies under the supplied assumptions, not statistical confidence. Average fulfillment period is a volume-weighted timing proxy, not order-to-delivery latency.")}</p>{a.risk.map(r=><div key={r.run}><h3>{r.name}</h3><p>{tr.ui(r.note)}</p>
      <p>{tr.t("Trials:")} {tr.ui(r.trials)} {tr.t("· Seed:")} {tr.ui(r.seed??"Unavailable")} {tr.t("· Loss:")} {tr.ui(shown(r.lossPercent))}{r.lossPercent!=null&&"%"} {tr.t("· Reserve shortfall:")} {tr.ui(shown(r.shortfallPercent))}{r.shortfallPercent!=null&&"%"}</p>
      {r.thresholds.length>0&&<Table caption={tr.t("Threshold frequency")} heads={["Metric","Threshold","Hits","Percent"]} rows={r.thresholds.map(t=>[metrics[t.metric],`${t.op} ${t.value}`,shown(t.hits),shown(t.percent)])}/>}
      {r.distributions.length>0&&<Table caption={tr.t("Saved distributions")} heads={["Metric","Samples","P05","Median","P95","Tail mean"]} rows={r.distributions.map(d=>[metrics[d.metric],d.samples,shown(d.p05),shown(d.p50),shown(d.p95),shown(d.tailMean)])}/>}
      {r.distributions.filter(d=>d.histogram.length).map(d=><details key={d.metric}><summary>{tr.ui(metrics[d.metric])} {tr.t("histogram")}</summary><figure className="dw-chart"><figcaption>{tr.t("Saved trial counts by interval")}</figcaption><div className="dw-histogram" dir="ltr" role="img" aria-label={tr.ui(metrics[d.metric])+" "+tr.t("histogram; interval counts in the following table")}>{d.histogram.map((h,i)=><span key={i} style={{height:`${h.count/Math.max(1,...d.histogram.map(bin=>bin.count))*100}%`}} title={tr.format(h.from)+" "+tr.t("to")+" "+tr.format(h.to)+": "+tr.ui(h.count+" trials")}/>)}</div></figure><Table caption={tr.t("Trial counts by interval")} heads={["From","To","Trial count"]} rows={d.histogram.map(h=>[h.from,h.to,h.count])}/></details>)}
    </div>)}</details>
    <details><summary>{tr.t("Sensitivity and scenario interactions")}</summary><Tornado rows={a.sensitivity.tornado}/>
      {a.sensitivity.scenarios.map((s,i)=><details key={i}><summary>{tr.t("Driver combination")} {tr.format(i+1)}: {Object.entries(s.overrides).map(([k,v])=>`${tr.ui(labels[k as Driver])} = ${tr.format(v)}`).join("; ")}</summary>
        <p>{tr.t("Winners:")} {s.winners.join(", ")||tr.t("None")} {tr.t("· Ranking reversals:")} {s.reversals.join(", ")||tr.t("None")}</p>
        <Table caption={tr.t("Joint driver outcomes")} heads={["Alternative","Objective","Interaction vs additive","Feasibility"]} rows={s.rows.map(r=>[r.name,shown(r.metrics[p.objective]),shown(s.interactions[r.name]),r.feasible?"Feasible":r.reasons.join("; ")])}/></details>)}
    </details><details><summary>{tr.t("Recovery analysis")}</summary>{!a.recovery.length&&<p>{tr.t("No recovery actions evaluated.")}</p>}{a.recovery.map((r,i)=><div key={i}><h3>{r.condition}</h3><p>{tr.t("Original:")} {r.original.join(", ")||tr.t("No winner")} {tr.t("· After recovery:")} {r.rows.filter(row=>r.winners.includes(row.name)).map(row=>`${row.alternative} · ${row.action}`).join(", ")||tr.t("No winner")}</p>
      <Table caption={tr.t("Recovery choices")} heads={["Alternative","Action","Objective","Change","Feasibility"]} rows={r.rows.map(row=>[row.alternative,row.action,shown(row.metrics[p.objective]),shown(row.delta),row.feasible?"Feasible":row.reasons.join("; ")])}/></div>)}</details>
  </section>;
}

function FundingEditor({org,run,value,change}:{org:string;run:string;value:Draft["funding"];change:(v:Draft["funding"])=>void}) {
  const tr = useText();
  type Choice={code:string;name:string;currency:string;drawn:string;maturity:string};
  const [reply,setReply]=useState<{run:string;choices:Choice[];error?:string}>();
  const enabled=!!value;
  useEffect(()=>{
    if(!run || !enabled) return;
    const controller=new AbortController();
    void fetch(`/api/decision?fundingRun=${encodeURIComponent(run)}`,{headers:{"x-workspace":org},cache:"no-store",signal:controller.signal})
      .then(async r=>{const data=await r.json();if(!r.ok) throw new Error(data.error||"Unable to read frozen facilities.");return data.facilities as Choice[];})
      .then(choices=>{if(!controller.signal.aborted)setReply({run,choices});}).catch(e=>{if(!controller.signal.aborted)setReply({run,choices:[],error:e.message});});
    return ()=>controller.abort();
  },[org,run,enabled]);
  const choices=reply?.run===run?reply.choices:[];
  return <section className="dw-panel"><h2>{tr.t("Financing vs. self-funding")}</h2><label><LocalInput type="checkbox" checked={!!value} onChange={e=>change(e.target.checked?{facility:"",discountRate:""}:undefined)}/> {tr.t("Compare a frozen financing facility")}</label>
    {value&&<><p>{tr.t("Compare each run with and without the selected draw and its payments. Purchases and other business activity stay identical. The run must cover the full draw and repayment schedule.")}</p>
      <label>{tr.t("Frozen baseline facility")}<select value={value.facility} onChange={e=>change({...value,facility:e.target.value})}><option value="">{tr.t("Choose a drawn facility")}</option>{choices.map(o=><option value={o.code} key={o.code}>{o.code} · {o.name} · {o.currency} · {tr.format(o.drawn)} – {tr.format(o.maturity)}</option>)}</select></label>
      {!run?<p>{tr.t("Select a completed baseline above.")}</p>:reply?.run!==run?<p>{tr.t("Loading frozen facilities…")}</p>:reply.error?<p role="alert">{tr.error(reply.error)}</p>:!choices.length&&<p>{tr.t("No drawn factual facility in this snapshot and currency.")}</p>}
      <label>{tr.t("Annual opportunity rate (%)")}<LocalInput inputMode="decimal" maxLength={8} value={value.discountRate} onChange={e=>change({...value,discountRate:e.target.value})}/></label></>}
  </section>;
}

function Evidence({e}:{e:DecisionEvidence}) {
  const tr = useText();
  return <section className="dw-panel"><div className="dw-kicker">{tr.t("Evidence / audit trail")}</div><h2>{tr.t("Decision evidence")}</h2>
    <p>{tr.t("Calculated")} <bdi>{tr.format(e.calculated)}</bdi> {tr.t("· Engine")} <bdi>{e.engine}</bdi> {tr.t("· Actor")} <bdi>{e.actor}</bdi></p>
    <Table caption={tr.t("Pinned simulation inputs")} heads={["Alternative","Run","Snapshot digest","Input digest","Engine","Seed","Horizon"]} rows={e.sources.map(s=>[s.name,s.run,s.snapshotDigest,s.inputDigest,s.engine,s.seed,`${s.scope.from} – ${s.scope.to}`])}/>
    <Observation title={tr.t("Historical context at calculation")} data={e.actuals}/>
    {e.funding&&<><h3>{tr.t("Funding comparison ·")} {e.funding.facility.values.code}</h3><p>{e.funding.facility.values.currency} {tr.t("· actual draw")} {tr.format(e.funding.facility.values.drawn)} {tr.t("· maturity")} {tr.format(e.funding.facility.values.maturity)} {tr.t("· annual opportunity rate")} {tr.ui(e.funding.discountRate)}%.</p>
      <Table caption={tr.t("Same activity with and without the facility")} heads={["Run","Preferred funding","Interest","Fees","Financing cost","Financing PV advantage","Minimum financed cash","Minimum self-funded cash","First financed / self reserve breach"]} rows={e.funding.scenarios.map(s=>[s.name,s.preferred,s.interest,s.fees,s.financingCost,s.financingPVAdvantage,s.financed.minimum,s.self.minimum,`${s.financed.firstReserveBreach??"None"} / ${s.self.firstReserveBreach??"None"}`])}/>
      <details><summary>{tr.t("Frozen facility terms, payments and daily balances")}</summary><Facts value={e.funding}/></details></>}
    {e.economicResults&&<details><summary>{tr.t("Economics results in this evaluation")}</summary><Facts value={e.economicResults}/></details>}
    <details><summary>{tr.t("Full evidence bundle and assumptions")}</summary><pre dir="ltr">{JSON.stringify(e,null,2)}</pre></details>
  </section>;
}
function Comparison({current,other}:{current:DecisionEvidence;other:Reply}) {
  const tr = useText();
  const prev=other.evidence;
  const names=(e:DecisionEvidence)=>e.analysis.recommended.join(", ")||tr.ui("No recommendation");
  const inputs=(e:DecisionEvidence)=>e.sources.map(s=>`${s.name} (${s.run.slice(0,8)})`).join(", ");
  return <div><h3>{tr.t("Revision comparison")}</h3><p>{tr.t("Side-by-side evidence. Payoffs can only be compared when objective, scope, units and horizon match.")}</p>
    <Table caption={tr.ui(`Current analysis vs ${prev.spec.title} · v${other.version}`)} heads={["Field","Current analysis",`${prev.spec.title} · v${other.version}`]} rows={[
      ["Calculated",current.calculated,prev.calculated],["Criterion",criteria[current.spec.criterion],criteria[prev.spec.criterion]],
      ["Objective",metrics[current.spec.objective],metrics[prev.spec.objective]],["Objective direction",current.analysis.directions[current.spec.objective],prev.analysis.directions[prev.spec.objective]],
      ["Currency",current.analysis.currency,prev.analysis.currency],["Alternatives",inputs(current),inputs(prev)],
      ["Conditions",current.analysis.worlds.map(w=>w.name).join(", "),prev.analysis.worlds.map(w=>w.name).join(", ")],
      ["Best base payoff",shown(current.analysis.worlds[0]?.best),shown(prev.analysis.worlds[0]?.best)],
      ["Recommended",names(current),names(prev)],["Selected",current.selected??tr.t("Not selected"),prev.selected??tr.t("Not selected")],
      ["Rationale",current.rationale||tr.t("None"),prev.rationale||tr.t("None")]]}/></div>;
}
async function request(org:string,suffix:string,body?:object):Promise<Reply>{
  const res=await fetch(`/api/decision${suffix}`,{method:body?"POST":"GET",cache:"no-store",headers:{"x-workspace":org,...(body?{"content-type":"application/json"}:{})},body:body?JSON.stringify(body):undefined});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data?.evidence) throw new Error(typeof data?.error==="string"?data.error:`Decision request failed (${res.status}).`);
  return data;
}
type Lineage={records:{kind:string;code:string;version:number;batch:string|null;sourceRow:number|null}[];total:number;offset:number};
export function DecisionWorkspace({org,runs,history,editable}:Props) {
  const tr = useText();
  const [p,setP]=useState<Draft>(()=>initial(runs));
  const [categoryDefault,setCategoryDefault]=useState(true);
  const [econ,setEcon]=useState("");
  const [metric,setMetric]=useState<DecisionEvidence["metric"]>("revenue");
  const [result,setResult]=useState<Reply>();
  const [active,setActive]=useState<Pick<Revision,"id"|"version">>();
  const [versions,setVersions]=useState(history);
  const [target,setTarget]=useState(history[0]?revisionKey(history[0]):"");
  const [compare,setCompare]=useState<Reply>();
  const [lineage,setLineage]=useState<{key:string;data:Lineage}>();
  const [selected,setSelected]=useState("");const [rationale,setRationale]=useState("");
  const [busy,setBusy]=useState("");const [error,setError]=useState("");const [notice,setNotice]=useState("");
  const [observed,setObserved]=useState<Observed>();const [replay,setReplay]=useState<boolean>();
  const [screen,setScreen]=useState<"build"|"review"|"history">("build");
  function invalidate(){setResult(undefined);setCompare(undefined);setObserved(undefined);setReplay(undefined);setError("");setNotice("");}
  function reset(){invalidate();setActive(undefined);setCategoryDefault(true);setP(initial(runs));setMetric("revenue");setEcon("");setSelected("");setRationale("");setScreen("build");}
  async function run(label:string,fn:()=>Promise<void>){setBusy(label);setError("");setNotice("");try{await fn();}catch(err){setError(err instanceof Error?err.message:"Request failed. Please try again.");}finally{setBusy("");}}
  function submit(save=false){void run(save?"Saving revision…":"Evaluating decision…",async()=>{
    if(!p.title.trim())throw new Error("Enter a decision title.");
    if(p.alternatives.some(a=>!a.name.trim()||!a.run))throw new Error("Give each alternative a name and choose its finished run.");
    let economics:unknown=null;
    if(econ.trim())try{economics=JSON.parse(econ);}catch{throw new Error("Check the calculator inputs before evaluating.");}
    const data=await request(org,"",{action:save?"save":"evaluate",spec:p,economics,metric,...(save?{selected,rationale,review:result?.review,...(active?{id:active.id,expectedVersion:active.version}:{})}:{})});
    setResult(data);setP(data.evidence.spec);setCompare(undefined);setObserved(undefined);setReplay(undefined);setScreen("review");
    if(save&&data.id&&data.version){const rev={id:data.id,version:data.version,title:data.evidence.spec.title,created:data.evidence.calculated};setActive(rev);setTarget(revisionKey(rev));setVersions(v=>[rev,...v.filter(r=>revisionKey(r)!==revisionKey(rev))]);tr.notify("Changes saved.");setNotice(`Saved revision ${data.version}.`);}
    else setNotice("Evaluation ready. Review the results before saving.");
  });}
  function load(mode:"open"|"compare"|"observed"|"replay",choice=target) {
    const v=mode==="open"||mode==="compare"?versions.find(r=>revisionKey(r)===choice):active;
    if(!v)return;
    void run(mode==="replay"?"Replaying pinned calculations…":"Loading decision evidence…",async()=>{
      const params=new URLSearchParams({id:v.id,version:String(v.version)});if(mode==="observed"||mode==="replay")params.set(mode,"1");
      const data=await request(org,`?${params}`);
      if(mode==="compare"){setCompare(data);return;}if(mode==="observed"){setObserved(data.observed);return;}if(mode==="replay"){setReplay(data.replayed);return;}
      const e=data.evidence;setResult(data);setActive(v);setCategoryDefault(false);setTarget(revisionKey(v));setP(e.spec);setEcon(e.economics?JSON.stringify(e.economics):"");setMetric(e.metric);
      setSelected(e.selected??"");setRationale(e.rationale);setCompare(undefined);setObserved(undefined);setReplay(undefined);setScreen("review");setNotice(`Opened revision ${v.version}.`);
    });
  }
  function loadLineage(offset:number){
    const v=versions.find(r=>revisionKey(r)===target);if(!v)return;
    void run("Loading source lineage…",async()=>{
      const params=new URLSearchParams({id:v.id,version:String(v.version),lineage:"1",offset:String(offset)});
      const response=await fetch(`/api/decision?${params}`,{cache:"no-store",headers:{"x-workspace":org}});
      const data=await response.json().catch(()=>null);
      if(!response.ok||!Array.isArray(data?.records)) throw new Error(data?.error||"Unable to load frozen source records.");
      setLineage({key:revisionKey(v),data});
    });
  }
  const saved=!!result?.id;
  return <div className="dw" aria-busy={!!busy}>
    <Link href="/" className="back"><ArrowLeft size={16}/>{tr.t("Back to overview")}</Link>
    <div className="dw-heading"><div><div className="dw-kicker">{tr.t("Decision workspace")}</div><h1>{tr.t("Risk & Decision Analysis")}</h1><p>{tr.t("Compare alternatives against the same conditions and keep the evidence behind your choice.")}</p></div><button disabled={!!busy} onClick={reset}><Plus size={16}/>{tr.t("New decision")}</button></div>
    <div className="dw-tabs" aria-label={tr.t("Workspace views")}>{([['build','Decision setup'],['review','Analysis & selection'],['history','Version history']] as const).map(([key,title])=><button key={key} aria-pressed={key===screen} disabled={!!busy} onClick={()=>{setScreen(key);setError("");}}>{tr.ui(title)}</button>)}</div>
    {!editable&&<p className="dw-note">{tr.t("Read-only access. Evaluate alternatives or inspect a saved revision; changes cannot be saved.")}</p>}
    <p role="status" className="dw-status">{tr.ui(busy||notice)}</p>
    {error&&<div role="alert" className="dw-error">{tr.error(error)} <button onClick={()=>setError("")}>{tr.t("Dismiss")}</button></div>}
    <fieldset className="dw-body" disabled={!!busy}>
      {screen==="build"&&<>{versions.length>0&&<div className="dw-strip"><div><small>{tr.t("Most recent revision")}</small><br/><strong>{versions[0].title}</strong> {tr.t("· v")}{tr.ui(versions[0].version)}</div><button onClick={()=>load("open",revisionKey(versions[0]))}>{tr.t("Review latest revision")}</button></div>}
        <SpecEditor p={p} runs={runs} categoryDefault={categoryDefault} change={v=>{if(v.category!==p.category)setCategoryDefault(false);setP(v.funding && v.alternatives[0].run!==p.alternatives[0].run?{...v,funding:{...v.funding,facility:""}}:v);invalidate();if(!v.alternatives.some(a=>a.name===selected))setSelected("");}}/>
        <FundingEditor org={org} run={p.alternatives[0].run} value={p.funding} change={funding=>{setP({...p,funding});invalidate();}}/>
        <section className="dw-panel"><div className="dw-kicker">{tr.t("03 / Optional")}</div><h2>{tr.t("Decision economics")}</h2><p>{tr.t("Explore a calculator on its own or include its assumptions in the decision evidence.")}</p><EconomicsEditor standalone={false} value={econ} onChange={v=>{setEcon(v);invalidate();}}/></section>
        <section className="dw-panel"><h2>{tr.t("Evaluate inputs")}</h2><label>{tr.t("Historical and observed metric")}<select value={metric} onChange={e=>{setMetric(e.target.value as typeof metric);invalidate();}}>{Object.entries(observedMetrics).map(([k,v])=><option key={k} value={k}>{tr.ui(v)}</option>)}</select></label>
          <p>{tr.t("Evaluation captures historical context separately from modeled payoffs. Nothing is saved until you review the result.")}</p><button aria-busy={!!busy} className="dw-primary" onClick={()=>submit()}>{tr.t("Evaluate decision")}</button></section></>}
      {screen==="review"&&(!result?<section className="dw-panel"><h2>{tr.t("No current evaluation")}</h2><p>{tr.t("Evaluate the current inputs or open a saved revision to see results.")}</p><button onClick={()=>setScreen("build")}>{tr.t("Return to decision setup")}</button></section>:<>
        <div className="dw-strip"><strong>{result.evidence.spec.title}</strong><span>{saved?tr.ui(`Saved revision ${result.version}`):active?tr.ui(`Draft based on v${active.version}`):tr.t("Unsaved evaluation")}</span><button onClick={()=>setScreen("build")}>{tr.t("Edit inputs")}</button></div>
        <Analysis e={result.evidence}/>
        <section className="dw-panel"><h2>{tr.t("Selection and rationale")}</h2><p>{tr.t("Record a human choice or save the evaluation without selecting an alternative.")}</p>
          <div className="dw-grid"><label>{tr.t("Selected alternative")}<select value={selected} disabled={!editable} onChange={e=>setSelected(e.target.value)}><option value="">{tr.t("No selection")}</option>{p.alternatives.map(a=><option key={a.run} value={a.name}>{a.name}</option>)}</select></label>
          <label>{tr.t("Selection rationale")}<textarea dir="auto" value={rationale} disabled={!editable} maxLength={3000} onChange={e=>setRationale(e.target.value)} placeholder={tr.t("Why is this choice appropriate? Note trade-offs and limitations.")}/></label></div>
          {editable&&<button aria-busy={!!busy} className="dw-primary" disabled={!!selected&&!rationale.trim()} onClick={()=>submit(true)}>{active?tr.t("Save new revision"):tr.t("Save decision")}</button>}
          {selected&&!rationale.trim()&&<p>{tr.t("Enter a rationale before saving your selection.")}</p>}</section>
        <Evidence e={result.evidence}/>
        {saved&&<section className="dw-panel"><h2>{tr.t("Verify saved revision")}</h2><p>{tr.t("Replay the calculation against pinned inputs or compare the saved selection with later observations. Neither action changes the revision.")}</p>
          <div className="dw-actions"><button onClick={()=>load("replay")}>{tr.t("Replay calculation")}</button><button disabled={!result.evidence.selected} onClick={()=>load("observed")}>{tr.t("Check observed outcome")}</button></div>
          {!result.evidence.selected&&<p>{tr.t("Save a selection to check observed outcomes.")}</p>}{replay!==undefined&&<p role="status">{replay?tr.t("Replay matched the saved calculation."):tr.t("Replay did not match the saved calculation.")}</p>}{observed&&<Observation title={tr.ui(`Observed outcome · ${result.evidence.selected}`)} data={observed}/>}</section>}</>)}
      {screen==="history"&&<section className="dw-panel"><div className="dw-kicker">{tr.t("Revision library")}</div><h2>{tr.t("Version history")}</h2><p>{tr.t("Open an immutable revision, or compare one with the current evaluation.")}</p>
        {!versions.length?<p>{tr.t("No saved decisions in this workspace yet.")}</p>:<><label>{tr.t("Saved revision")}<select value={target} onChange={e=>{setTarget(e.target.value);setCompare(undefined);}}>{versions.map(v=><option key={revisionKey(v)} value={revisionKey(v)}>{v.title} {tr.t("· v")}{tr.ui(v.version)} · {tr.format(v.created)}</option>)}</select></label>
        <div className="dw-actions"><button onClick={()=>load("open")}>{tr.t("Open revision")}</button><button disabled={!result||`${result.id}:${result.version}`===target} onClick={()=>load("compare")}>{tr.t("Compare with current analysis")}</button><button onClick={()=>loadLineage(0)}>{tr.t("View source lineage")}</button></div>{!result&&<p>{tr.t("Open or evaluate a decision first to enable comparison.")}</p>}</>}
        {lineage?.key===target&&<div><h3>{tr.t("Frozen source records")}</h3><p>{tr.t("Common baseline snapshot ·")} {tr.ui(lineage.data.total)} {tr.t("records")}</p><Table caption={tr.t("Source lineage for the selected revision")} heads={["Kind","Record code","Version","Import batch","Source row"]} rows={lineage.data.records.map(r=>[r.kind,r.code,r.version,r.batch??"Not imported",r.sourceRow??"Not imported"])}/>
          <div className="dw-actions"><button disabled={lineage.data.offset<=0} onClick={()=>loadLineage(Math.max(0,lineage.data.offset-50))}>{tr.t("Previous 50")}</button><span>{lineage.data.total?tr.ui(`${lineage.data.offset+1}–${Math.min(lineage.data.offset+50,lineage.data.total)} of ${lineage.data.total}`):tr.t("No records")}</span><button disabled={lineage.data.offset+50>=lineage.data.total} onClick={()=>loadLineage(lineage.data.offset+50)}>{tr.t("Next 50")}</button></div></div>}
        {compare&&result&&<Comparison current={result.evidence} other={compare}/>}</section>}
    </fieldset>
  </div>;
}
