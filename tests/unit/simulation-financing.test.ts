import type { Kind, RecordView, Values } from "@/modules/model/domain/catalog";
import { engines } from "@/modules/sim/domain/engines";
import { project } from "@/modules/sim/domain/v1/project";
import { blankPlan, engineVersion, schema } from "@/modules/sim/domain/v1/types";

const plan={...blankPlan(),name:"Debt service",start:"2028-01-01",periods:2,frequency:"month" as const,
  opening:"100",currency:"USD",item:"ITEM"};
function fact(kind:Kind,code:string,values:Values):RecordView {
  return {kind,values:{basis:"fact",code,...values},version:1,archived:false,created:"",updated:"",sourceRow:null,batch:null};
}
const item=fact("item","ITEM",{kind:"service",unit_cost:"0",currency:"USD"});
const facility=fact("facility","LOAN",{principal:"100",currency:"USD",starts:"2027-12-01",maturity:"2028-02-29",drawn:plan.start,
  rate_type:"variable",variable_terms:"Review at maturity",annual_rate:"10",frequency:"monthly",grace_end:"",balloon:"60",state:"active"});
const i1=fact("installment","I1",{facility:"LOAN",due:"2028-01-31",principal:"40",interest:"8",fee:"2"});
const i2=fact("installment","I2",{facility:"LOAN",due:"2028-02-29",principal:"60",interest:"4",fee:"1"});
const paid=fact("repayment","P",{installment:"I1",paid:"2028-02-10",principal:"15",interest:"3",fee:"0"});
const facts=[item,facility,i1,i2,paid];
const change=(r:RecordView,values:Values)=>({...r,values:{...r.values,...values}});

test("book dated draw, actual allocations and only residual due components, independently of order",()=>{
  const result=project({plan,facts});
  expect(project({plan,facts:[...facts].reverse()})).toEqual(result);
  expect(result.gaps).toEqual([]);
  expect(result.periods[0]).toMatchObject({inflow:"100.00",outflow:"32.00",cash:"168.00",operating:"0.00",payable:"0.00"});
  expect(result.periods[1]).toMatchObject({outflow:"83.00",cash:"85.00"});
  expect(result.events.find(e=>e.repayment==="P" && e.component==="interest")).toMatchObject({date:"2028-02-10",amount:"3.00",facility:"LOAN",installment:"I1",origin:"recorded"});
  expect(result.events.find(e=>e.installment==="I1" && e.origin==="contract" && e.component==="principal")?.amount).toBe("25.00");
});

test("opening cash excludes historical draw and actuals; overdue residuals need explicit timing",()=>{
  const oldFacts=[item,change(facility,{drawn:"2027-12-01"}),change(i1,{due:"2027-12-20"}),i2,change(paid,{paid:"2027-12-19"})];
  const partial=project({plan,facts:oldFacts});
  expect(partial.gaps.join()).toMatch(/Overdue installment I1/);
  const result=project({plan:{...plan,overdue:"2"},facts:oldFacts});
  expect(result.gaps).toEqual([]);
  expect(result.periods[0]).toMatchObject({inflow:"0.00",outflow:"32.00",cash:"68.00"});
  expect(result.events[0]).toMatchObject({date:"2028-01-03",origin:"contract"});
});

test("early repayment moves future unallocated principal only; never reprice a balloon or infer savings",()=>{
  const advance={facility:"LOAN",date:"2028-01-15",principal:"45"};
  const early=project({plan:{...plan,earlyRepayments:[advance]},facts});
  expect(early.gaps).toEqual([]);
  expect(early.events.filter(e=>e.origin==="scenario").map(e=>[e.installment,e.amount])).toEqual([["I1","25.00"],["I2","20.00"]]);
  const base=project({plan,facts});
  expect(early.periods[0].cash).toBe("148.00");
  expect(early.summary.cash).toEqual(base.summary.cash);
  expect(early.events.filter(e=>e.component!=="principal" || e.origin==="recorded")).toEqual(base.events.filter(e=>e.component!=="principal" || e.origin==="recorded"));
  for(const patch of [{facility:"UNKNOWN"},{principal:"86"},{date:"2028-03-01"}]) {
    const rejected=project({plan:{...plan,earlyRepayments:[{...advance,...patch}]},facts});
    expect(rejected.gaps.length).toBeGreaterThan(0);
    expect(rejected.events).toEqual(base.events);
  }
  expect(schema.safeParse({...plan,earlyRepayments:[{...advance,principal:"0"}]}).success).toBe(false);
});

test("undrawn facilities and nonfacts have no cash legs; incomplete contracts and mixed currencies are explicit gaps",()=>{
  const absent=project({plan,facts:[item,change(facility,{state:"planned",drawn:""}),i1,i2]});
  expect(absent.gaps).toEqual([]);expect(absent.events).toEqual([]);
  const incomplete=project({plan,facts:[item,facility,change(i1,{basis:"forecast"}),{...i2,archived:true}]});
  expect(incomplete.gaps.join()).toMatch(/installment principal/);expect(incomplete.events.map(e=>e.component)).toEqual(["draw"]);
  const foreign=project({plan,facts:[item,change(facility,{currency:"EUR"}),i1,i2]});
  expect(foreign.gaps.join()).toMatch(/Different currency/);expect(foreign.events).toEqual([]);
});

test("sub-cent allocations reconcile to the rounded principal, without a phantom cent",()=>{
  const result=project({plan,facts:[item,change(facility,{principal:"1.005"}),change(i1,{principal:"1.005",interest:"0",fee:"0"}),
    change(paid,{paid:"2028-01-15",principal:"0.015",interest:"0"})]});
  expect(result.gaps).toEqual([]);
  expect(result.events.map(e=>e.amount)).toEqual(["1.00","0.02","0.98"]);
  expect(result.summary.cash).toBe("100.00");
});

test("advancing sub-cent contractual allocations cannot change the rounded amount of a later actual",()=>{
  const fractional=[item,change(facility,{principal:"1.02"}),change(i1,{principal:"0.005",interest:"0",fee:"0"}),
    change(i2,{principal:"1.015",interest:"0",fee:"0"}),change(paid,{installment:"I2",principal:"0.015",interest:"0"})];
  const base=project({plan,facts:fractional});
  const early=project({plan:{...plan,earlyRepayments:[{facility:"LOAN",date:"2028-01-15",principal:"0.01"}]},facts:fractional});
  expect(early.gaps).toEqual([]);
  expect(early.summary.cash).toBe(base.summary.cash);
  expect(early.events.filter(e=>e.origin==="recorded")).toEqual(base.events.filter(e=>e.origin==="recorded"));
  expect(early.events.find(e=>e.repayment==="P")?.amount).toBe("0.02");
});

test("pinned /1 replay keeps financing facts out of every trial; /2 includes them",async()=>{
  const stochastic={...plan,trials:4,base:{expenses:"0"},variables:[{key:"fixed" as const,from:1,to:2,distribution:"uniform" as const,min:"1",max:"10",center:"",deviation:""}]};
  const checkpoint=async()=>{};
  const old=engines.get("period-ledger/1")!,current=engines.get(engineVersion)!;
  const replay=await old({plan:stochastic,facts},checkpoint);
  expect(replay).toEqual(await current({plan:stochastic,facts:[item]},checkpoint));
  const fresh=await current({plan:stochastic,facts},checkpoint);
  expect(fresh.summary.cash).toBe("85.00");
  expect(fresh.uncertainty?.cash.samples).toEqual(replay.uncertainty!.cash.samples.map(n=>(Number(n)-15).toFixed(2)));
});
