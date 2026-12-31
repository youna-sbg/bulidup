import "server-only";
import { createHash } from "node:crypto";
import { exportAudit } from "@/server/db/export-audit";
import { forecastCsv, reportCsv } from "./export";
import { actualsInputVersions } from "../infrastructure/export-inputs";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { authorized, type Transaction } from "@/server/auth/access";
import { modelAccount } from "@/server/db/model";
import { revision, run } from "@/server/db/simulation";
import { RunUnavailable, savedInputs } from "@/modules/sim/application/service";
import { actuals, breakdowns, evidence, forecastActuals } from "../infrastructure/actuals";
import { reportOptions } from "../infrastructure/options";
import { forecastView, type RunChoice } from "../domain/forecast";
import { insights, isMetric, measures, parseFilters, periods, ReportProblem, today, type Metric } from "../domain/report";
import { closingCounts } from "./matched-stock";
import { comparableEngine, evaluateStock, evaluateMetrics } from "../domain/evaluation";

async function context(tx: Transaction, org: string, input: Record<string, unknown>, fallback: string) {
  const filters = parseFilters(input, fallback);
  if (filters.cash) {
    const [cash] = await tx.select({ code: modelAccount.code }).from(modelAccount).where(and(
      eq(modelAccount.org_id, org), eq(modelAccount.code, filters.cash), eq(modelAccount.kind, "asset"),
      eq(modelAccount.currency, filters.currency), eq(modelAccount.status, "active"), eq(modelAccount.basis, "fact")));
    if (!cash) throw new ReportProblem("Select a factual asset account in the report currency for journal cash.");
  }
  return { filters, calendar: periods(filters) };
}

export async function runChoices(tx: Transaction, org: string): Promise<RunChoice[]> {
  const rows = await tx.select({ id: run.id, name: sql<string>`${revision.plan}->>'name'`, version: revision.number,
    baseline: sql<boolean>`${revision.baseline} is null`, item: sql<string>`${revision.plan}->>'item'`,
    currency: sql<string>`${revision.plan}->>'currency'`, status: run.status, finished: run.finished })
    .from(run).innerJoin(revision, and(eq(revision.org, run.org), eq(revision.id, run.revision)))
    .where(and(eq(run.org, org), inArray(run.status, ["complete", "incomplete"]))).orderBy(desc(run.created), desc(run.id)).limit(100);
  return rows.map(r => ({ ...r, finished: r.finished?.toISOString() ?? "Unknown" }));
}

async function savedForecast(tx: Transaction, org: string, id: string) {
  try {
    await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtextextended(${org},0))`);
    const { job, inputs, record, version } = await savedInputs(tx, org, id);
    if (!job.result || !job.finished) throw new ReportProblem("This run has no finished forecast. Run the baseline or scenario in Simulation Engine first.");
    const unit=inputs.facts.find(r=>r.kind==="item" && r.values.code===inputs.plan.item && !r.archived && r.values.basis==="fact")?.values.unit_of_measure??null;
    const cutoff=today(),ends=job.result.periods.filter(p=>p.end<cutoff && p.inventory!==null).map(p=>p.end);
    const counts=unit?await closingCounts(tx,org,inputs.plan.item,inputs.plan.variant,unit,ends):[];
    const finished=job.finished.toISOString(), plan=inputs.plan;
    const resourceUnit=inputs.facts.find(r=>r.kind==="resource" && r.values.code===plan.resource && !r.archived && r.values.basis==="fact")?.values.capacity_unit??null;
    const buckets=job.result.periods.map((p,id)=>({start:p.start,end:p.end,id})).filter(p=>finished.slice(0,10)<p.start && p.end<cutoff);
    const observed=job.status==="complete"?await forecastActuals(tx,org,buckets,{...plan,unit,resourceUnit}):[];
    const metrics=evaluateMetrics(plan,job.result.periods,observed,{finished,today:cutoff,unit,resourceUnit,engine:job.engine,complete:job.status==="complete"});
    const evaluation=evaluateStock(job.result.periods,counts,finished,cutoff,unit,job.status==="complete" && comparableEngine(job.engine));
    return {...forecastView({ id, name: inputs.plan.name, version: version.number, baseline: version.baseline === null,
      item: inputs.plan.item, currency: inputs.plan.currency, status: job.status, finished: job.finished.toISOString() },
    inputs.plan, job.result, { facts: inputs.facts, digest: record.digest, captured: record.created.toISOString() },
    job.engine, job.digest, version.id),snapshotId:record.id,evaluation,metricEvaluation:{asOf:cutoff,metrics}};
  } catch (error) {
    if (error instanceof RunUnavailable) throw new ReportProblem("Saved forecast unavailable in this workspace.");
    throw error;
  }
}

async function report(tx: Transaction, org: string, input: Record<string, unknown>, fallback: string) {
  const { filters, calendar } = await context(tx, org, input, fallback);
  const rows = measures(await actuals(tx, org, filters, [calendar.previous, calendar.current, ...calendar.trend]));
  return { filters, calendar, rows, alerts: insights(rows) };
}

export async function recordedMetric(tx: Transaction, org: string, from: string, to: string, currency: string, metric: "revenue" | "operating") {
  const rows = measures(await actuals(tx, org, { from, to, currency, grain: "year", offset: 0 }, [{ id: 0, start: from, end: to }]));
  return rows.find(r => r.unit === currency && r.metric === metric) ?? null;
}

export function downloadReport(org: string, params: URLSearchParams) {
  return authorized(org, "workspace.read", async (tx, {orgId, userId}) => {
    const forecast = params.get("forecast");
    const kind = forecast === null ? "actuals" : "forecast";
    let output: string, inputs: object;
    if (forecast === null) {
      const { filters, rows, calendar } = await report(tx, orgId, Object.fromEntries(params), (await reportOptions(tx, orgId)).defaultCurrency);
      const { from, to, grain, currency, cash } = filters;
      inputs = { from, to, grain, currency, cash: cash ?? null, sourceVersions: await actualsInputVersions(tx, orgId) };
      output = reportCsv(rows, calendar);
    } else {
      if (!z.uuid().safeParse(forecast).success) throw new ReportProblem("Select a saved run.");
      const f = await savedForecast(tx, orgId, forecast);
      inputs = { run: f.choice.id, revision: f.inputs.revision, snapshot: f.snapshotId, snapshotDigest: f.inputs.snapshotDigest,
        inputDigest: f.inputs.digest, engine: f.inputs.engine };
      output = forecastCsv(f);
    }
    const body = "\uFEFF" + output;
    const outputDigest = createHash("sha256").update(body, "utf8").digest("hex");
    const [audit] = await tx.insert(exportAudit).values({ org:orgId, actor:userId, kind, inputs, outputDigest }).returning({ id: exportAudit.id });
    return { body, auditId: audit.id, filename: (kind === "forecast" ? "simulation-forecast" : "business-intelligence") + ".csv" };
  }, true);
}

export function readMetricEvidence(org:string,input:{metric:Metric;from:string;to:string;currency:string;unit?:string;cash?:string}) {
  return authorized(org,"workspace.read",async(tx,ctx)=>{
    // Canonical edits and imports take the exclusive form of this lock.
    await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtextextended(${org},0))`);
    const {filters,calendar}=await context(tx,ctx.orgId,{...input,grain:"year"},input.currency);
    const series=measures(await actuals(tx,ctx.orgId,filters,[calendar.current,calendar.previous])).filter(r=>r.metric===input.metric && (!input.unit || input.unit===r.unit));
    const rows=series.filter(r=>r.bucket===0);
    const detail=rows.length===1?await evidence(tx,ctx.orgId,{...filters,unit:rows[0].unit},calendar.current,input.metric):null;
    return {rows,detail,period:calendar.current,comparison:calendar.previous,alerts:insights(series)};
  });
}

export function readForecast(org: string, raw: string) {
  return authorized(org, "workspace.read", (tx, ctx) => {
    if (!z.uuid().safeParse(raw).success) throw new ReportProblem("Select a saved run.");
    return savedForecast(tx, ctx.orgId, raw);
  });
}

export function dashboard(org: string, input: Record<string, unknown>) {
  return authorized(org, "workspace.read", async (tx, ctx) => {
    const options = await reportOptions(tx, ctx.orgId);
    const choices = await runChoices(tx, ctx.orgId);
    const result = await report(tx, ctx.orgId, input, options.defaultCurrency);
    const { filters, calendar } = result;
    const breakdown = await breakdowns(tx, ctx.orgId, filters, calendar.current);
    const period = [calendar.current, calendar.previous, ...calendar.trend].find(p => p.id === (filters.bucket ?? 0));
    if (filters.metric && !period) throw new ReportProblem("The selected drill-down period is outside the report range.");
    const detail = filters.metric && isMetric(filters.metric) && period
      ? { ...await evidence(tx, ctx.orgId, filters, period, filters.metric), period, metric: filters.metric } : null;
    let forecast = null, forecastError = null;
    if (filters.run) {
      try { forecast = await savedForecast(tx, ctx.orgId, filters.run); }
      catch (error) {
        if (!(error instanceof ReportProblem)) throw error;
        forecastError = error.message;
      }
    }
    return { ...result, org:ctx.orgId, options, choices, forecast, forecastError, breakdown, detail };
  });
}
export type Dashboard = Awaited<ReturnType<typeof dashboard>>;
