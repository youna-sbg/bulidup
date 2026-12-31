import Decimal from "decimal.js";
import { engineVersion, type Period, type Plan } from "@/modules/sim/domain/v1/types";
import { forecastFields, forecastKeys } from "./forecast";
import type { ForecastObservation } from "../infrastructure/actuals";

const D=Decimal.clone({precision:64,rounding:Decimal.ROUND_HALF_EVEN});
// V2 adds financing cash legs; the measured stock, cost, demand and capacity definitions are unchanged.
export const comparableEngine = (version:string) => version === "period-ledger/1" || version === engineVersion;
function score(rows: {eligible:boolean;error:string|null}[]) {
  const eligible=rows.filter(r=>r.eligible).length, errors=rows.flatMap(r=>r.error===null?[]:[new D(r.error).abs()]);
  return {eligible,matched:errors.length,mae:errors.length?errors.reduce((a,b)=>a.plus(b)).div(errors.length).toDecimalPlaces(12).toFixed():null};
}
export function evaluateStock(periods:{start:string;end:string;inventory:string|null}[], counts:{day:string;amount:string|null;n:number}[], finished:string, today:string, unit:string|null, comparable=true) {
  const byDay=new Map(counts.map(r=>[r.day,r]));
  const rows=periods.map(p=>{
    const closed=p.end<today, count=closed?byDay.get(p.end):undefined;
    const eligible=comparable && closed && p.inventory!==null && unit!==null && finished.slice(0,10)<p.start;
    const actual=count?.amount??null;
    const error=eligible && actual!==null?new D(actual).minus(p.inventory!).toFixed():null;
    return {end:p.end,predicted:p.inventory,actual,error,eligible,sources:count?.n??0};
  });
  return {unit,rows,...score(rows),
    method:comparable?"Closing inventory only. Coverage is matched periods / eligible periods. MAE is mean absolute error in inventory units. Score only closed periods starting after the run finished, for the same item, variant and unit with one factual end-date count per known location. Retrospective scenarios are not prospective predictions.":"No score: incomplete projection or unsupported simulation version."};
}

const methods = {
  demand: "Booked demand: confirmed or fulfilled sales line quantity by scheduled delivery (not booking date or measured consumption), same item, variant, unit and currency.",
  fixed: "Organization-wide fixed and indirect factual expenses by incurred date in the run currency, matching the simulator's fixed cost bucket.",
  variable: "Organization-wide variable and direct factual expenses by incurred date in the run currency, matching the simulator's variable cost bucket.",
  capacity: "Scheduled output capacity, not measured production: one selected resource, prorated available less reserved, divided by the frozen period's resource units per output (rounded down to six places).",
} as const;
const unsupported = {
  revenue: "Simulated sales value on delivery is not issued invoice revenue; invoices have no canonical item/variant allocation.",
  volume: "Fulfilled status has no verified fulfillment date or measured delivered quantity.",
  utilization: "Reservations are not actual output or measured utilization.",
  cogs: "Direct expenses do not measure sold units at the scenario unit cost.",
  gross: "Neither recognized item revenue nor matching cost of goods sold is observed.",
  payroll: "Employee rates are not hours worked or recorded payroll.",
  operating: "Item sales and modeled COGS/payroll combined with organization costs do not match the report's operating profit.",
  inflow: "Invoice receipts exclude financing and other modeled cash inflows.",
  outflow: "Supplier payments exclude payroll, financing and other modeled cash outflows.",
  cash: "Scenario opening cash and flows are not bound to a canonical cash account.",
  minimum: "There is no matched cash account and observed daily balance path for this run.",
  receivable: "Modeled trade and scenario claims are not a matched population of issued sales invoices.",
  payable: "Simulated supplier, expense and payroll obligations do not match issued purchase invoices.",
  workingCapital: "Modeled obligations and single-item stock do not match organization-wide trade working capital.",
} satisfies Record<Exclude<keyof typeof forecastFields,keyof typeof methods|"inventory">,string>;

export function evaluateMetrics(plan:Plan, periods:Period[], observations:ForecastObservation[], context:{
  finished:string; today:string; unit:string|null; resourceUnit:string|null; engine:string; complete:boolean;
}) {
  const {unit,resourceUnit,finished,today}=context;
  const index=new Map(observations.map(r=>[`${r.bucket}:${r.metric}`,r]));
  return forecastKeys.filter(k=>k!=="inventory").map(metric=>{
    const physical=metric==="demand"||metric==="volume"||metric==="capacity";
    const displayUnit=physical?unit:metric==="utilization"?"%":plan.currency;
    if (metric in unsupported) return {metric,unit:displayUnit,method:null,reason:unsupported[metric as keyof typeof unsupported],rows:[],...score([])};
    const key=metric as keyof typeof methods;
    const reason=!comparableEngine(context.engine)?"Unrecognized simulation metric definitions."
      :!context.complete?"Incomplete run: these projections may use placeholders for missing inputs."
      :physical&&!unit?"Missing frozen factual item unit."
      :key==="capacity"&&(!plan.resource||!resourceUnit)?"No selected resource with a frozen capacity unit.":null;
    const rows=reason?[]:periods.map((p,i)=>{
      const setting=(key:"capacity"|"resourceUse")=>plan.changes.find(c=>c.key===key&&c.from<=i+1&&c.to>=i+1)?.value??plan.base[key];
      const use=setting("resourceUse");
      const blocked=finished.slice(0,10)>=p.start?"Run did not finish before this period."
        :p.end>=today?"Period is not closed (UTC)."
        :key==="capacity"&&(setting("capacity")||!use)?"Direct output limit or missing resource conversion; no matching schedule basis."
        :p[key]===null?"No projected value.":null;
      const obs=blocked?undefined:index.get(`${i}:${key}`);
      const actual=obs?.amount==null?null:key==="capacity"?new D(obs.amount).div(use!).toDecimalPlaces(6,D.ROUND_DOWN).toFixed():obs.amount;
      const error=actual!==null?new D(actual).minus(p[key]!).toFixed():null;
      return {start:p.start,end:p.end,predicted:p[key],actual,error,eligible:!blocked,sources:obs?.sources??0,latest:obs?.latest??null,
        example:obs?.example??null,reason:blocked??(actual!==null?null:obs?"Incomplete or ambiguous dated evidence.":"No matching factual observations in the frozen scope and units.")};
    });
    return {metric,unit:displayUnit,method:methods[key],reason,rows,...score(rows)};
  });
}
