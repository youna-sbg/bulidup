import Decimal from "decimal.js";
import type { Plan, Summary } from "./v1/types";

export type Comparable = {baseline:string; snapshot:string; engine:string; plan:Plan; summary:Summary};
export function compatible(a:Comparable,b:Comparable) {
  return a.baseline===b.baseline && a.snapshot===b.snapshot && a.engine===b.engine &&
    (["item","variant","currency","frequency","periods","start","opening"] as const)
      .every(k=>a.plan[k]===b.plan[k]);
}
const Exact=Decimal.clone({precision:64});
export function difference(base:Comparable,alternative:Comparable) {
  if(!compatible(base,alternative)) throw new Error("Incompatible baseline");
  const delta=(key:"revenue"|"operating"|"cash"|"minimum")=>{
    const a=base.summary[key],b=alternative.summary[key];
    return a===null||b===null?null:new Exact(b).minus(a).toFixed(2);
  };
  return {revenue:delta("revenue"),operating:delta("operating"),cash:delta("cash"),minimum:delta("minimum")};
}
