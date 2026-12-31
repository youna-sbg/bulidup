import { z } from "zod";
import Decimal from "decimal.js";
import type { RecordView } from "@/modules/model/domain/catalog";

export const engineVersion = "period-ledger/2";
export const labels = {
  demand:"Extra sales demand · units", price:"List price / unit", discount:"Discount %", unitCost:"Cost / unit",
  variable:"Extra variable cost / unit", fixed:"Fixed operating cost", replenish:"Replenishment · units",
  capacity:"Capacity · output units", resourceUse:"Resource units per output", staffing:"Staff count", hours:"Hours per employee", wage:"Hourly cost",
  collection:"Customer terms · days", supplier:"Supplier terms · days", delay:"Extra collection delay · days",
  payDelay:"Extra supplier delay · days", expenses:"Expense lag · days", payroll:"Payroll lag · days",
  financing:"Financing draw", repayment:"Loan payment", interest:"Interest included in payment",
};
export type Driver = keyof typeof labels;
export const drivers = Object.keys(labels) as Driver[];
export const integral = new Set<Driver>(["staffing","collection","supplier","delay","payDelay","expenses","payroll"]);
const driver = z.enum(drivers as [Driver,...Driver[]]);
const decimal = z.string().regex(/^\d{1,15}(\.\d{1,6})?$/, "Use a nonnegative decimal with up to 6 places");
const signed = z.string().regex(/^-?\d{1,15}(\.\d{1,6})?$/, "Enter a decimal amount");
const optional = decimal.or(z.literal(""));
const step = z.object({ key:driver, from:z.number().int().positive(), to:z.number().int().positive() });
const variable = step.extend({
  distribution:z.enum(["uniform","triangular","normal"]), min:decimal,max:decimal,
  center:optional, deviation:optional,
}).strict();
export const schema = z.strictObject({
  name:z.string().trim().min(1).max(100), start:z.iso.date().refine(d=>d>="1900-01-01" && d<"9900-01-01"),
  periods:z.number().int().min(1).max(120), frequency:z.enum(["month","week","day"]),
  currency:z.string().regex(/^[A-Z]{3}$/).refine(c=>Intl.supportedValuesOf("currency").includes(c),"Invalid currency"),
  item:z.string().min(1),variant:z.string(),resource:z.string(),customer:z.string(),supplier:z.string(),
  opening:signed.or(z.literal("")), reserve:signed, stock:optional, overdue:optional,
  base:z.partialRecord(driver,optional),
  changes:z.array(step.extend({value:decimal}).strict()).max(100),
  earlyRepayments:z.array(z.strictObject({facility:z.string().regex(/^[A-Z0-9][A-Z0-9._-]{0,63}$/),date:z.iso.date(),
    principal:z.string().regex(/^\d{1,15}(\.\d{1,2})?$/).refine(v=>Number(v)>0,"Enter positive principal")})).max(100).optional(),
  variables:z.array(variable).max(20), trials:z.number().int().min(1).max(5000),
  seed:z.number().int().min(0).max(4294967295),
}).superRefine((p,ctx)=>{
  const error=(message:string)=>ctx.addIssue({code:"custom",message});
  function check(k:Driver,v:string) {
    if (!v || !decimal.safeParse(v).success) return;
    if (k==="resourceUse" && new Decimal(v).isZero()) error("Resource units per output must be positive");
    if (k==="discount" && new Decimal(v).gt(100)) error("Discount cannot exceed 100%");
    if (integral.has(k) && (!Number.isInteger(+v) || +v>36500)) error(labels[k]+" requires a whole number up to 36500");
  }
  for(const key of drivers) check(key,p.base[key]??"");
  if (p.overdue) check("delay",p.overdue);
  for (const list of [p.changes,p.variables]) list.forEach((s,i)=>{
    if (s.from>s.to || s.to>p.periods) error("Period ranges must fit the horizon");
    if (list.slice(0,i).some(other=>other.key===s.key && other.from<=s.to && other.to>=s.from))
      error("Overlapping ranges for "+labels[s.key]);
  });
  for (const c of p.changes) check(c.key,c.value);
  for (const v of p.variables) {
    if (![v.min,v.max,v.center,v.deviation].every(value=>optional.safeParse(value).success)) continue;
    check(v.key,v.min);check(v.key,v.max);
    if (new Decimal(v.min).gte(v.max)) error("Minimum must be below maximum");
    if (v.distribution!=="uniform" && (!v.center || new Decimal(v.center).lt(v.min) || new Decimal(v.center).gt(v.max)))
      error("Mean or mode must be within bounds");
    if (v.distribution==="normal" && (!v.deviation || new Decimal(v.deviation).lte(0))) error("Standard deviation must be positive");
  }
  if (p.variables.length && (p.trials<2 || p.trials*p.periods>60000)) error("Use at least two trials and at most 60,000 trial periods");
});
export type Plan = z.infer<typeof schema>;
export type Variable = Plan["variables"][number];
export type Inputs = {plan:Plan; facts:RecordView[]};
export type FacilityLeg = {facility:string; installment?:string; repayment?:string; component:"draw"|"principal"|"interest"|"fee";
  origin:"recorded"|"contract"|"scenario"};
export type CashEvent = {date:string; source:string; category:string; flow:"in"|"out"; amount:string} & Partial<FacilityLeg>;
export type Period = {
  start:string; end:string; demand:string; volume:string; lost:string; inventory:string|null;
  capacity:string|null; utilization:string|null; revenue:string; cogs:string; gross:string;
  fixed:string; variable:string; payroll:string; operating:string; purchases:string;
  inflow:string; outflow:string; cash:string|null; minimum:string|null; pressure:boolean|null;
  receivable:string; payable:string; workingCapital:string|null; staff:string;
};
export type Summary = {revenue:string; operating:string; cash:string|null; minimum:string|null; pressure:boolean|null};
export type Projection = {periods:Period[]; events:CashEvent[]; gaps:string[]; summary:Summary};
export type Stats = {mean:string; median:string; p05:string; p95:string; samples:string[]};
export type Result = Projection & { uncertainty?:{
  revenue:Stats; operating:Stats; cash:Stats; minimum:Stats; breachPercent:string; trials:number;
}};
export function blankPlan():Plan {
  return {name:"",start:"",periods:12,frequency:"month",currency:"",item:"",variant:"",customer:"",supplier:"",resource:"",
    opening:"",stock:"",reserve:"0",overdue:"",base:{},changes:[],variables:[],trials:250,seed:1};
}
