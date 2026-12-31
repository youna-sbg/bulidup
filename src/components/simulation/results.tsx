import { useText } from "@/i18n/provider";
import { useState } from "react";
import type { Evidence, Job, Library, Version } from "@/modules/sim/application/contracts";
import type { Period, Result, Stats } from "@/modules/sim/domain/v1/types";
import { compatible, difference, type Comparable } from "@/modules/sim/domain/compare";

const metrics = {
  cash:"Closing cash", minimum:"Cash low", inflow:"Cash in", outflow:"Cash out",
  revenue:"Revenue", cogs:"Cost of goods",gross:"Gross profit",variable:"Variable costs",fixed:"Fixed costs",
  payroll:"Payroll",operating:"Operating profit",purchases:"Purchases",receivable:"Receivables",payable:"Payables",
  workingCapital:"Working capital",demand:"Demand",volume:"Sold",lost:"Unfilled",inventory:"Closing inventory",
  capacity:"Capacity",utilization:"Utilization %",staff:"Staff",
};
type Metric=keyof typeof metrics;
const keys=Object.keys(metrics) as Metric[];
function Trend({periods}:{periods:Period[]}) {
  const tr = useText();
  const [key,select]=useState<Metric>("cash");
  const values=periods.map(r=>r[key]);
  const numbers=values.map(Number);
  const min=Math.min(0,...numbers),max=Math.max(0,...numbers);
  const y=(n:number)=>144-(n-min)/(max-min||1)*132;
  const x=(i:number)=>periods.length===1?320:12+i*616/(periods.length-1);
  return <>
    <div className="sim-bar"><h3>{tr.t("Period trends")}</h3>
      <select aria-label={tr.t("Chart metric")} value={key} onChange={e=>select(e.target.value as Metric)}>
        {keys.map(k=><option key={k} value={k}>{tr.ui(metrics[k])}</option>)}
      </select>
    </div>
    {values.includes(null)?<p>{tr.t("Some values are unavailable. See the table for each period.")}</p>:
    <figure className="sim-plot">
      <figcaption>{tr.ui(metrics[key])} · {tr.ui(values[0])} → {tr.ui(values.at(-1))}</figcaption>
      <svg viewBox="0 0 640 160" role="img" aria-label={tr.ui(metrics[key])+" "+tr.t("by period")}>
        {[12,56,100,144].map(v=><path key={v} d={"M12 "+v+" H628"} stroke="#dbe4f3"/>)}
        <path d={"M12 "+y(0)+" H628"} stroke="#8a9fbd" strokeDasharray="4 4"/>
        <polyline fill="none" stroke="#2556dd" strokeWidth={3} points={numbers.map((n,i)=>x(i)+","+y(n)).join(" ")}/>
        {numbers.map((n,i)=><circle key={i} cx={x(i)} cy={y(n)} r={periods.length>36?2:4} fill="#2556dd">
          <title>{tr.format(periods[i].start+" · "+values[i])}</title></circle>)}
      </svg>
      <div className="sim-bar"><span>{tr.format(periods[0].start)}</span><span>{tr.format(periods.at(-1)!.end)}</span></div>
    </figure>}
    <div className="sim-scroll"><table><thead><tr><th>{tr.t("Through")}</th>{keys.map(k=><th key={k}>{tr.ui(metrics[k])}</th>)}</tr></thead>
      <tbody>{periods.map(p=><tr key={p.start} className={p.pressure?"risk":""}><th>{tr.format(p.end)}{p.pressure?tr.t("· low"):""}</th>
        {keys.map(k=><td key={k}>{tr.ui(p[k]??"—")}</td>)}</tr>)}</tbody></table></div>
  </>;
}

function Distribution({stats}:{stats:Stats}) {
  const tr = useText();
  const values=stats.samples.map(Number);
  const lo=Math.min(...values),hi=Math.max(...values);
  const counts=Array<number>(hi===lo?1:12).fill(0);
  for(const n of values) counts[Math.min(counts.length-1,Math.floor((n-lo)/(hi-lo||1)*counts.length))]++;
  return <figure className="sim-plot">
    <figcaption>{tr.t("Trial counts · minimum")} {tr.ui(lo)} {tr.t("· maximum")} {tr.ui(hi)}</figcaption>
    <div className="sim-histogram">{counts.map((count,i)=><div key={i} title={tr.ui(count+" trials")} style={{height:(count/Math.max(...counts)*100)+"%"}}>{tr.ui(count)}</div>)}</div>
  </figure>;
}

function Outcomes({stats}:{stats:NonNullable<Result["uncertainty"]>}) {
  const tr = useText();
  const [key,set]=useState<"cash"|"minimum"|"operating"|"revenue">("cash");
  return <section><h3>{tr.t("Monte Carlo ·")} {tr.ui(stats.trials)} {tr.t("trials")}</h3>
    <p>{tr.ui(stats.breachPercent)}{tr.t("% of trials fell below the cash reserve. These results depend on the supplied distributions.")}</p>
    <div className="sim-scroll"><table><thead><tr><th>{tr.t("Outcome")}</th><th>{tr.t("Mean")}</th><th>{tr.t("P05")}</th><th>{tr.t("Median")}</th><th>{tr.t("P95")}</th></tr></thead>
      <tbody>{(["cash","minimum","operating","revenue"] as const).map(k=><tr key={k}>
        <th><button aria-pressed={key===k} onClick={()=>set(k)}>{tr.ui(metrics[k])}</button></th>
        <td>{tr.ui(stats[k].mean)}</td><td>{tr.ui(stats[k].p05)}</td><td>{tr.ui(stats[k].median)}</td><td>{tr.ui(stats[k].p95)}</td></tr>)}</tbody>
    </table></div>
    <h4>{tr.ui(metrics[key])} {tr.t("distribution")}</h4><Distribution stats={stats[key]}/>
  </section>;
}

export function Results({job,evidence}:{job:Job;evidence:Evidence}) {
  const tr = useText();
  const {result:r,plan}=evidence;
  return <section className="sim-panel">
    <h2>{plan.name} · {tr.ui(job.status)}</h2>
    <p>{tr.format(plan.start)} · {tr.ui(plan.periods)} × {tr.ui(plan.frequency)} · {plan.currency} · {plan.item}</p>
    {job.error && <p role="alert">{tr.error(job.error)}</p>}
    {r && <>
      {r.gaps.length>0 && <div className="sim-warning"><strong>{tr.t("Incomplete · partial figures only")}</strong>
        {r.gaps.map(g=><div key={g}>{tr.error(g)}</div>)}</div>}
      <h3>{tr.t("Deterministic projection")}</h3>
      <div className="sim-cards">{(["revenue","operating","cash","minimum"] as const).map(k=>
        <div key={k}>{tr.ui(metrics[k])}<strong>{tr.ui(r.summary[k]??"Unknown")}</strong></div>)}</div>
      <Trend periods={r.periods}/>
      <h3>{tr.t("Commitment calendar")}</h3>
      <p>{tr.t("Cash reserve")} {tr.ui(plan.reserve)} · {r.summary.pressure===null?tr.t("Opening cash missing"):r.summary.pressure?tr.t("Reserve breached during")+" "+r.periods.filter(p=>p.pressure).map(p=>tr.format(p.start)).join(", "):tr.t("No modeled breach")}</p>
      {!r.events.length?<p>{tr.t("No dated cash events.")}</p>:<div className="sim-scroll"><table>
        <thead><tr><th>{tr.t("Due")}</th><th>{tr.t("Category")}</th><th>{tr.t("Source")}</th><th>{tr.t("In")}</th><th>{tr.t("Out")}</th></tr></thead>
        <tbody>{r.events.map((e,i)=><tr key={i}><td>{tr.format(e.date)}</td><td>{tr.ui(e.category)}</td><td>{e.source}</td>
          <td>{e.flow==="in"?tr.ui(e.amount):""}</td><td>{e.flow==="out"?tr.ui(e.amount):""}</td></tr>)}</tbody></table></div>}
      {r.uncertainty && <Outcomes stats={r.uncertainty}/>}
    </>}
    <details><summary>{tr.t("Run details and saved inputs")}</summary>
      <p>{tr.t("Run")} {job.id} {tr.t("· Actor")} {job.actor} {tr.t("· Replay of")} {job.replay??"—"}</p>
      <p>{job.engine} · {job.runtime} {tr.t("· Started")} {tr.format(job.started)} {tr.t("· Finished")} {tr.format(job.finished)}</p>
      <p>{tr.t("Input digest")} {job.digest}</p><p>{tr.t("Snapshot")} {evidence.snapshotDigest} · {tr.format(evidence.captured)}</p>
      <h4>{tr.t("Scenario assumptions")}</h4><pre>{JSON.stringify(plan,null,2)}</pre>
      <h4>{tr.t("Frozen facts ·")} {tr.format(evidence.facts.length)}</h4><pre>{JSON.stringify(evidence.facts,null,2)}</pre>
    </details>
  </section>;
}

export function Comparison({library,selected}:{library:Library;selected:Version}) {
  const tr = useText();
  const root=selected.baseline??selected.id;
  const entries=library.versions.flatMap(version=>{
    const job=library.jobs.find(j=>j.revision===version.id && j.status==="complete");
    if(!job?.summary) return [];
    const data:Comparable={baseline:version.baseline??version.id,snapshot:version.snapshot,engine:job.engine,
      plan:version.plan,summary:job.summary};
    return [{version,data}];
  });
  const base=entries.find(e=>e.version.id===root);
  if(!base) return <p>{tr.t("Run the pinned baseline to enable comparison.")}</p>;
  const matches=entries.filter(e=>compatible(base.data,e.data));
  return <section className="sim-panel"><h2>{tr.t("Against")} {base.version.plan.name} {tr.t("· v")}{tr.ui(base.version.number)}</h2>
    <p>{tr.t("Latest complete reference paths with the same snapshot, baseline, item, currency, opening cash and time grid. Deltas in")} {base.data.plan.currency}.</p>
    <div className="sim-scroll"><table><thead><tr><th>{tr.t("Version")}</th><th>{tr.t("Revenue Δ")}</th><th>{tr.t("Operating Δ")}</th><th>{tr.t("Cash Δ")}</th><th>{tr.t("Low Δ")}</th></tr></thead>
      <tbody>{matches.map(({version,data})=>{
        const d=difference(base.data,data);
        return <tr key={version.id}><th>{version.plan.name} {tr.t("· v")}{tr.ui(version.number)}</th><td>{tr.ui(d.revenue)}</td><td>{tr.ui(d.operating)}</td><td>{tr.ui(d.cash)}</td><td>{tr.ui(d.minimum)}</td></tr>;
      })}</tbody></table></div>
  </section>;
}
