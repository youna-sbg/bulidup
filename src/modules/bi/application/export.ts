import { displayUnit, metricNames, type Measure, type Period } from "../domain/report";
import { forecastFields, forecastKeys, type Forecast } from "../domain/forecast";

const cell = (input: string | number | null) => {
  let text = String(input ?? "");
  if (/^\s*[=+\-@\t\r\n]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
};
const csv = (rows: (string | number | null)[][]) => rows.map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";

export function reportCsv(rows: Measure[], calendar: { current: Period; previous: Period; trend: Period[] }) {
  const periods = new Map([calendar.current, calendar.previous, ...calendar.trend].map(p => [p.id, p]));
  return csv([
    ["Basis", "Period type", "Start", "End", "Metric", "Unit", "Value", "Source contributions", "Missing inputs", "Last source date", "Last source update", "Method"],
    ...rows.map(r => {
      const p = periods.get(r.bucket)!;
      return ["Calculated from facts", r.bucket === 0 ? "Current" : r.bucket === -1 ? "Previous" : "Trend",
        p.start, p.end, metricNames[r.metric][0], displayUnit(r.metric, r.unit), r.amount,
        r.sources, r.missing, r.latest, r.updated, metricNames[r.metric][1]];
    }),
  ]);
}

export function forecastCsv(f: Forecast) {
  return csv([
    ["Basis", "Run", "Revision", "Scenario", "Status", "Item", "Variant", "Currency", "Start", "End", "Calculated", "Snapshot date", "Last observation",
      "Engine", "Input digest", "Snapshot digest", "Assumptions", "Limitations", ...forecastKeys.map(k => forecastFields[k])],
    ...f.periods.map(p => ["Saved simulation projection", f.choice.id, f.inputs.revision, f.choice.name, f.choice.status, f.plan.item, f.plan.variant,
      f.plan.currency, p.start, p.end, f.choice.finished, f.inputs.captured, f.inputs.cutoff, f.inputs.engine, f.inputs.digest,
      f.inputs.snapshotDigest, JSON.stringify(f.plan), f.gaps.join("; "), ...forecastKeys.map(k => p[k])]),
  ]);
}
