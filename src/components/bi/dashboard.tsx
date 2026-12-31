"use client";
import { useText } from "@/i18n/provider";
import { LocalInput } from "@/i18n/input";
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
  return Object.entries(reportParams(filters)).filter(([key]) => key !== "run").map(([key, value]) => <LocalInput key={key} name={key} type="hidden" value={value}/>);
}

function Chart({ title, points }: { title: string; points: { start: string; amount: string | null }[] }) {
  const tr = useText();
  const numbers = points.flatMap(p => p.amount === null ? [] : [Number(p.amount)]);
  if (!numbers.length) return <p>{tr.t("No factual values available for this series.")}</p>;
  const min = Math.min(0, ...numbers), max = Math.max(0, ...numbers);
  const x = (i: number) => points.length === 1 ? 320 : 14 + 612 * i / (points.length - 1);
  const y = (amount: number) => 144 - (amount - min) / (max - min || 1) * 130;
  return <figure className="bi-chart" dir="ltr">
    <figcaption>{tr.ui(title)}</figcaption>
    <svg viewBox="0 0 640 160" role="img" aria-label={tr.ui(title)}>
      <path d={`M14 ${y(0)} H626`} stroke="#95a5bf" strokeDasharray="4 4"/>
      {points.map(({ start, amount }, i) => {
        const prev = points[i - 1]?.amount;
        if (amount === null) return null;
        const height = y(Number(amount));
        return <g key={start}>
          {prev != null && <line x1={x(i - 1)} x2={x(i)} y1={y(Number(prev))} y2={height} stroke="var(--blue)" strokeWidth="2"/>}
          <circle cx={x(i)} cy={height} r={points.length > 60 ? 2 : 4} fill="var(--blue)"><title>{tr.ui(start)}: {tr.format(amount)}</title></circle>
        </g>;
      })}
    </svg>
    <div className="bi-bar"><span>{tr.format(points[0].start)}</span><span>{tr.format(points.at(-1)?.start)}</span></div>
  </figure>;
}

function ForecastPanel({ data }: { data: Dashboard }) {
  const tr = useText();
  const { forecast, forecastError, choices, filters } = data;
  return <section className="bi-panel" id="forecast"><h2>{tr.t("Forecasting workspace")}</h2>
    <p>{tr.t("Forecasts are not historical actuals. Select a published Phase 4 run; BI displays its saved outputs without recalculating them.")}</p>
    {choices.length > 0 && <form action="/bi#forecast" className="bi-filters">
      <HiddenFilters filters={filters}/>
      <label htmlFor="bi-run">{tr.t("Saved baseline or scenario")}<select id="bi-run" name="run" defaultValue={filters.run ?? ""} aria-label={tr.t("Saved baseline or scenario")}>
        <option value="">{tr.t("Choose a finished run")}</option>
        {filters.run && !choices.some(r => r.id === filters.run) && <option value={filters.run}>{tr.t("Requested run")}</option>}
        {choices.map(r => <option key={r.id} value={r.id}>{r.name} {tr.t("· v")}{tr.ui(r.version)} · {r.baseline ? tr.t("Baseline") : tr.t("Scenario")} · {r.item} · {tr.ui(r.status)} · {tr.format(r.finished)}</option>)}
      </select></label><button>{tr.t("View forecast")}</button>
    </form>}
    {forecastError && <p role="alert">{tr.error(forecastError)}</p>}
    {!forecast && <p>{choices.length ? tr.t("Choose a saved run to see its horizon, assumptions and projections.")+ " " : tr.t("No finished forecast is available.")+ " "}
      <Link href="/simulation">{tr.t("Open Simulation Engine")}</Link> {tr.t("to capture a factual baseline and explicitly enter missing assumptions.")}</p>}
    {forecast && <SavedForecast forecast={forecast} reportEnd={filters.to} org={data.org}/>}
  </section>;
}

function SavedForecast({ forecast: f, reportEnd, org }: { forecast: NonNullable<Dashboard['forecast']>; reportEnd: string; org: string }) {
  const tr = useText();
  return <>
    <div className="bi-bar"><h3>{f.choice.name} {tr.t("· v")}{tr.ui(f.choice.version)} · {f.choice.baseline ? tr.t("Baseline") : tr.t("Scenario")} · {tr.ui(f.choice.status)}</h3>
      <a href={"/api/bi/export?" + new URLSearchParams({ forecast:f.choice.id, workspace:org })}>{tr.t("Download forecast CSV")}</a></div>
    <p><bdi>{tr.format(f.plan.start)} – {tr.format(f.periods.at(-1)?.end)}</bdi> · {tr.ui(f.plan.periods)} × {tr.ui(f.plan.frequency)} · {f.plan.currency} {tr.t("· Item")} <bdi>{f.plan.item}{f.plan.variant && ` / ${f.plan.variant}`}</bdi></p>
    <p>{tr.t("Method: saved deterministic period-ledger projection of orders, inventory, capacity, expenses and scheduled cash events. Calculated")} <bdi>{tr.format(f.choice.finished)}</bdi>.</p>
    <p>{tr.t("Sources:")} {tr.ui(f.inputs.facts)} {tr.t("frozen canonical records captured")} <bdi>{tr.format(f.inputs.captured)}</bdi>{tr.t(". Last dated observation before the run horizon:")} <bdi>{tr.ui(f.inputs.cutoff ?? "Unavailable")}</bdi>.</p>
    {f.plan.start <= reportEnd && <p className="bi-warning">{tr.t("The saved horizon overlaps the selected historical report or starts earlier. These projections remain separate from actuals.")}</p>}
    <p>{tr.t("Scope: one item/variant for demand and inventory; cash commitments and workforce can include organization-wide records. Do not sum overlapping runs.")}</p>
    {f.gaps.length > 0 && <div className="bi-warning"><strong>{tr.t("Partial figures: add or amend these inputs in Simulation Engine and run a new version.")}</strong>
      {f.gaps.map(g => <div key={g}>{tr.ui(g)}</div>)}</div>}
    <details><summary>{tr.t("Run provenance and explicit scenario assumptions")}</summary>
      <p>{tr.t("Run")} <bdi>{f.choice.id}</bdi> {tr.t("· Revision")} <bdi>{f.inputs.revision}</bdi> {tr.t("· Engine")} <bdi>{f.inputs.engine}</bdi></p>
      <p>{tr.t("Input digest")} <bdi>{f.inputs.digest}</bdi> {tr.t("· Snapshot digest")} <bdi>{f.inputs.snapshotDigest}</bdi></p>
      <pre dir="ltr">{JSON.stringify(f.plan, null, 2)}</pre>
    </details>
    <details><summary>{tr.t("Historical demand reference (not included automatically)")}</summary>
      <p>{tr.t("Booked factual sales line quantities for the selected item and variant in the six completed months before the earlier of the snapshot capture and forecast start.")}</p>
      <p>{f.history.map(p => `${tr.format(p.month)}: ${tr.ui(shown(p.volume))}`).join(" · ")}</p>
      {f.reference ? <p>{tr.t("Median monthly booked demand:")} <bdi>{tr.ui(f.reference.median)}</bdi> {tr.t("(observed range")} <bdi>{tr.ui(f.reference.min)}–{tr.ui(f.reference.max)}</bdi>{tr.t("). Use as a level reference when entering incremental demand assumptions. Do not add demand already in booked orders. No trend, seasonality or confidence interval is estimated.")}</p>
        : <p>{tr.t("Insufficient observations for a historical demand reference. Enter an explicit demand assumption in Simulation Engine if booked orders alone are not representative.")}</p>}
    </details>
    <details><summary>{tr.t("Prediction versus actual · closing inventory")}</summary><p>{tr.ui(f.evaluation.method)}</p>
      <p>{tr.t("Matched")} {tr.ui(f.evaluation.matched)} {tr.t("of")} {tr.ui(f.evaluation.eligible)} {tr.t("eligible periods · Mean absolute error:")} {tr.ui(shown(f.evaluation.mae))} {tr.ui(f.evaluation.unit)}</p>
      <div className="bi-scroll"><table><thead><tr><th>{tr.t("Period end")}</th><th>{tr.t("Projected")}</th><th>{tr.t("Observed")}</th><th>{tr.t("Actual minus forecast")}</th></tr></thead><tbody>{f.evaluation.rows.map(r=><tr key={r.end}><th>{tr.format(r.end)}</th><td>{tr.ui(shown(r.predicted))}</td><td>{tr.ui(shown(r.actual))}</td><td>{tr.ui(shown(r.error))}</td></tr>)}</tbody></table></div></details>
    <details><summary>{tr.t("Prediction versus actual · financial, demand and capacity metrics")}</summary>
      <p>{tr.t("Current factual records as of")} {tr.format(f.metricEvaluation.asOf)} {tr.t("(UTC); corrections can restate these comparisons. Only periods starting after completion and ending before today can score. Coverage is matched / eligible. MAE is mean absolute error in the displayed unit.")}</p>
      <p>{tr.t("Item")} {f.plan.item} {tr.t("· Variant")} {f.plan.variant || tr.t("None")} {tr.t("· Resource")} {f.plan.resource || tr.t("None")} {tr.t("· Currency")} {f.plan.currency}</p>
      {f.metricEvaluation.metrics.map(m=><details key={m.metric}><summary>{tr.ui(forecastFields[m.metric])} · {m.reason?tr.t("Unsupported"):tr.ui(`${m.matched}/${m.eligible} matched`)}</summary>
        {m.reason?<p>{tr.ui(m.reason)}</p>:<><p>{tr.ui(m.method)} {tr.t("Mean absolute error:")} {tr.ui(shown(m.mae))} {tr.ui(m.unit)}.</p>
          <div className="bi-scroll"><table><thead><tr>{["Period (UTC)","Projected","Observed","Actual minus forecast","Source contributions","Example source / version","Latest update","Status"].map(label=><th key={label}>{tr.ui(label)}</th>)}</tr></thead>
            <tbody>{m.rows.map(r=><tr key={r.end}><th>{tr.format(r.start)} – {tr.format(r.end)}</th><td>{tr.ui(shown(r.predicted))}</td><td>{tr.ui(shown(r.actual))}</td><td>{tr.ui(shown(r.error))}</td><td>{tr.ui(r.sources)}</td><td>{r.example??tr.t("Unavailable")}</td><td>{tr.ui(shown(r.latest))}</td><td>{tr.ui(r.reason??"Matched")}</td></tr>)}</tbody></table></div></>}
      </details>)}
    </details>
    <Chart title={tr.ui(`Projected cash (${f.plan.currency})`)} points={f.periods.map(p => ({ start: p.start, amount: p.cash }))}/>
    <div className="bi-scroll"><table><thead><tr><th>{tr.t("Projection through")}</th>{forecastKeys.map(k => <th key={k}>{tr.ui(forecastFields[k])}</th>)}</tr></thead>
      <tbody>{f.periods.map(p => <tr key={p.start}><th scope="row"><bdi>{tr.format(p.end)}</bdi>{p.pressure ? tr.t("· Below reserve") : ""}</th>
        {forecastKeys.map(k => <td key={k}><bdi>{tr.ui(shown(p[k]))}</bdi></td>)}</tr>)}</tbody></table></div>
    {f.intervals ? <><h3>{tr.t("Scenario uncertainty")}</h3><p>{tr.ui(f.intervals.trials)} {tr.t("seeded trials; reserve breached in")} {tr.ui(f.intervals.breachPercent)}{tr.t("% of modeled trials. Quantiles describe the supplied assumption distributions, not statistically calibrated confidence intervals.")}</p>
      <div className="bi-scroll"><table><thead><tr><th>{tr.t("Outcome")}</th><th>{tr.t("P05")}</th><th>{tr.t("Median")}</th><th>{tr.t("P95")}</th></tr></thead>
        <tbody>{f.intervals.outcomes.map(r => <tr key={r.metric}><th scope="row">{tr.ui(forecastFields[r.metric])}</th><td>{tr.ui(r.p05)}</td><td>{tr.ui(r.median)}</td><td>{tr.ui(r.p95)}</td></tr>)}</tbody></table></div></>
      : <p>{tr.t("No uncertainty interval was produced for this run.")}</p>}
  </>;
}

export function Intelligence({ data }: { data: Dashboard }) {
  const tr = useText();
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
    <Link href="/" className="back"><ArrowLeft size={16}/>{tr.t("Back to overview")}</Link>
    <h1>{tr.t("Business Intelligence")}</h1><p>{tr.t("Historical business reports, source evidence and saved simulation forecasts.")}</p>
    <section className="bi-panel"><h2>{tr.t("Report filters")}</h2>
      <form action="/bi" className="bi-filters">
        {f.run && <LocalInput type="hidden" name="run" value={f.run}/>}
        <label>{tr.t("From")}<LocalInput name="from" type="date" required defaultValue={f.from} max={today()}/></label>
        <label>{tr.t("Through")}<LocalInput name="to" type="date" required defaultValue={f.to} max={today()}/></label>
        <label>{tr.t("Aggregation")}<select name="grain" defaultValue={f.grain} aria-label={tr.t("Aggregation")}>{grains.map(g => <option key={g} value={g}>{tr.ui(g)}</option>)}</select></label>
        <label>{tr.t("Currency")}<select name="currency" defaultValue={f.currency} aria-label={tr.t("Currency")}>
          {[...new Set([...options.currencies, f.currency])].map(c => <option key={c} value={c}>{c === "XXX" ? tr.t("No currency recorded") : c}</option>)}
        </select></label>
        <label>{tr.t("Cash asset account")}<select name="cash" defaultValue={f.cash ?? ""} aria-label={tr.t("Cash asset account")}><option value="">{tr.t("Not selected")}</option>
          {options.accounts.map(a => <option key={a.code} value={a.code}>{a.name} · {a.code} · {a.currency}</option>)}
          {f.cash && !options.accounts.some(a => a.code === f.cash) && <option value={f.cash}>{f.cash}</option>}
        </select></label><button>{tr.t("Apply filters")}</button>
      </form>
      {options.moreAccounts && <p>{tr.t("The list shows the first 500 factual asset accounts.")}</p>}
      <div className="bi-bar"><p>{tr.t("Actuals")} <bdi>{tr.format(dateRange(calendar.current))}</bdi> {tr.t("vs.")} <bdi>{tr.format(dateRange(calendar.previous))}</bdi> {tr.t("· no currency conversion")}</p>
        <a href={"/api/bi/export?" + query(f, { workspace:data.org })}>{tr.t("Download actuals CSV")}</a></div>
    </section>
    <section className="bi-panel"><h2>{tr.t("Executive overview")}</h2>
      {!current.length && <p>{tr.t("No eligible factual records contribute to this report. Add or correct data in")} <Link href="/modeling">{tr.t("Business Modeling")}</Link>{tr.t(", or change the range.")}</p>}
      <div className="bi-cards">{headline.map(metric => {
        const r = current.find(r => r.metric === metric);
        const delta = r && change(r.amount, prior(r), true);
        return <div key={metric}>{r ? <Link href={drill(f, r)}>{tr.ui(metricNames[metric][0])}</Link> : tr.ui(metricNames[metric][0])}
          <strong><bdi>{tr.ui(shown(r?.amount))}</bdi></strong><p><bdi>{r?.unit ?? f.currency}</bdi>{delta != null && " · "+tr.format(delta+"%")+" "+tr.ui("vs previous")}</p></div>;
      })}</div>
      <p>{tr.t("Data completeness:")} {tr.ui(missing)} {tr.t("reported series with missing inputs; absent series are unavailable, not verified zero. Latest contributing business date:")} <bdi>{tr.ui(observed ?? "Unavailable")}</bdi>{tr.t(". Latest source update:")} <bdi>{tr.ui(updated ?? "Unavailable")}</bdi>.</p>
      <p>{tr.t("Reports use current active factual versions and can change after corrections. Closing cash requires a selected journal account and posted opening entries.")}</p>
      {(["revenue", "operating", "cashFlow"] as const).map(metric => current.find(r => r.metric === metric)).flatMap(r => r ?
        [<Chart key={r.metric} title={tr.ui(`${tr.ui(metricNames[r.metric][0])} (${r.unit})`)} points={series(r)}/>] : [])}
      <h3>{tr.t("Decision signals")}</h3>
      {!alerts.length && <p>{tr.t("No threshold fired on available values. This does not establish that the underlying feed is complete.")}</p>}
      {alerts.map(({ row, previous, reason }) => <p key={JSON.stringify([row.metric, row.unit, reason])} className="bi-warning">
        <Link href={drill(f, row)}>{tr.ui(metricNames[row.metric][0])}</Link> <bdi>{tr.ui(row.amount)} {tr.ui(displayUnit(row.metric, row.unit))}</bdi> · {tr.ui(reason)} {tr.t("Current")} <bdi>{tr.format(dateRange(calendar.current))}</bdi>{tr.t("; previous")} <bdi>{tr.ui(shown(previous))}</bdi>.</p>)}
    </section>
    {Object.entries(groups).map(([heading, metrics]) => {
      const matches = current.filter(r => (metrics as readonly Metric[]).includes(r.metric));
      return <section key={heading} className="bi-panel"><h2>{tr.ui(heading)}</h2>
        {heading.startsWith("Financing") && <p>{tr.t("Commitments cover recorded installments only. A partially entered schedule understates future payments. Repayments are not added to journal cash a second time.")}</p>}
        {matches.length === 0 ? <p>{tr.t("No eligible factual inputs for this section.")}</p> : <div className="bi-scroll"><table>
          <thead><tr><th>{tr.t("Metric / evidence")}</th><th>{tr.t("Unit")}</th><th>{tr.t("Current")}</th><th>{tr.t("Previous")}</th><th>{tr.t("Change")}</th><th>{tr.t("Source contributions")}</th></tr></thead>
          <tbody>{matches.map(r => {
            const delta = change(r.amount, prior(r), !percentMetrics.has(r.metric));
            return <tr key={JSON.stringify([r.metric, r.unit])}><th scope="row"><Link href={drill(f, r)}>{tr.ui(metricNames[r.metric][0])}</Link></th><td>{tr.ui(displayUnit(r.metric, r.unit))}</td>
              <td><bdi>{tr.ui(shown(r.amount))}</bdi></td><td><bdi>{tr.ui(shown(prior(r)))}</bdi></td>
              <td><bdi>{delta === null ? "—" : tr.format(delta + (percentMetrics.has(r.metric) ? " pp" : "%"))}</bdi></td><td>{tr.ui(r.sources)}{r.missing > 0 && tr.ui(` · ${r.missing} missing`)}</td></tr>;
          })}</tbody></table></div>}
      </section>;
    })}
    <section className="bi-panel"><h2>{tr.t("Breakdowns")}</h2><p>{tr.t("Linked sources only; unassigned records are not allocated. Up to 100 rows per dimension, ranked by contributing records.")}</p>
      {!breakdown.length ? <p>{tr.t("No linked dimensions contribute to this period.")}</p> : <div className="bi-scroll"><table>
        <thead><tr><th>{tr.t("Dimension")}</th><th>{tr.t("Recorded value")}</th><th>{tr.t("Metric")}</th><th>{tr.t("Result")}</th><th>{tr.t("Source contributions")}</th></tr></thead>
        <tbody>{breakdown.map(r => <tr key={JSON.stringify([r.dimension, r.code, r.metric, r.unit])}><td>{tr.ui(r.dimension.replaceAll("_", " "))}</td><th scope="row"><bdi>{r.name ? `${r.name} · ${r.code}` : r.code}</bdi></th>
          <td><Link href={drill(f, { ...r, bucket: 0 }, 0, { dimension: r.dimension, group: r.code })}>{tr.ui(metricNames[r.metric][0])}</Link></td><td><bdi>{tr.ui(shown(r.amount))} {tr.ui(displayUnit(r.metric, r.unit))}</bdi></td><td>{tr.ui(r.sources)}</td></tr>)}</tbody></table></div>}
    </section>
    {detail && <section className="bi-panel" id="evidence"><h2>{tr.ui(metricNames[detail.metric][0])} {tr.t("· source evidence")}</h2>
      <p>{tr.ui(metricNames[detail.metric][1])} {tr.t("Period")} <bdi>{tr.format(dateRange(detail.period))}</bdi>.{evidenceGroup && <> {tr.ui(evidenceGroup.dimension.replaceAll("_", " "))}: <bdi>{evidenceGroup.group}</bdi>.</>} {tr.t("Supporting payments are already netted in invoice balances.")}</p>
      {!detail.rows.length ? <p>{tr.t("No contributing records for this selection.")}</p> : <div className="bi-scroll"><table>
        <thead><tr><th>{tr.t("Source")}</th><th>{tr.t("Version")}</th><th>{tr.t("Source date")}</th><th>{tr.t("Contribution")}</th><th>{tr.t("Updated")}</th><th>{tr.t("Import lineage")}</th></tr></thead>
        <tbody>{detail.rows.map((r, i) => <tr key={JSON.stringify([r.kind, r.code, r.metric, i])}><th scope="row"><bdi>{tr.ui(r.kind)} / {r.code}</bdi></th>
          <td>{tr.ui(r.version)}</td><td>{r.kind === "installment" && tr.t("Due")+ " "}{tr.format(r.day)}</td><td><bdi>{r.amount === null && r.kind === "payment" && r.related ? tr.ui(`Applied to ${r.related}`) : tr.ui(`${tr.ui(shown(r.amount))} ${r.unit}`)}</bdi> · {tr.ui(metricNames[r.metric][0])}{r.related && r.kind === "installment" && tr.ui(` · Facility ${r.related}`)}{r.related && r.kind === "repayment" && tr.ui(` · Installment ${r.related}`)}</td>
          <td><bdi>{tr.format(r.updated)}</bdi></td><td><bdi>{r.batch ? tr.ui(`${r.batch} · Row ${r.sourceRow ?? "—"}`) : tr.t("Manual / no batch")}</bdi></td></tr>)}</tbody></table></div>}
      <div className="bi-bar">{f.offset > 0 && <Link href={drill(f, { metric: detail.metric, unit: f.unit ?? "", bucket: detail.period.id }, Math.max(0, f.offset - 50), evidenceGroup)}>{tr.t("Previous sources")}</Link>}
        {detail.more && f.offset < 100000 && <Link href={drill(f, { metric: detail.metric, unit: f.unit ?? "", bucket: detail.period.id }, Math.min(100000, f.offset + 50), evidenceGroup)}>{tr.t("More sources")}</Link>}</div>
    </section>}
    <section className="bi-panel"><h2>{tr.t("Historical trends")}</h2>
      <p>{tr.t("Daily, Monday-based weekly, calendar monthly or calendar yearly. Partial boundary buckets follow the report range, not full calendar periods.")}</p>
      {current.filter(r => r.metric !== "openingValue" && r.metric !== "openingStock").map(r => <details key={JSON.stringify([r.metric, r.unit])}>
        <summary>{tr.ui(metricNames[r.metric][0])} · {tr.ui(displayUnit(r.metric, r.unit))}</summary>
        <Chart title={tr.ui(metricNames[r.metric][0])} points={series(r)}/>
        <div className="bi-scroll"><table><thead><tr><th>{tr.t("Period / evidence")}</th><th>{tr.t("Value")}</th></tr></thead>
          <tbody>{series(r).map(p => <tr key={p.id}><th scope="row"><Link href={drill(f, { ...r, bucket: p.id })}><bdi>{tr.format(dateRange(p))}</bdi></Link></th><td><bdi>{tr.ui(shown(p.amount))}</bdi></td></tr>)}</tbody></table></div>
      </details>)}
    </section>
    <ForecastPanel data={data}/>
  </div>;
}
