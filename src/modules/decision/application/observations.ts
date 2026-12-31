import { closingCounts } from "@/modules/bi/application/matched-stock";
import { recordedMetric } from "@/modules/bi/application/service";
import { change, metricNames, today } from "@/modules/bi/domain/report";
import type { Transaction } from "@/server/auth/access";

export type ComparisonWindow = { from: string; to: string; currency: string; item: string; variant: string; unit: string; forecast: string | null };
export type ActualMetric = "revenue" | "operating" | "inventory";
export async function observe(tx: Transaction, org: string, scope: ComparisonWindow, metric: ActualMetric) {
  const {from,to,currency,item,variant,unit} = scope;
  const result = {from,to,currency,metric,unit:metric === "inventory" ? unit : currency, value:null as string|null,
    forecast:scope.forecast, delta:null as string|null, sources:0, latest:null as string|null, method:""};
  if (to > today()) return {...result,method:"The observation window has not closed. No outcome is asserted."};
  if (metric !== "inventory") {
    const row = await recordedMetric(tx,org,from,to,currency,metric);
    return {...result,value:row?.amount ?? null,sources:row?.sources ?? 0,latest:row?.latest ?? null,
      method:metricNames[metric][1] + " Organization-wide recorded context; not an attributable item-level outcome. No forecast error computed."};
  }
  const [r]=await closingCounts(tx,org,item,variant,unit,[to]);
  return {...result,value:r.amount,delta:change(r.amount,scope.forecast),sources:r.n,latest:r.n?to:null,
    method:"Actual minus selected normal-plan closing units. Requires exactly one factual count per known location on the horizon end date for the same item, variant and unit; not proof the plan caused the outcome."};
}
