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
  const [key,select]=useState<Metric>("cash");
  const values=periods.map(r=>r[key]);
  const numbers=values.map(Number);
  const min=Math.min(0,...numbers),max=Math.max(0,...numbers);
  const y=(n:number)=>144-(n-min)/(max-min||1)*132;
  const x=(i:number)=>periods.length===1?320:12+i*616/(periods.length-1);
  return <>
    <div className="sim-bar"><h3>Period trends</h3>
      <select aria-label="Chart metric" value={key} onChange={e=>select(e.target.value as Metric)}>
        {keys.map(k=><option key={k} value={k}>{metrics[k]}</option>)}
      </select>
    </div>
    {values.includes(null)?<p>Some values are unavailable. See the table for each period.</p>:
    <figure className="sim-plot">
      <figcaption>{metrics[key]} · {values[0]} → {values.at(-1)}</figcaption>
      <svg viewBox="0 0 640 160" role="img" aria-label={metrics[key]+" by period"}>
        {[12,56,100,144].map(v=><path key={v} d={"M12 "+v+" H628"} stroke="#dbe4f3"/>)}
        <path d={"M12 "+y(0)+" H628"} stroke="#8a9fbd" strokeDasharray="4 4"/>
        <polyline fill="none" stroke="#2556dd" strokeWidth={3} points={numbers.map((n,i)=>x(i)+","+y(n)).join(" ")}/>
        {numbers.map((n,i)=><circle key={i} cx={x(i)} cy={y(n)} r={periods.length>36?2:4} fill="#2556dd">
          <title>{periods[i].start+" · "+values[i]}</title></circle>)}
      </svg>
      <div className="sim-bar"><span>{periods[0].start}</span><span>{periods.at(-1)!.end}</span></div>
    </figure>}
    <div className="sim-scroll"><table><thead><tr><th>Through</th>{keys.map(k=><th key={k}>{metrics[k]}</th>)}</tr></thead>
      <tbody>{periods.map(p=><tr key={p.start} className={p.pressure?"risk":""}><th>{p.end}{p.pressure?" · low":""}</th>
        {keys.map(k=><td key={k}>{p[k]??"—"}</td>)}</tr>)}</tbody></table></div>
  </>;
}

function Distribution({stats}:{stats:Stats}) {
  const values=stats.samples.map(Number);
  const lo=Math.min(...values),hi=Math.max(...values);
  const counts=Array<number>(hi===lo?1:12).fill(0);
  for(const n of values) counts[Math.min(counts.length-1,Math.floor((n-lo)/(hi-lo||1)*counts.length))]++;
  return <figure className="sim-plot">
    <figcaption>Trial counts · minimum {lo} · maximum {hi}</figcaption>
    <div className="sim-histogram">{counts.map((count,i)=><div key={i} title={count+" trials"} style={{height:(count/Math.max(...counts)*100)+"%"}}>{count}</div>)}</div>
  </figure>;
}

function Outcomes({stats}:{stats:NonNullable<Result["uncertainty"]>}) {
  const [key,set]=useState<"cash"|"minimum"|"operating"|"revenue">("cash");
  return <section><h3>Monte Carlo · {stats.trials} trials</h3>
    <p>{stats.breachPercent}% of trials fell below the cash reserve. These results depend on the supplied distributions.</p>
    <div className="sim-scroll"><table><thead><tr><th>Outcome</th><th>Mean</th><th>P05</th><th>Median</th><th>P95</th></tr></thead>
      <tbody>{(["cash","minimum","operating","revenue"] as const).map(k=><tr key={k}>
        <th><button aria-pressed={key===k} onClick={()=>set(k)}>{metrics[k]}</button></th>
        <td>{stats[k].mean}</td><td>{stats[k].p05}</td><td>{stats[k].median}</td><td>{stats[k].p95}</td></tr>)}</tbody>
    </table></div>
    <h4>{metrics[key]} distribution</h4><Distribution stats={stats[key]}/>
  </section>;
}

export function Results({job,evidence}:{job:Job;evidence:Evidence}) {
  const {result:r,plan}=evidence;
  return <section className="sim-panel">
    <h2>{plan.name} · {job.status}</h2>
    <p>{plan.start} · {plan.periods} × {plan.frequency} · {plan.currency} · {plan.item}</p>
    {job.error && <p role="alert">{job.error}</p>}
    {r && <>
      {r.gaps.length>0 && <div className="sim-warning"><strong>Incomplete · partial figures only</strong>
        {r.gaps.map(g=><div key={g}>{g}</div>)}</div>}
      <h3>Deterministic projection</h3>
      <div className="sim-cards">{(["revenue","operating","cash","minimum"] as const).map(k=>
        <div key={k}>{metrics[k]}<strong>{r.summary[k]??"Unknown"}</strong></div>)}</div>
      <Trend periods={r.periods}/>
      <h3>Commitment calendar</h3>
      <p>Cash reserve {plan.reserve} · {r.summary.pressure===null?"Opening cash missing":r.summary.pressure?"Reserve breached during "+r.periods.filter(p=>p.pressure).map(p=>p.start).join(", "):"No modeled breach"}</p>
      {!r.events.length?<p>No dated cash events.</p>:<div className="sim-scroll"><table>
        <thead><tr><th>Due</th><th>Category</th><th>Source</th><th>In</th><th>Out</th></tr></thead>
        <tbody>{r.events.map((e,i)=><tr key={i}><td>{e.date}</td><td>{e.category}</td><td>{e.source}</td>
          <td>{e.flow==="in"?e.amount:""}</td><td>{e.flow==="out"?e.amount:""}</td></tr>)}</tbody></table></div>}
      {r.uncertainty && <Outcomes stats={r.uncertainty}/>}
    </>}
    <details><summary>Run details and saved inputs</summary>
      <p>Run {job.id} · Actor {job.actor} · Replay of {job.replay??"—"}</p>
      <p>{job.engine} · {job.runtime} · Started {job.started} · Finished {job.finished}</p>
      <p>Input digest {job.digest}</p><p>Snapshot {evidence.snapshotDigest} · {evidence.captured}</p>
      <h4>Scenario assumptions</h4><pre>{JSON.stringify(plan,null,2)}</pre>
      <h4>Frozen facts · {evidence.facts.length}</h4><pre>{JSON.stringify(evidence.facts,null,2)}</pre>
    </details>
  </section>;
}

export function Comparison({library,selected}:{library:Library;selected:Version}) {
  const root=selected.baseline??selected.id;
  const entries=library.versions.flatMap(version=>{
    const job=library.jobs.find(j=>j.revision===version.id && j.status==="complete");
    if(!job?.summary) return [];
    const data:Comparable={baseline:version.baseline??version.id,snapshot:version.snapshot,engine:job.engine,
      plan:version.plan,summary:job.summary};
    return [{version,data}];
  });
  const base=entries.find(e=>e.version.id===root);
  if(!base) return <p>Run the pinned baseline to enable comparison.</p>;
  const matches=entries.filter(e=>compatible(base.data,e.data));
  return <section className="sim-panel"><h2>Against {base.version.plan.name} · v{base.version.number}</h2>
    <p>Latest complete reference paths with the same snapshot, baseline, item, currency, opening cash and time grid. Deltas in {base.data.plan.currency}.</p>
    <div className="sim-scroll"><table><thead><tr><th>Version</th><th>Revenue Δ</th><th>Operating Δ</th><th>Cash Δ</th><th>Low Δ</th></tr></thead>
      <tbody>{matches.map(({version,data})=>{
        const d=difference(base.data,data);
        return <tr key={version.id}><th>{version.plan.name} · v{version.number}</th><td>{d.revenue}</td><td>{d.operating}</td><td>{d.cash}</td><td>{d.minimum}</td></tr>;
      })}</tbody></table></div>
  </section>;
}
