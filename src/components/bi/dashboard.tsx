import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { Dashboard } from "@/modules/bi/application/service";
import { forecastFields, forecastKeys } from "@/modules/bi/domain/forecast";
import { change, displayUnit, grains, metricNames, percentMetrics, today, type Filters, type Measure, type Metric, type Period } from "@/modules/bi/domain/report";
import "./dashboard.css";

const groups = {
  "Revenue and profitability": ["revenue", "volume", "salesValue", "direct", "opex", "gross", "grossMargin", "operating", "operatingMargin"],
  "Cash and working capital": ["receipts", "disbursements", "settlement", "cashFlow", "closingCash", "receivable", "overdueAR", "payable", "overdueAP", "workingCapital"],
  "Financing subledger and contractual commitments": ["financingDraws", "principalPaid", "interestPaid", "feesPaid", "outstandingPrincipal", "upcomingDebt", "overdueDebt"],
  "Inventory, demand and purchasing": ["stock", "stockChange", "inventoryValue", "turnover", "demand", "reorder", "excess", "purchaseVolume", "purchases", "purchaseOrders", "fulfilledPurchases", "supplierFill"],
  "Workforce and operations": ["staff", "available", "reserved", "utilization"],
} as const satisfies Record<string, readonly Metric[]>;
const headline: Metric[] = ["revenue", "operating", "closingCash", "receivable", "payable", "inventoryValue"];
const dateRange = (p: Period) => `${p.start} – ${p.end}`;
const shown = (amount: string | null | undefined) => amount === null || amount === undefined ? "Unavailable" : amount;
const reportParams = ({ from, to, grain, currency, cash, run }: Filters) => ({ from, to, grain, currency, ...(cash ? { cash } : {}), ...(run ? { run } : {}) });
const query = (f: Filters, extras: Record<string, string> = {}) => new URLSearchParams({ ...reportParams(f), ...extras }).toString();
const drill = (f: Filters, r: Pick<Measure, "metric" | "unit" | "bucket">, offset = 0, group?: { dimension: string; group: string }) =>
  "/bi?" + query(f, { metric: r.metric, unit: r.unit, bucket: String(r.bucket), offset: String(offset), ...group }) + "#evidence";

function HiddenFilters({ filters }: { filters: Filters }) {
  return Object.entries(reportParams(filters)).filter(([key]) => key !== "run").map(([key, value]) => <input key={key} name={key} type="hidden" value={value}/>);
}

function Chart({ title, points }: { title: string; points: { start: string; amount: string | null }[] }) {
  const numbers = points.flatMap(p => p.amount === null ? [] : [Number(p.amount)]);
  if (!numbers.length) return <p>No factual values available for this series.</p>;
  const min = Math.min(0, ...numbers), max = Math.max(0, ...numbers);
  const x = (i: number) => points.length === 1 ? 320 : 14 + 612 * i / (points.length - 1);
  const y = (amount: number) => 144 - (amount - min) / (max - min || 1) * 130;
  return <figure className="bi-chart" dir="ltr">
    <figcaption>{title}</figcaption>
    <svg viewBox="0 0 640 160" role="img" aria-label={title}>
      <path d={`M14 ${y(0)} H626`} stroke="#95a5bf" strokeDasharray="4 4"/>
      {points.map(({ start, amount }, i) => {
        const prev = points[i - 1]?.amount;
        if (amount === null) return null;
        const height = y(Number(amount));
        return <g key={start}>
          {prev != null && <line x1={x(i - 1)} x2={x(i)} y1={y(Number(prev))} y2={height} stroke="var(--blue)" strokeWidth="2"/>}
          <circle cx={x(i)} cy={height} r={points.length > 60 ? 2 : 4} fill="var(--blue)"><title>{start}: {amount}</title></circle>
        </g>;
      })}
    </svg>
    <div className="bi-bar"><span>{points[0].start}</span><span>{points.at(-1)?.start}</span></div>
  </figure>;
}

function ForecastPanel({ data }: { data: Dashboard }) {
  const { forecast, forecastError, choices, filters } = data;
  return <section className="bi-panel" id="forecast"><h2>Forecasting workspace</h2>
    <p>Forecasts are not historical actuals. Select a published Phase 4 run; BI displays its saved outputs without recalculating them.</p>
    {choices.length > 0 && <form action="/bi#forecast" className="bi-filters">
      <HiddenFilters filters={filters}/>
      <label htmlFor="bi-run">Saved baseline or scenario<select id="bi-run" name="run" defaultValue={filters.run ?? ""} aria-label="Saved baseline or scenario">
        <option value="">Choose a finished run</option>
        {filters.run && !choices.some(r => r.id === filters.run) && <option value={filters.run}>Requested run</option>}
        {choices.map(r => <option key={r.id} value={r.id}>{r.name} · v{r.version} · {r.baseline ? "Baseline" : "Scenario"} · {r.item} · {r.status} · {r.finished}</option>)}
      </select></label><button>View forecast</button>
    </form>}
    {forecastError && <p role="alert">{forecastError}</p>}
    {!forecast && <p>{choices.length ? "Choose a saved run to see its horizon, assumptions and projections. " : "No finished forecast is available. "}
      <Link href="/simulation">Open Simulation Engine</Link> to capture a factual baseline and explicitly enter missing assumptions.</p>}
    {forecast && <SavedForecast forecast={forecast} reportEnd={filters.to} org={data.org}/>}
  </section>;
}

function SavedForecast({ forecast: f, reportEnd, org }: { forecast: NonNullable<Dashboard['forecast']>; reportEnd: string; org: string }) {
  return <>
    <div className="bi-bar"><h3>{f.choice.name} · v{f.choice.version} · {f.choice.baseline ? "Baseline" : "Scenario"} · {f.choice.status}</h3>
      <a href={"/api/bi/export?" + new URLSearchParams({ forecast:f.choice.id, workspace:org })}>Download forecast CSV</a></div>
    <p><bdi>{f.plan.start} – {f.periods.at(-1)?.end}</bdi> · {f.plan.periods} × {f.plan.frequency} · {f.plan.currency} · Item <bdi>{f.plan.item}{f.plan.variant && ` / ${f.plan.variant}`}</bdi></p>
    <p>Method: saved deterministic period-ledger projection of orders, inventory, capacity, expenses and scheduled cash events. Calculated <bdi>{f.choice.finished}</bdi>.</p>
    <p>Sources: {f.inputs.facts} frozen canonical records captured <bdi>{f.inputs.captured}</bdi>. Last dated observation before the run horizon: <bdi>{f.inputs.cutoff ?? "Unavailable"}</bdi>.</p>
    {f.plan.start <= reportEnd && <p className="bi-warning">The saved horizon overlaps the selected historical report or starts earlier. These projections remain separate from actuals.</p>}
    <p>Scope: one item/variant for demand and inventory; cash commitments and workforce can include organization-wide records. Do not sum overlapping runs.</p>
    {f.gaps.length > 0 && <div className="bi-warning"><strong>Partial figures: add or amend these inputs in Simulation Engine and run a new version.</strong>
      {f.gaps.map(g => <div key={g}>{g}</div>)}</div>}
    <details><summary>Run provenance and explicit scenario assumptions</summary>
      <p>Run <bdi>{f.choice.id}</bdi> · Revision <bdi>{f.inputs.revision}</bdi> · Engine <bdi>{f.inputs.engine}</bdi></p>
      <p>Input digest <bdi>{f.inputs.digest}</bdi> · Snapshot digest <bdi>{f.inputs.snapshotDigest}</bdi></p>
      <pre dir="ltr">{JSON.stringify(f.plan, null, 2)}</pre>
    </details>
    <details><summary>Historical demand reference (not included automatically)</summary>
      <p>Booked factual sales line quantities for the selected item and variant in the six completed months before the earlier of the snapshot capture and forecast start.</p>
      <p>{f.history.map(p => `${p.month}: ${shown(p.volume)}`).join(" · ")}</p>
      {f.reference ? <p>Median monthly booked demand: <bdi>{f.reference.median}</bdi> (observed range <bdi>{f.reference.min}–{f.reference.max}</bdi>).
        Use as a level reference when entering incremental demand assumptions. Do not add demand already in booked orders. No trend, seasonality or confidence interval is estimated.</p>
        : <p>Insufficient observations for a historical demand reference. Enter an explicit demand assumption in Simulation Engine if booked orders alone are not representative.</p>}
    </details>
    <details><summary>Prediction versus actual · closing inventory</summary><p>{f.evaluation.method}</p>
      <p>Matched {f.evaluation.matched} of {f.evaluation.eligible} eligible periods · Mean absolute error: {shown(f.evaluation.mae)} {f.evaluation.unit}</p>
      <div className="bi-scroll"><table><thead><tr><th>Period end</th><th>Projected</th><th>Observed</th><th>Actual minus forecast</th></tr></thead><tbody>{f.evaluation.rows.map(r=><tr key={r.end}><th>{r.end}</th><td>{shown(r.predicted)}</td><td>{shown(r.actual)}</td><td>{shown(r.error)}</td></tr>)}</tbody></table></div></details>
    <details><summary>Prediction versus actual · financial, demand and capacity metrics</summary>
      <p>Current factual records as of {f.metricEvaluation.asOf} (UTC); corrections can restate these comparisons. Only periods starting after completion and ending before today can score. Coverage is matched / eligible. MAE is mean absolute error in the displayed unit.</p>
      <p>Item {f.plan.item} · Variant {f.plan.variant || "none"} · Resource {f.plan.resource || "none"} · Currency {f.plan.currency}</p>
      {f.metricEvaluation.metrics.map(m=><details key={m.metric}><summary>{forecastFields[m.metric]} · {m.reason?"Unsupported":`${m.matched}/${m.eligible} matched`}</summary>
        {m.reason?<p>{m.reason}</p>:<><p>{m.method} Mean absolute error: {shown(m.mae)} {m.unit}.</p>
          <div className="bi-scroll"><table><thead><tr>{["Period (UTC)","Projected","Observed","Actual minus forecast","Source contributions","Example source / version","Latest update","Status"].map(label=><th key={label}>{label}</th>)}</tr></thead>
            <tbody>{m.rows.map(r=><tr key={r.end}><th>{r.start} – {r.end}</th><td>{shown(r.predicted)}</td><td>{shown(r.actual)}</td><td>{shown(r.error)}</td><td>{r.sources}</td><td>{shown(r.example)}</td><td>{shown(r.latest)}</td><td>{r.reason??"Matched"}</td></tr>)}</tbody></table></div></>}
      </details>)}
    </details>
    <Chart title={`Projected cash (${f.plan.currency})`} points={f.periods.map(p => ({ start: p.start, amount: p.cash }))}/>
    <div className="bi-scroll"><table><thead><tr><th>Projection through</th>{forecastKeys.map(k => <th key={k}>{forecastFields[k]}</th>)}</tr></thead>
      <tbody>{f.periods.map(p => <tr key={p.start}><th scope="row"><bdi>{p.end}</bdi>{p.pressure ? " · Below reserve" : ""}</th>
        {forecastKeys.map(k => <td key={k}><bdi>{shown(p[k])}</bdi></td>)}</tr>)}</tbody></table></div>
    {f.intervals ? <><h3>Scenario uncertainty</h3><p>{f.intervals.trials} seeded trials; reserve breached in {f.intervals.breachPercent}% of modeled trials.
      Quantiles describe the supplied assumption distributions, not statistically calibrated confidence intervals.</p>
      <div className="bi-scroll"><table><thead><tr><th>Outcome</th><th>P05</th><th>Median</th><th>P95</th></tr></thead>
        <tbody>{f.intervals.outcomes.map(r => <tr key={r.metric}><th scope="row">{forecastFields[r.metric]}</th><td>{r.p05}</td><td>{r.median}</td><td>{r.p95}</td></tr>)}</tbody></table></div></>
      : <p>No uncertainty interval was produced for this run.</p>}
  </>;
}

export function Intelligence({ data }: { data: Dashboard }) {
  const { filters: f, calendar, options, rows, alerts, breakdown, detail } = data;
  const current = rows.filter(r => r.bucket === 0);
  const previous = new Map(rows.filter(r => r.bucket === -1).map(r => [JSON.stringify([r.metric, r.unit]), r]));
  const prior = (r: Measure) => previous.get(JSON.stringify([r.metric, r.unit]))?.amount ?? null;
  const chartRows = new Map(rows.filter(r => r.bucket > 0).map(r => [JSON.stringify([r.metric, r.unit, r.bucket]), r]));
  const series = (r: Measure) => calendar.trend.map(p => ({ ...p, amount: chartRows.get(JSON.stringify([r.metric, r.unit, p.id]))?.amount ?? null }));
  const missing = current.filter(r => r.missing > 0).length;
  const updated = current.flatMap(r => r.updated ? [r.updated] : []).sort().at(-1);
  const observed = current.flatMap(r => r.latest ? [r.latest] : []).sort().at(-1);
  const evidenceGroup = f.dimension && f.group ? { dimension: f.dimension, group: f.group } : undefined;
  return <div className="bi-workspace">
    <Link href="/" className="back"><ArrowLeft size={16}/>Back to overview</Link>
    <h1>Business Intelligence</h1><p>Historical business reports, source evidence and saved simulation forecasts.</p>
    <section className="bi-panel"><h2>Report filters</h2>
      <form action="/bi" className="bi-filters">
        {f.run && <input type="hidden" name="run" value={f.run}/>}
        <label>From<input name="from" type="date" required defaultValue={f.from} max={today()}/></label>
        <label>Through<input name="to" type="date" required defaultValue={f.to} max={today()}/></label>
        <label>Aggregation<select name="grain" defaultValue={f.grain} aria-label="Aggregation">{grains.map(g => <option key={g} value={g}>{g}</option>)}</select></label>
        <label>Currency<select name="currency" defaultValue={f.currency} aria-label="Currency">
          {[...new Set([...options.currencies, f.currency])].map(c => <option key={c} value={c}>{c === "XXX" ? "No currency recorded" : c}</option>)}
        </select></label>
        <label>Cash asset account<select name="cash" defaultValue={f.cash ?? ""} aria-label="Cash asset account"><option value="">Not selected</option>
          {options.accounts.map(a => <option key={a.code} value={a.code}>{a.name} · {a.code} · {a.currency}</option>)}
          {f.cash && !options.accounts.some(a => a.code === f.cash) && <option value={f.cash}>{f.cash}</option>}
        </select></label><button>Apply filters</button>
      </form>
      {options.moreAccounts && <p>The list shows the first 500 factual asset accounts.</p>}
      <div className="bi-bar"><p>Actuals <bdi>{dateRange(calendar.current)}</bdi> vs. <bdi>{dateRange(calendar.previous)}</bdi> · no currency conversion</p>
        <a href={"/api/bi/export?" + query(f, { workspace:data.org })}>Download actuals CSV</a></div>
    </section>
    <section className="bi-panel"><h2>Executive overview</h2>
      {!current.length && <p>No eligible factual records contribute to this report. Add or correct data in <Link href="/modeling">Business Modeling</Link>, or change the range.</p>}
      <div className="bi-cards">{headline.map(metric => {
        const r = current.find(r => r.metric === metric);
        const delta = r && change(r.amount, prior(r), true);
        return <div key={metric}>{r ? <Link href={drill(f, r)}>{metricNames[metric][0]}</Link> : metricNames[metric][0]}
          <strong><bdi>{shown(r?.amount)}</bdi></strong><p>{r?.unit ?? f.currency}{delta != null && ` · ${delta}% vs previous`}</p></div>;
      })}</div>
      <p>Data completeness: {missing} reported series with missing inputs; absent series are unavailable, not verified zero. Latest contributing business date: <bdi>{observed ?? "Unavailable"}</bdi>. Latest source update: <bdi>{updated ?? "Unavailable"}</bdi>.</p>
      <p>Reports use current active factual versions and can change after corrections. Closing cash requires a selected journal account and posted opening entries.</p>
      {(["revenue", "operating", "cashFlow"] as const).map(metric => current.find(r => r.metric === metric)).flatMap(r => r ?
        [<Chart key={r.metric} title={`${metricNames[r.metric][0]} (${r.unit})`} points={series(r)}/>] : [])}
      <h3>Decision signals</h3>
      {!alerts.length && <p>No threshold fired on available values. This does not establish that the underlying feed is complete.</p>}
      {alerts.map(({ row, previous, reason }) => <p key={JSON.stringify([row.metric, row.unit, reason])} className="bi-warning">
        <Link href={drill(f, row)}>{metricNames[row.metric][0]}</Link> <bdi>{row.amount} {displayUnit(row.metric, row.unit)}</bdi> · {reason} Current <bdi>{dateRange(calendar.current)}</bdi>; previous <bdi>{shown(previous)}</bdi>.</p>)}
    </section>
    {Object.entries(groups).map(([heading, metrics]) => {
      const matches = current.filter(r => (metrics as readonly Metric[]).includes(r.metric));
      return <section key={heading} className="bi-panel"><h2>{heading}</h2>
        {heading.startsWith("Financing") && <p>Commitments cover recorded installments only. A partially entered schedule understates future payments. Repayments are not added to journal cash a second time.</p>}
        {matches.length === 0 ? <p>No eligible factual inputs for this section.</p> : <div className="bi-scroll"><table>
          <thead><tr><th>Metric / evidence</th><th>Unit</th><th>Current</th><th>Previous</th><th>Change</th><th>Source contributions</th></tr></thead>
          <tbody>{matches.map(r => {
            const delta = change(r.amount, prior(r), !percentMetrics.has(r.metric));
            return <tr key={JSON.stringify([r.metric, r.unit])}><th scope="row"><Link href={drill(f, r)}>{metricNames[r.metric][0]}</Link></th><td>{displayUnit(r.metric, r.unit)}</td>
              <td><bdi>{shown(r.amount)}</bdi></td><td><bdi>{shown(prior(r))}</bdi></td>
              <td><bdi>{delta === null ? "—" : delta + (percentMetrics.has(r.metric) ? " pp" : "%")}</bdi></td><td>{r.sources}{r.missing > 0 && ` · ${r.missing} missing`}</td></tr>;
          })}</tbody></table></div>}
      </section>;
    })}
    <section className="bi-panel"><h2>Breakdowns</h2><p>Linked sources only; unassigned records are not allocated. Up to 100 rows per dimension, ranked by contributing records.</p>
      {!breakdown.length ? <p>No linked dimensions contribute to this period.</p> : <div className="bi-scroll"><table>
        <thead><tr><th>Dimension</th><th>Recorded value</th><th>Metric</th><th>Result</th><th>Source contributions</th></tr></thead>
        <tbody>{breakdown.map(r => <tr key={JSON.stringify([r.dimension, r.code, r.metric, r.unit])}><td>{r.dimension.replaceAll("_", " ")}</td><th scope="row"><bdi>{r.name ? `${r.name} · ${r.code}` : r.code}</bdi></th>
          <td><Link href={drill(f, { ...r, bucket: 0 }, 0, { dimension: r.dimension, group: r.code })}>{metricNames[r.metric][0]}</Link></td><td><bdi>{shown(r.amount)} {displayUnit(r.metric, r.unit)}</bdi></td><td>{r.sources}</td></tr>)}</tbody></table></div>}
    </section>
    {detail && <section className="bi-panel" id="evidence"><h2>{metricNames[detail.metric][0]} · source evidence</h2>
      <p>{metricNames[detail.metric][1]} Period <bdi>{dateRange(detail.period)}</bdi>.{evidenceGroup && <> {evidenceGroup.dimension.replaceAll("_", " ")}: <bdi>{evidenceGroup.group}</bdi>.</>} Supporting payments are already netted in invoice balances.</p>
      {!detail.rows.length ? <p>No contributing records for this selection.</p> : <div className="bi-scroll"><table>
        <thead><tr><th>Source</th><th>Version</th><th>Source date</th><th>Contribution</th><th>Updated</th><th>Import lineage</th></tr></thead>
        <tbody>{detail.rows.map((r, i) => <tr key={JSON.stringify([r.kind, r.code, r.metric, i])}><th scope="row"><bdi>{r.kind} / {r.code}</bdi></th>
          <td>{r.version}</td><td>{r.kind === "installment" && "Due "}{r.day}</td><td><bdi>{r.amount === null && r.kind === "payment" && r.related ? `Applied to ${r.related}` : `${shown(r.amount)} ${r.unit}`}</bdi> · {metricNames[r.metric][0]}{r.related && r.kind === "installment" && ` · Facility ${r.related}`}{r.related && r.kind === "repayment" && ` · Installment ${r.related}`}</td>
          <td><bdi>{r.updated}</bdi></td><td><bdi>{r.batch ? `${r.batch} · Row ${r.sourceRow ?? "—"}` : "Manual / no batch"}</bdi></td></tr>)}</tbody></table></div>}
      <div className="bi-bar">{f.offset > 0 && <Link href={drill(f, { metric: detail.metric, unit: f.unit ?? "", bucket: detail.period.id }, Math.max(0, f.offset - 50), evidenceGroup)}>Previous sources</Link>}
        {detail.more && f.offset < 100000 && <Link href={drill(f, { metric: detail.metric, unit: f.unit ?? "", bucket: detail.period.id }, Math.min(100000, f.offset + 50), evidenceGroup)}>More sources</Link>}</div>
    </section>}
    <section className="bi-panel"><h2>Historical trends</h2>
      <p>Daily, Monday-based weekly, calendar monthly or calendar yearly. Partial boundary buckets follow the report range, not full calendar periods.</p>
      {current.filter(r => r.metric !== "openingValue" && r.metric !== "openingStock").map(r => <details key={JSON.stringify([r.metric, r.unit])}>
        <summary>{metricNames[r.metric][0]} · {displayUnit(r.metric, r.unit)}</summary>
        <Chart title={metricNames[r.metric][0]} points={series(r)}/>
        <div className="bi-scroll"><table><thead><tr><th>Period / evidence</th><th>Value</th></tr></thead>
          <tbody>{series(r).map(p => <tr key={p.id}><th scope="row"><Link href={drill(f, { ...r, bucket: p.id })}><bdi>{dateRange(p)}</bdi></Link></th><td><bdi>{shown(p.amount)}</bdi></td></tr>)}</tbody></table></div>
      </details>)}
    </section>
    <ForecastPanel data={data}/>
  </div>;
}
