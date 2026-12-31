import Decimal from "decimal.js";
import { z } from "zod";

const D = Decimal.clone({ precision: 64, rounding: Decimal.ROUND_HALF_EVEN });
const iso = (day: Date) => day.toISOString().slice(0, 10);
export const today = () => iso(new Date());
const date = (value: string) => new Date(value + "T00:00:00Z");
export function shift(day: string, by: number) {
  const value = date(day);
  value.setUTCDate(value.getUTCDate() + by);
  return iso(value);
}
const dayCount = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
export const grains = ["day", "week", "month", "year"] as const;
const code = z.string().regex(/^[A-Z0-9][A-Z0-9._-]{0,63}$/);
const day = z.iso.date().refine(d => d >= "1900-01-01" && d < "9900-01-01");
export const metricNames = {
  revenue: ["Invoiced revenue", "Issued sales invoice amounts by issue date; canonical invoice, without tax/discount reclassification."],
  direct: ["Direct costs", "Direct expense amounts by incurred date; recorded COGS proxy, not purchase invoices or catalog cost."],
  opex: ["Operating expenses", "Fixed, variable and indirect expense amounts by incurred date; excludes direct costs."],
  gross: ["Recorded gross profit", "Invoiced revenue minus recorded direct costs."],
  operating: ["Recorded operating profit", "Recorded gross profit minus recorded operating expenses."],
  grossMargin: ["Gross margin", "Recorded gross profit divided by positive invoiced revenue, multiplied by 100."],
  operatingMargin: ["Operating margin", "Recorded operating profit divided by positive invoiced revenue, multiplied by 100."],
  receipts: ["Recorded customer receipts", "Fact payments against issued sales invoices by payment date, matching invoice currency."],
  disbursements: ["Recorded supplier payments", "Fact payments against issued purchase invoices by payment date, matching invoice currency."],
  settlement: ["Net trade cash flow", "Customer receipts minus supplier payments; excludes non-trade flows."],
  cashFlow: ["Journal cash flow", "Debits less credits to the selected cash asset account during the period."],
  closingCash: ["Journal closing cash", "All visible factual debits less credits to the selected cash asset account through period end; opening entries must be in the journal."],
  receivable: ["Receivables", "Issued sales invoice balance at period end after same-currency payments dated on or before that date."],
  payable: ["Payables", "Issued purchase invoice balance at period end after same-currency payments dated on or before that date."],
  overdueAR: ["Overdue receivables", "Unpaid sales invoice balance with due date strictly before period end."],
  overdueAP: ["Overdue payables", "Unpaid purchase invoice balance with due date strictly before period end."],
  financingDraws: ["Financing proceeds received", "Confirmed principal by recorded draw date. This financing subledger is not added to journal cash."],
  principalPaid: ["Principal repaid", "Principal component of factual repayments by payment date, including early payments."],
  interestPaid: ["Financing interest paid", "Interest component actually paid by payment date, not accrued interest or operating expense."],
  feesPaid: ["Financing fees paid", "Fee component actually paid by payment date. Not added to journal totals."],
  outstandingPrincipal: ["Outstanding financing principal", "Drawn principal less dated actual principal repayments through period end. Interest and fees do not reduce principal."],
  upcomingDebt: ["Scheduled financing due in 30 days", "Recorded installments due on the cutoff date or in the following 30 days, net of actual payments through cutoff. Missing installments are not estimated."],
  overdueDebt: ["Overdue financing commitments", "Unpaid scheduled principal, interest and fees due strictly before period end, net of allocated repayments through period end."],
  inventoryValue: ["Inventory at catalog cost", "Latest snapshot per item, variant and location × current factual catalog cost in the selected currency; not historical cost."],
  openingValue: ["Opening inventory at catalog cost", "Inventory at catalog cost as of the day before period start."],
  workingCapital: ["Trade working capital", "Receivables plus inventory at catalog cost minus payables; excludes cash, other assets and liabilities."],
  turnover: ["Inventory turnover proxy", "Recorded direct costs divided by average opening and closing inventory at catalog cost; not annualized."],
  stock: ["Closing stock", "Latest factual snapshot per item, variant and location as of period end, by unit of measure."],
  openingStock: ["Opening stock", "Latest factual snapshot as of the day before period start, by unit of measure."],
  stockChange: ["Net stock snapshot change", "Closing less opening snapshot quantities, by unit. Coverage changes may affect the delta; not a stock movement ledger."],
  reorder: ["At or below reorder level", "Count of closing stock positions at or below recorded reorder level; unknown thresholds are excluded."],
  excess: ["Stock above policy multiple", "Count of closing positions above three times a positive recorded reorder level; review signal, not an optimal stock policy."],
  demand: ["Booked sales demand", "Confirmed and fulfilled factual sales order line quantities by order date and unit."],
  volume: ["Fulfilled sales volume", "Fulfilled factual sales order line quantities by order date and unit; not invoiced or shipment-date volume."],
  salesValue: ["Fulfilled order value", "Fulfilled factual sales order line quantities × unit price by order date; not invoiced revenue."],
  purchaseVolume: ["Fulfilled purchase volume", "Fulfilled factual purchase order line quantities by order date and unit."],
  purchases: ["Fulfilled purchase order value", "Fulfilled factual purchase order line quantities × unit price by order date; not payable or expense recognition."],
  purchaseOrders: ["Booked purchase orders", "Count of confirmed and fulfilled purchase orders by order date."],
  fulfilledPurchases: ["Fulfilled purchase orders", "Count of fulfilled purchase orders by order date; delivery date is not verified actual receipt."],
  supplierFill: ["Purchase fulfillment rate", "Fulfilled purchase order count divided by confirmed and fulfilled purchase order count; current recorded status."],
  staff: ["Workforce headcount", "Factual employees employed at period end (hire and end dates inclusive)."],
  available: ["Scheduled capacity", "Factual schedule availability prorated by overlapping calendar days, by resource kind and capacity unit."],
  reserved: ["Reserved capacity", "Factual reserved schedule capacity prorated by overlapping calendar days; missing reservations make the result unavailable."],
  utilization: ["Reservation utilization", "Reserved divided by available capacity, by resource kind and unit; not measured resource usage."],
} as const;
export type Metric = keyof typeof metricNames;
const calculated = {
  gross: ["revenue", "direct"], operating: ["revenue", "direct", "opex"],
  grossMargin: ["revenue", "direct"], operatingMargin: ["revenue", "direct", "opex"],
  settlement: ["receipts", "disbursements"], workingCapital: ["receivable", "inventoryValue", "payable"],
  turnover: ["direct", "openingValue", "inventoryValue"], stockChange: ["stock", "openingStock"],
  supplierFill: ["fulfilledPurchases", "purchaseOrders"], utilization: ["reserved", "available"],
} as const satisfies Partial<Record<Metric, readonly Metric[]>>;
type Calculated = keyof typeof calculated;
export type BaseMetric = Exclude<Metric, Calculated>;
export const isMetric = (value: string): value is Metric => Object.hasOwn(metricNames, value);
export const isCalculated = (metric: string): metric is Calculated => Object.hasOwn(calculated, metric);
export const evidenceMetrics = (metric: Metric): readonly BaseMetric[] => isCalculated(metric) ? calculated[metric] : [metric];

export class ReportProblem extends Error {}
export type Period = { id: number; start: string; end: string };
const filters = z.object({
  from: day, to: day, grain: z.enum(grains), currency: z.string().regex(/^[A-Z]{3}$/),
  cash: code.optional(), run: z.uuid().optional(), metric: z.string().refine(isMetric).optional(),
  bucket: z.coerce.number().int().min(-1).max(365).optional(), unit: z.string().min(1).max(320).optional(),
  dimension: z.enum(["item", "category", "branch", "business_unit", "party", "project"]).optional(), group: z.string().min(1).max(300).optional(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
});
export type Filters = z.infer<typeof filters>;
export function parseFilters(input: Record<string, unknown>, currency: string, cutoff = today()): Filters {
  const result = filters.safeParse({ from: cutoff.slice(0, 4) + "-01-01", to: cutoff, grain: "month", currency,
    ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== "" && v !== undefined)) });
  if (!result.success) throw new ReportProblem("Invalid report filters: " + result.error.issues.map(issue => String(issue.path[0])).join(", "));
  const f = result.data;
  if (!!f.dimension !== !!f.group || (f.dimension && !f.metric)) throw new ReportProblem("Select a metric and a complete breakdown filter.");
  if (f.from > f.to || f.to > cutoff || dayCount(f.from, f.to) > 3660 || shift(f.from, -dayCount(f.from, f.to)) < "1900-01-01")
    throw new ReportProblem("Use a historical range of up to 10 years, with a preceding comparison range after 1899.");
  periods(f);
  return f;
}

export function periods({ from, to, grain }: Pick<Filters, "from" | "to" | "grain">) {
  const previous = { id: -1, start: shift(from, -dayCount(from, to)), end: shift(from, -1) };
  const current = { id: 0, start: from, end: to };
  const trend: Period[] = [];
  for (let start = from; start <= to;) {
    if (trend.length === 365) throw new ReportProblem("Select a coarser aggregation or a shorter range (maximum 365 trend points).");
    const next = date(start);
    if (grain === "day") next.setUTCDate(next.getUTCDate() + 1);
    if (grain === "week") next.setUTCDate(next.getUTCDate() + (8 - (next.getUTCDay() || 7)));
    if (grain === "month") next.setUTCMonth(next.getUTCMonth() + 1, 1);
    if (grain === "year") next.setUTCFullYear(next.getUTCFullYear() + 1, 0, 1);
    const end = shift(iso(next), -1);
    trend.push({ id: trend.length + 1, start, end: end < to ? end : to });
    start = iso(next);
  }
  return { current, previous, trend };
}

export type Aggregate = { bucket: number; metric: BaseMetric; unit: string; amount: string | null; sources: number; missing: number; latest: string | null; updated: string | null };
export type Measure = Omit<Aggregate, "metric"> & { metric: Metric };
export const value = (n: Decimal) => n.toDecimalPlaces(12).toFixed();
const ratio = (a: Decimal, b: Decimal, factor = 100) => b.gt(0) ? value(a.times(factor).div(b)) : null;

// Missing additive trade flows are treated as zero only when measuring a component of an observed P&L or cash report.
const optional = new Set<BaseMetric>(["revenue", "direct", "opex", "receivable", "payable", "receipts", "disbursements", "fulfilledPurchases"]);
export function measures(rows: Aggregate[]): Measure[] {
  const index = new Map(rows.map(r => [JSON.stringify([r.bucket, r.metric, r.unit]), r]));
  const result: Measure[] = [...rows];
  for (const metric of Object.keys(calculated).filter(isCalculated)) {
    const inputs = calculated[metric];
    const keys = new Map(rows.filter(r => inputs.some(m => m === r.metric)).map(r => [JSON.stringify([r.bucket, r.unit]), r]));
    for (const { bucket, unit } of keys.values()) {
      const parts = inputs.map(m => index.get(JSON.stringify([bucket, m, unit])));
      const missing = parts.reduce((n, r, i) => n + (r?.missing ?? Number(!optional.has(inputs[i]))), 0);
      const sources = parts.reduce((n, r) => n + (r?.sources ?? 0), 0);
      const latest = parts.flatMap(r => r?.latest ? [r.latest] : []).sort().at(-1) ?? null;
      const updated = parts.flatMap(r => r?.updated ? [r.updated] : []).sort().at(-1) ?? null;
      const [a, b, c] = parts.map(r => new D(r?.amount ?? 0));
      let amount = null;
      if (!missing && parts.every(r => !r || r.amount !== null)) {
        if (metric === "grossMargin") amount = ratio(a.minus(b), a);
        else if (metric === "operatingMargin") amount = ratio(a.minus(b).minus(c), a);
        else if (metric === "workingCapital") amount = value(a.plus(b).minus(c));
        else if (metric === "operating") amount = value(a.minus(b).minus(c));
        else if (metric === "turnover") amount = ratio(a, b.plus(c).div(2), 1);
        else if (metric === "utilization" || metric === "supplierFill") amount = ratio(a, b);
        else amount = value(a.minus(b));
      }
      result.push({ bucket, metric, unit, amount, sources, missing, latest, updated });
    }
  }
  return result;
}

export function change(current: string | null, previous: string | null, percentage = false) {
  if (current === null || previous === null) return null;
  const p = new D(previous), delta = new D(current).minus(p);
  return percentage ? ratio(delta, p.abs()) : value(delta);
}

export const percentMetrics = new Set<Metric>(["grossMargin", "operatingMargin", "supplierFill", "utilization"]);
export const displayUnit = (metric: Metric, unit: string) => percentMetrics.has(metric) ? "%" + (metric === "utilization" ? ` (${unit})` : "") : metric === "turnover" ? `× (${unit})` : unit;
export function insights(rows: Measure[]) {
  const prior = new Map(rows.filter(r => r.bucket === -1).map(r => [JSON.stringify([r.metric, r.unit]), r.amount]));
  return rows.filter(r => r.bucket === 0).flatMap(row => {
    if (row.amount === null) return [];
    const { metric, unit } = row, amount = new D(row.amount);
    const previous = prior.get(JSON.stringify([metric, unit])) ?? null;
    const delta = change(row.amount, previous, !percentMetrics.has(metric));
    const reasons: string[] = [];
    if ((metric === "cashFlow" || metric === "closingCash" || metric === "settlement") && amount.lt(0)) reasons.push("Below zero; review liquidity and coverage of recorded flows.");
    if ((metric === "reorder" || metric === "excess" || metric === "overdueAR" || metric === "overdueAP") && amount.gt(0)) reasons.push("Above zero; review the contributing records against the stated threshold.");
    if (metric === "utilization" && (amount.gte(90) || amount.lt(50))) reasons.push(amount.gte(90) ? "At least 90% of scheduled capacity is reserved." : "Less than 50% of scheduled capacity is reserved.");
    if (delta !== null) {
      const movement = new D(delta);
      if (((metric === "revenue" || metric === "volume") && movement.lte(-10)) ||
          ((metric === "opex" || metric === "direct" || metric === "overdueAR" || metric === "overdueAP") && movement.gte(10)))
        reasons.push(`Change of ${delta}% versus the preceding equal-length period crossed the 10% threshold.`);
      if ((metric === "grossMargin" || metric === "operatingMargin") && movement.lte(-5)) reasons.push(`Margin fell ${movement.abs().toFixed()} percentage points (threshold: 5).`);
    }
    return reasons.map(reason => ({ row, previous, reason }));
  });
}
