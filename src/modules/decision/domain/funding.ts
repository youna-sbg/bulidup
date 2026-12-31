import type { z } from "zod";
import type { RecordView } from "@/modules/model/domain/catalog";
import { D, fmt, known } from "@/modules/sim/domain/v1/calendar";
import { project } from "@/modules/sim/domain/v1/project";
import type { Inputs } from "@/modules/sim/domain/v1/types";
import { AnalysisProblem, projectionWork, type specSchema } from "./analysis";
import { cashModel } from "./economics";

type Spec = z.infer<typeof specSchema>;
type Selection = NonNullable<Spec["funding"]>;
const fact=(r:RecordView)=>!r.archived && r.values.basis==="fact";
const order=(a:RecordView,b:RecordView)=>a.values.code<b.values.code?-1:a.values.code>b.values.code?1:0;

export function fundingOptions({plan,facts}:Inputs) {
  return facts.filter(r=>fact(r) && r.kind==="facility" && r.values.currency===plan.currency && known(r.values.drawn) && ["active","closed"].includes(r.values.state))
    .sort(order).map(({values:v})=>({code:v.code,name:v.name,drawn:v.drawn,maturity:v.maturity,currency:v.currency}));
}

export function compareFacility(selection:Selection, alternatives:Spec["alternatives"], sources:ReadonlyMap<string,{inputs:Inputs}>) {
  const baseline=sources.get(alternatives[0].run);
  if(!baseline) throw new AnalysisProblem("Missing baseline for the funding comparison.");
  const facts=baseline.inputs.facts.filter(fact), code=selection.facility;
  const facility=facts.find(r=>r.kind==="facility" && r.values.code===code);
  if(!facility || !fundingOptions(baseline.inputs).some(o=>o.code===code)) throw new AnalysisProblem("Select a drawn factual facility in the frozen baseline currency.");
  const terms=facility.values;
  const installments=facts.filter(r=>r.kind==="installment" && r.values.facility===code).sort(order);
  const ids=new Set(installments.map(r=>r.values.code));
  const repayments=facts.filter(r=>r.kind==="repayment" && ids.has(r.values.installment)).sort(order);
  if(!installments.length || !installments.reduce((n,r)=>n.plus(r.values.principal),new D(0)).eq(terms.principal)) throw new AnalysisProblem("Funding comparison requires a complete principal schedule.");
  let work=0;
  const scenarios=alternatives.map(alt=>{
    const source=sources.get(alt.run);
    if(!source) throw new AnalysisProblem("Missing scenario for the funding comparison.");
    const {plan}=source.inputs;
    if(!known(plan.opening) || plan.currency!==terms.currency || plan.start>terms.drawn) throw new AnalysisProblem("Use explicit opening cash before the facility draw, in its currency.");
    if((work+=projectionWork(source.inputs))>2_000_000) throw new AnalysisProblem("Funding comparison exceeds the frozen-fact projection budget.");
    const projection=project(source.inputs),end=projection.periods.at(-1)?.end;
    if(!end || end<terms.maturity || repayments.some(r=>r.values.paid>end) || installments.some(r=>r.values.due>end)) throw new AnalysisProblem("Extend the run horizon to cover the full facility schedule and payments.");
    if(projection.gaps.length) throw new AnalysisProblem("Resolve projection gaps before comparing funding: "+projection.gaps[0]);
    const events=projection.events.filter(e=>e.date>=plan.start && e.date<=end);
    if(events.some(e=>!e.facility && e.source==="Scenario" && ["Financing draw","Interest","Principal payment"].includes(e.category))) throw new AnalysisProblem("Remove anonymous financing drivers before comparing a named facility.");
    const schedule=events.filter(e=>e.facility===code), component=(k:string)=>schedule.filter(e=>e.component===k).reduce((n,e)=>n.plus(e.amount),new D(0));
    const postedPrincipal=fmt(new D(terms.principal));
    if(!component("draw").eq(postedPrincipal) || !component("principal").eq(postedPrincipal) || !schedule.some(e=>e.component==="draw" && e.date===terms.drawn)) throw new AnalysisProblem("The dated draw and principal payments must reconcile to the selected facility at ledger precision.");
    const {pv,ledger}=cashModel({...plan,discountRate:selection.discountRate});
    const legs=(es:typeof events)=>es.map(e=>({date:e.date,label:e.source,amount:e.flow==="in"?e.amount:new D(e.amount).neg().toFixed()}));
    const financed=ledger(legs(events)),self=ledger(legs(events.filter(e=>e.facility!==code)));
    const delta=pv(legs(schedule)).toDecimalPlaces(2),interest=component("interest"),fees=component("fee");
    const preferred=self.firstReserveBreach && financed.firstReserveBreach?"Neither":self.firstReserveBreach?"Financing":financed.firstReserveBreach?"Self-funding":delta.isZero()?"Tie":delta.gt(0)?"Financing":"Self-funding";
    return {...alt,start:plan.start,end,reserve:plan.reserve,schedule,interest:fmt(interest),fees:fmt(fees),financingCost:fmt(interest.plus(fees)),
      financingPVAdvantage:fmt(delta),preferred,financed,self};
  });
  return {method:"frozen-facility/1",discountRate:selection.discountRate,facility,installments,repayments,scenarios};
}
