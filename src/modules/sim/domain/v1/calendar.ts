import Decimal from "decimal.js";
import type { Plan, CashEvent, FacilityLeg } from "./types";

export const D = Decimal.clone({precision:64, rounding:Decimal.ROUND_HALF_EVEN});
export const money = (x:Decimal) => x.toDecimalPlaces(2);
export const fmt = (x:Decimal) => money(x).toFixed(2);
export const known = (v?:string): v is string => !!v && v!=="?";
export function shift(date:string,n:number,months=false) {
  const d=new Date(date+"T00:00:00Z");
  if (months) {
    const original=d.getUTCDate();
    d.setUTCMonth(d.getUTCMonth()+n,1);
    const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
    d.setUTCDate(Math.min(last,original));
  } else d.setUTCDate(d.getUTCDate()+n);
  return d.toISOString().slice(0,10);
}
export const days = (a:string,b:string) => (Date.parse(b)-Date.parse(a))/86400000+1;
export const boundary = (p:Plan,i:number) => shift(p.start,i*(p.frequency==="week"?7:1),p.frequency==="month");
type Open = { issue:string; due?:string; amount:Decimal; incoming:boolean };

export class Calendar {
  events:CashEvent[]=[];
  open:Open[]=[];
  cash:Decimal|null;
  constructor(readonly plan:Plan) {
    this.cash=known(plan.opening)?new D(plan.opening):null;
  }
  book(source:string,category:string,incoming:boolean,amount:Decimal,date?:string,issue?:string,leg?:FacilityLeg) {
    amount=money(amount);
    if(amount.isZero()) return;
    if (issue) this.open.push({issue,due:date,incoming,amount});
    if (date && date>=this.plan.start) this.events.push({source,category,flow:incoming?"in":"out",amount:fmt(amount),date,...leg});
  }
  close(start:string,end:string,stockValue:Decimal|null) {
    let incoming=new D(0),outgoing=new D(0),ar=new D(0),ap=new D(0);
    for(const entry of this.open) {
      if(entry.issue>end || (entry.due && entry.due<=end)) continue;
      if(entry.incoming) ar=ar.plus(entry.amount); else ap=ap.plus(entry.amount);
    }
    const daily=new Map<string,Decimal>();
    for(const e of this.events) {
      if(e.date<start || e.date>end) continue;
      if(e.flow==="in") incoming=incoming.plus(e.amount); else outgoing=outgoing.plus(e.amount);
      const balance=daily.get(e.date)??new D(0);
      daily.set(e.date,e.flow==="in"?balance.plus(e.amount):balance.minus(e.amount));
    }
    let low=this.cash;
    if(this.cash && low) for(const date of [...daily.keys()].sort()) {
      this.cash=this.cash.plus(daily.get(date)!);
      low=D.min(low,this.cash);
    }
    return {inflow:fmt(incoming),outflow:fmt(outgoing),cash:this.cash?fmt(this.cash):null,
      minimum:low?fmt(low):null,pressure:low?low.lt(this.plan.reserve):null,
      receivable:fmt(ar),payable:fmt(ap),workingCapital:stockValue?fmt(ar.plus(stockValue).minus(ap)):null};
  }
}
