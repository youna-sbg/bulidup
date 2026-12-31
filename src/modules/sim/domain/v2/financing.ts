import type { RecordView, Values } from "@/modules/model/domain/catalog";
import { installmentRemaining } from "@/modules/model/domain/financing";
import { boundary, Calendar, D, known, money, shift } from "../v1/calendar";
import type { FacilityLeg, Inputs } from "../v1/types";

const components=["principal","interest","fee"] as const;
type Leg=FacilityLeg & {date:string; amount:InstanceType<typeof D>};
const byCode=(a:RecordView,b:RecordView)=>a.values.code.localeCompare(b.values.code,"en");

export function financingLedger({plan,facts}:Inputs,calendar:Calendar,gap:(reason:string)=>void) {
  const active=facts.filter(r=>!r.archived && r.values.basis==="fact");
  const facilities=active.filter(r=>r.kind==="facility").sort(byCode);
  const installments=group(active.filter(r=>r.kind==="installment"),"facility");
  const payments=group(active.filter(r=>r.kind==="repayment"),"installment");
  const end=boundary(plan,plan.periods);
  const extras=plan.earlyRepayments??[];
  for(const {facility} of extras) if(!facilities.some(r=>r.values.code===facility)) gap("Unknown factual facility "+facility);

  for(const {values:f} of facilities) {
    const assumptions=extras.filter(e=>e.facility===f.code).sort((a,b)=>a.date.localeCompare(b.date));
    if(f.state==="planned" || !known(f.drawn) || f.drawn>=end) {
      if(assumptions.length) gap("Early repayment requires a drawn facility within the horizon: "+f.code);
      if(f.state!=="planned" && !known(f.drawn)) gap("Missing actual draw date for facility "+f.code);
      continue;
    }
    const legs:Leg[]=[];
    const leg=(component:FacilityLeg["component"],origin:FacilityLeg["origin"],amount:string,date:string,installment?:string,repayment?:string)=>{
      if(new D(amount).gt(0)) legs.push({facility:f.code,component,origin,date,amount:new D(amount),...(installment?{installment}:{}),...(repayment?{repayment}:{})});
    };
    leg("draw","recorded",f.principal,f.drawn);
    const schedule=(installments.get(f.code)??[]).map(r=>r.values).sort((a,b)=>a.due.localeCompare(b.due)||a.code.localeCompare(b.code,"en"));
    const scheduleTotal=schedule.reduce((sum,s)=>sum.plus(s.principal),new D(0));
    if(!scheduleTotal.eq(f.principal)) gap("Explicit installment principal does not cover the facility principal: "+f.code);
    const open=schedule.map(s=>{
      const paid=payments.get(s.code)??[];
      const remaining=installmentRemaining(s,paid);
      for(const {values:r} of paid) for(const k of components) leg(k,"recorded",r[k],r.paid,s.code,r.code);
      return {s,remaining};
    });
    for(const e of assumptions) {
      if(e.date<plan.start || e.date>=end || e.date<f.drawn || f.state==="closed") {
        gap("Early repayment must fall within the run on an active drawn facility: "+f.code);continue;
      }
      const eligible=open.filter(({s})=>s.due>e.date);
      let amount=new D(e.principal);
      if(eligible.reduce((sum,row)=>sum.plus(row.remaining.principal),new D(0)).lt(amount)) {
        gap("Early repayment exceeds unallocated future scheduled principal on "+f.code+" · "+e.date);continue;
      }
      for(const {s,remaining} of eligible) {
        const applied=D.min(amount,remaining.principal);
        leg("principal","scenario",applied.toFixed(),e.date,s.code);
        remaining.principal=new D(remaining.principal).minus(applied).toFixed();
        amount=amount.minus(applied);
        if(amount.isZero()) break;
      }
    }
    for(const {s,remaining} of open) {
      if(components.every(k=>new D(remaining[k]).isZero())) continue;
      if(f.state==="closed") {gap("Closed facility has unsettled installment: "+f.code+" / "+s.code);continue;}
      let date=s.due;
      if(date<plan.start) {
        if(!known(plan.overdue)) {gap("Overdue installment "+s.code+" needs settlement timing");continue;}
        date=shift(plan.start,+plan.overdue);
      }
      for(const k of components) leg(k,"contract",remaining[k],date,s.code);
    }
    if(f.currency!==plan.currency) {
      if(assumptions.length || legs.some(l=>l.date>=plan.start)) gap("Different currency on facility "+f.code+" · expected "+plan.currency);
      continue;
    }
    // Reserve reporting cents for recorded payments first. A hypothetical advance
    // cannot change any recorded leg, even for sub-cent source allocations.
    const totals=new Map<FacilityLeg["component"],InstanceType<typeof D>>();
    const priority={recorded:0,scenario:1,contract:2};
    for(const {date,amount,...detail} of legs.sort((a,b)=>priority[a.origin]-priority[b.origin] || a.date.localeCompare(b.date))) {
      const previous=totals.get(detail.component)??new D(0),next=previous.plus(amount);
      totals.set(detail.component,next);
      const source=["Facility "+f.code,detail.installment,detail.repayment].filter(Boolean).join(" / ");
      calendar.book(source,`${detail.origin} ${detail.component}`,detail.component==="draw",money(next).minus(money(previous)),date,undefined,detail);
    }
  }
}

function group(records:RecordView[],key:keyof Values) {
  const result=new Map<string,RecordView[]>();
  for(const r of records.sort(byCode)) {
    const id=r.values[key];
    if(!result.has(id)) result.set(id,[]);
    result.get(id)!.push(r);
  }
  return result;
}
