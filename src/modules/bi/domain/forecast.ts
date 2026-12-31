import Decimal from "decimal.js";
import type { Plan, Result } from "@/modules/sim/domain/v1/types";
import type { RecordView } from "@/modules/model/domain/catalog";

export const forecastFields = {
  revenue: "Revenue", volume: "Sales volume", demand: "Demand", inventory: "Closing inventory", capacity: "Capacity", utilization: "Utilization %",
  cogs: "Cost of goods", gross: "Gross profit", variable: "Variable costs", fixed: "Fixed costs", payroll: "Payroll", operating: "Operating profit",
  inflow: "Cash in", outflow: "Cash out", cash: "Closing cash", minimum: "Cash low", receivable: "Receivables", payable: "Payables",
  workingCapital: "Working capital",
} as const;
export const forecastKeys = Object.keys(forecastFields) as (keyof typeof forecastFields)[];

export type RunChoice = { id: string; name: string; version: number; baseline: boolean; item: string; currency: string; status: string; finished: string };
type Snapshot = { facts: RecordView[]; digest: string; captured: string };
const sourceDates = { invoice: "issued", payment: "paid", expense: "incurred", order: "ordered", stock: "as_of", entry: "posted" } as const;
export function snapshotCutoff(facts: RecordView[], start: string, captured: string) {
  let cutoff: string | null = null;
  for (const fact of facts) {
    if (fact.archived || fact.values.basis !== "fact" || !(fact.kind in sourceDates)) continue;
    if (fact.kind === "invoice" && fact.values.state !== "issued") continue;
    if (fact.kind === "order" && !["confirmed", "fulfilled"].includes(fact.values.state)) continue;
    const field = sourceDates[fact.kind as keyof typeof sourceDates];
    const day = fact.values[field];
    if (/^\d{4}-\d{2}-\d{2}$/.test(day) && day < start && day <= captured && (cutoff === null || day > cutoff)) cutoff = day;
  }
  return cutoff;
}

export function forecastView(choice: RunChoice, plan: Plan, result: Result, snapshot: Snapshot, engine: string, digest: string, revision: string) {
  const { facts, captured, digest: snapshotDigest } = snapshot;
  const { uncertainty } = result;
  const intervals = uncertainty ? {
    trials: uncertainty.trials, breachPercent: uncertainty.breachPercent,
    outcomes: (["revenue", "operating", "cash", "minimum"] as const).map(metric => {
      const { p05, median, p95 } = uncertainty[metric];
      return { metric, p05, median, p95 };
    }),
  } : null;
  const history = demandObservations(facts, plan, captured.slice(0, 10));
  return { choice, plan, periods: result.periods, summary: result.summary, gaps: result.gaps, intervals, history,
    reference: demandReference(history),
    inputs: { revision, engine, digest, snapshotDigest, captured, facts: facts.length, cutoff: snapshotCutoff(facts, plan.start, captured.slice(0, 10)) } };
}
export type Forecast = ReturnType<typeof forecastView>;

export type DemandObservation = { month: string; volume: string | null };
const Exact = Decimal.clone({ precision: 64, rounding: Decimal.ROUND_HALF_EVEN });
export function demandObservations(facts: RecordView[], plan: Pick<Plan, "start" | "item" | "variant">, captured: string): DemandObservation[] {
  const cutoff = plan.start < captured ? plan.start : captured;
  const boundary = new Date(cutoff.slice(0, 7) + "-01T00:00:00Z");
  const months = new Map<string, Decimal | null>();
  boundary.setUTCMonth(boundary.getUTCMonth() - 6);
  for (let n = 0; n < 6; n++) {
    months.set(boundary.toISOString().slice(0, 7), null);
    boundary.setUTCMonth(boundary.getUTCMonth() + 1);
  }
  const active = facts.filter(r => !r.archived && r.values.basis === "fact");
  const orders = new Map(active.filter(({ kind, values }) => kind === "order" && values.direction === "sale" &&
    ["confirmed", "fulfilled"].includes(values.state)).map(({ values }) => [values.code, values.ordered.slice(0, 7)]));
  for (const { kind, values } of active) {
    if (kind !== "line" || values.item !== plan.item || (values.variant === "?" ? "" : values.variant || "") !== plan.variant) continue;
    const month = orders.get(values.order_ref);
    if (month && months.has(month)) months.set(month, (months.get(month) ?? new Exact(0)).plus(values.quantity));
  }
  return [...months].map(([month, volume]) => ({ month, volume: volume?.toFixed() ?? null }));
}

export function demandReference(points: DemandObservation[]) {
  // An empty month cannot be treated as zero without a complete source feed.
  if (points.length !== 6 || points.some(p => p.volume === null)) return null;
  const sorted = points.map(p => new Exact(p.volume!)).sort((a, b) => a.cmp(b));
  return { median: sorted[2].plus(sorted[3]).div(2).toDecimalPlaces(6).toFixed(), min: sorted[0].toFixed(), max: sorted[5].toFixed() };
}
