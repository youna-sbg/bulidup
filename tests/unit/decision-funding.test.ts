import { compareFacility, fundingOptions } from "@/modules/decision/domain/funding";
import type { RecordView } from "@/modules/model/domain/catalog";
import { blankPlan, type Inputs } from "@/modules/sim/domain/v1/types";

const row=(kind:RecordView["kind"],code:string,fields:Record<string,string>):RecordView=>({kind,values:{basis:"fact",code,name:code,...fields},version:3,archived:false,created:"",updated:"",sourceRow:2,batch:"import"});
const date=(i:number)=>`2029-01-0${i}`;
const draw=row("facility","BANK",{currency:"USD",starts:date(1),drawn:date(2),maturity:date(5),principal:"100",rate_type:"fixed",annual_rate:"10",state:"active",frequency:"custom"});
const installment=row("installment","DUE",{facility:"BANK",due:date(5),principal:"100",interest:"3",fee:"2"});
const paid=row("repayment","EARLY",{installment:"DUE",paid:date(3),principal:"20",interest:"1",fee:"0.50"});
const inputs:Inputs={plan:{...blankPlan(),name:"Fund project",currency:"USD",opening:"160",reserve:"0",start:date(1),periods:5,frequency:"day",item:"S"},
  facts:[draw,installment,paid,row("item","S",{kind:"service",currency:"USD",unit_cost:"0"}),row("commitment","BUY",{starts:date(2),ends:date(2),frequency:"weekly",amount:"150",currency:"USD",direction:"outflow"})]};
const spec=[{name:"Contract",run:"original"},{name:"Advance",run:"branch"}];
function compare(a=inputs,b:Inputs={...a,plan:{...a.plan,earlyRepayments:[{facility:"BANK",date:date(4),principal:"30"}]}},discountRate="0") {
  return compareFacility({facility:"BANK",discountRate},spec,new Map([["original",{inputs:a}],["branch",{inputs:b}]]));
}

test("compares identical activity using only frozen dated debt events, including partial actual and projected early payments",()=>{
  const evidence=compare(),[base,branch]=evidence.scenarios;
  expect(evidence).toMatchObject({facility:draw,installments:[installment],repayments:[paid]});
  expect(base).toMatchObject({interest:"3.00",fees:"2.00",financingCost:"5.00",financingPVAdvantage:"-5.00",preferred:"Self-funding",self:{ending:"10.00",minimum:"10.00"},financed:{ending:"5.00",minimum:"5.00"}});
  expect(branch.self).toEqual(base.self);
  expect(branch.schedule).toEqual(expect.arrayContaining([
    expect.objectContaining({date:date(2),component:"draw",amount:"100.00"}),expect.objectContaining({date:date(3),component:"fee",repayment:"EARLY",amount:"0.50"}),
    expect.objectContaining({date:date(4),component:"principal",origin:"scenario",amount:"30.00"}),expect.objectContaining({date:date(5),component:"principal",origin:"contract",amount:"50.00"}),
    expect.objectContaining({date:date(5),component:"interest",amount:"2.00"}),expect.objectContaining({date:date(5),component:"fee",amount:"1.50"})]));
  expect(branch.financed.ending).toBe(base.financed.ending);
  expect(compare()).toEqual(evidence);
  const [scheduled,advanced]=compare(undefined,undefined,"100").scenarios;
  expect(Number(advanced.financingPVAdvantage)).toBeLessThan(Number(scheduled.financingPVAdvantage));
});

test("rejects missing or ineligible facilities, pre-existing debt, truncated schedules and unidentified scenario financing",()=>{
  const missing={...inputs,facts:inputs.facts.filter(r=>r.kind!=="facility")};
  expect(()=>compare(missing)).toThrow(/drawn factual facility/);
  expect(fundingOptions({...inputs,facts:[{...draw,archived:true},{...draw,values:{...draw.values,basis:"assumption"}},{...draw,values:{...draw.values,state:"planned"}}]})).toEqual([]);
  expect(()=>compare({...inputs,plan:{...inputs.plan,start:date(3)}})).toThrow(/opening cash/);
  expect(()=>compare({...inputs,plan:{...inputs.plan,periods:4}})).toThrow(/full facility schedule/);
  expect(()=>compare({...inputs,plan:{...inputs.plan,base:{financing:"30"}}})).toThrow(/anonymous financing/);
  expect(()=>compare({...inputs,facts:inputs.facts.filter(r=>r.kind!=="installment")})).toThrow(/complete principal schedule/);
});

test("reserve feasibility can favor financing even when it costs more",()=>{
  const sale=row("commitment","RETURN",{starts:date(5),ends:date(5),frequency:"weekly",amount:"100",currency:"USD",direction:"inflow"});
  const r=compare({plan:{...inputs.plan,opening:"90"},facts:[...inputs.facts,sale]}).scenarios[0];
  expect(r).toMatchObject({preferred:"Financing",financingPVAdvantage:"-5.00",self:{firstReserveBreach:date(2),minimum:"-60.00"},financed:{firstReserveBreach:null,ending:"35.00"}});
});
