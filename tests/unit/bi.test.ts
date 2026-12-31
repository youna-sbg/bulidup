import { change, insights, measures, parseFilters, periods, type Aggregate, type BaseMetric } from "@/modules/bi/domain/report";
import { demandObservations, demandReference, snapshotCutoff } from "@/modules/bi/domain/forecast";
import type { Kind, RecordView, Values } from "@/modules/model/domain/catalog";

const row = (metric: BaseMetric, amount: string | null, bucket = 0, unit = "USD"): Aggregate => ({
  bucket, metric, unit, amount, sources: 1, missing: amount === null ? 1 : 0, latest: "2025-01-31", updated: null,
});

test("P&L and inventory preserve decimal precision and missing inputs", () => {
  const rows = measures([row("revenue", "100000000000000000.100001"), row("direct", "100000000000000000.000000"),
    row("opex", "0.000002"), row("receivable", "26"), row("payable", "21"), row("inventoryValue", null),
    row("openingValue", "20"), row("available", "3", 0, "labor: hours"), row("reserved", "1", 0, "labor: hours")]);
  const get = (key: string) => rows.find(r => r.metric === key)?.amount;
  expect(get("gross")).toBe("0.100001");
  expect(get("operating")).toBe("0.099999");
  expect(get("workingCapital")).toBeNull();
  expect(get("turnover")).toBeNull();
  expect(get("utilization")).toBe("33.333333333333");
  expect(change("0.2", "0.1", true)).toBe("100");
  expect(change("1", "0", true)).toBeNull();
  expect(measures([])).toEqual([]);
});

test("calendar clips buckets and compares an immediately preceding equal-length period", () => {
  const week = periods({ from: "2024-02-28", to: "2024-03-05", grain: "week" });
  expect(week.previous).toEqual({ id: -1, start: "2024-02-21", end: "2024-02-27" });
  expect(week.trend).toEqual([{ id: 1, start: "2024-02-28", end: "2024-03-03" }, { id: 2, start: "2024-03-04", end: "2024-03-05" }]);
  expect(periods({ from: "2024-12-31", to: "2025-01-01", grain: "year" }).trend[0].end).toBe("2024-12-31");
  expect(periods({ from: "2024-02-28", to: "2024-03-01", grain: "day" }).trend[1].start).toBe("2024-02-29");
  expect(periods({ from: "2024-02-28", to: "2024-03-01", grain: "month" }).trend[0].end).toBe("2024-02-29");
  expect(() => parseFilters({ from: "2024-01-01", to: "2024-12-31", grain: "day" }, "USD", "2025-01-01")).toThrow(/365/);
  expect(() => parseFilters({ to: "2025-01-02" }, "USD", "2025-01-01")).toThrow(/historical/);
});

test("alerts use measured thresholds and avoid comparisons with missing data", () => {
  const signals = insights(measures([row("revenue", "90"), row("revenue", "100", -1),
    row("direct", "20"), row("direct", "10", -1), row("opex", null), row("closingCash", "-0.01"), row("overdueAR", "0")]));
  expect(signals.map(s => s.row.metric)).toEqual(["revenue", "direct", "closingCash", "grossMargin"]);
  expect(signals[0]).toMatchObject({ previous: "100", reason: expect.stringContaining("-10%") });
});

test("forecasts use frozen, past, matched factual demand and do not fill missing months", () => {
  const record = (kind: Kind, values: Values): RecordView => ({ kind, values: { basis: "fact", ...values }, version: 1,
    archived: false, created: "2025-07-01", updated: "2025-07-01", batch: null, sourceRow: null });
  const plan = { item: "A", variant: "", start: "2025-10-01" };
  const facts = Array.from({ length: 6 }, (_, i) => [
    record("order", { code: `O${i}`, direction: "sale", state: "fulfilled", ordered: `2025-0${i + 1}-01` }),
    record("line", { order_ref: `O${i}`, item: "A", quantity: `${i}.1` }),
    record("line", { order_ref: `O${i}`, item: "A", variant: "OTHER", quantity: "100" }),
    record("line", { order_ref: `O${i}`, item: "A", quantity: "100", basis: "assumption" }),
  ]).flat();
  facts.push(record("invoice", { state: "issued", issued: "2025-09-01" }));
  expect(snapshotCutoff(facts, plan.start, "2025-07-01")).toBe("2025-06-01");
  expect(demandReference(demandObservations(facts, plan, "2025-07-01"))).toEqual({ median: "2.6", min: "0.1", max: "5.1" });
  expect(demandReference(demandObservations(facts.slice(4), plan, "2025-07-01"))).toBeNull();
});
