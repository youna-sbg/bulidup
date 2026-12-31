import { z } from "zod";
import { calculateEconomics, economicsSchema } from "@/modules/decision/domain/economics";

type Inputs=z.infer<typeof economicsSchema>;
const start="2027-01-01", end="2028-01-01";
const common={start,opening:"118",reserve:"100",currency:"USD",discountRate:"0",common:[]};
const action={name:"Direct",arrival:start,cost:"0",lostMargin:"0",penalty:"0",disruption:"0",shortage:"0",feasible:"yes" as const};
const expedite:NonNullable<Inputs["expedite"]>={...common,due:start,dailyDelayCost:"10",standard:{...action,name:"Wait",arrival:"2027-01-04"},accelerated:action,alternatives:[]};
const offer={name:"Offer",price:"5.50",discount:"0",quantity:"3",delivery:end,obligation:"0.30",installments:[{date:start,share:"25"},{date:end,share:"75"}]};
const negotiation:NonNullable<Inputs["negotiation"]>={...common,opening:"100",reserve:"0",side:"sell",unitCountervalue:"5",capacity:"3",deadline:end,minProfit:"0",maxWorkingCapital:"100",maxDownsideLoss:"100",receiptLossPct:"0",receiptDelayDays:0,priceFrom:"5.09",priceTo:"5.11",tick:"0.01",initial:offer,target:offer,alternatives:[]};
const financing:NonNullable<Inputs["financing"]>={...common,opening:"110",reserve:"9",purchaseDate:start,purchase:"100",operating:[{label:"Return",date:end,amount:"125"}],downside:[],drawDate:start,principal:"100",interestRate:"10",dayCount:"ACT/365",fee:"2",repayments:[{date:end,principal:"100"}]};

test("immediate premium is limited by the accelerated cash trough, not the standard path or closing balance",()=>{
  const x={...expedite,common:[{date:"2027-01-03",label:"Receipt",amount:"100"}]};
  const r=calculateEconomics({expedite:x}).expedite!;
  expect(r.accelerated).toMatchObject({incrementalValue:"30.00",ceiling:"18.00",limitingFactors:["Cash above reserve"]});
  expect(r.benchmark).toBe("Wait");
  const fallback={...action,name:"Local stock",cost:"6.20"};
  const bounded=calculateEconomics({expedite:{...x,alternatives:[fallback],downsideArrival:"2027-01-02"}}).expedite!;
  expect(bounded).toMatchObject({benchmark:"Local stock",accelerated:{ceiling:"6.20"},downside:{ceiling:null,incrementalValue:"-3.80"}});
});

test("no fallback or infeasible acceleration is not a zero fee; zero gain really has a zero ceiling",()=>{
  expect(calculateEconomics({expedite}).expedite?.accelerated.ceiling).toBeNull(); // Standard alternative breaches reserve.
  expect(calculateEconomics({expedite:{...expedite,standard:action}}).expedite?.accelerated.ceiling).toBe("0.00");
  expect(calculateEconomics({expedite:{...expedite,standard:action,accelerated:{...action,feasible:"no"}}}).expedite?.accelerated.ceiling).toBeNull();
});

test("buy and sell reservations use opposite ends of the feasible grid and distinguish user offer from limit",()=>{
  const sell=calculateEconomics({negotiation}).negotiation!;
  expect(sell).toMatchObject({reservation:"5.10",feasibleFrom:"5.10",feasibleTo:"5.11",initial:{quote:"5.50",contractTotal:"16.50",profit:"1.20"}});
  expect(sell.initial.commitments.slice(0,2).map(e=>e.amount)).toEqual(["4.12","12.38"]);
  const buy=calculateEconomics({negotiation:{...negotiation,side:"buy",priceFrom:"4.89",priceTo:"4.91"}}).negotiation!;
  expect(buy).toMatchObject({reservation:"4.90",initial:{feasible:false,reasons:["Minimum profit"]}});
  const marginLimit=calculateEconomics({negotiation:{...negotiation,minMarginPct:"15"}}).negotiation!;
  expect(marginLimit).toMatchObject({reservation:null,initial:{marginPct:"7.27",reasons:["Minimum contribution margin"]}});
});

test("counteroffer downside evaluates installment timing even when nominal profit is positive",()=>{
  const result=calculateEconomics({negotiation:{...negotiation,opening:"0",receiptDelayDays:2,maxWorkingCapital:"5",receiptLossPct:"10",maxDownsideLoss:"0"}}).negotiation!;
  expect(result.reservation).toBeNull();
  expect(result.target).toMatchObject({feasible:false,profit:"1.20",reasons:["Downside reserve","Working-capital limit","Downside loss limit"]});
  expect(result.target.downsideCash.firstReserveBreach).toBe(end);
});

test("loan cost and preferences consider complete expected and downside cash calendars",()=>{
  const r=calculateEconomics({financing}).financing!;
  expect(r).toMatchObject({totalInterest:"10.00",totalFinancingCost:"12.00",expected:{preferred:"Self-funding",self:{netReturn:"25.00"},financed:{netReturn:"13.00"},incrementalFinancingPV:"-12.00"},downside:{preferred:"Self-funding",financed:{cashPath:{firstReserveBreach:end,ending:"-2.00"}}}});
  expect(r.downside.financed.unfundedCommitments).toEqual([{date:end,shortfall:"2.00"}]);
  const low=calculateEconomics({financing:{...financing,opening:"100"}}).financing!;
  expect([low.expected.preferred,low.downside.preferred]).toEqual(["Financing","Neither"]);
  const highDiscount=calculateEconomics({financing:{...financing,discountRate:"25"}}).financing!;
  expect(highDiscount.expected).toMatchObject({preferred:"Financing",incrementalFinancingPV:"10.00"});
});

test("interest follows actual days on declining principal and handles an interest-only period",()=>{
  const r=calculateEconomics({financing:{...financing,interestRate:"12",dayCount:"ACT/360",repayments:[{date:"2027-01-31",principal:"0"},{date:"2027-03-02",principal:"40"},{date:"2027-04-01",principal:"60"}]}}).financing!;
  expect(r.amortization.map(p=>[p.interest,p.outstanding])).toEqual([["1.00","100.00"],["1.00","60.00"],["0.60","0.00"]]);
});

test("missing inputs, malformed money, inconsistent schedules and unbounded search are rejected without throwing in safeParse",()=>{
  for(const input of [{},{expedite:{...expedite,opening:""}},{expedite:{...expedite,start:"2027-02-30"}},
    {financing:{...financing,repayments:[{date:end,principal:"99.99"}]}},{financing:{...financing,repayments:[{date:start,principal:"100"}]}},
    {negotiation:{...negotiation,priceFrom:""}},{negotiation:{...negotiation,priceTo:"99999"}},{negotiation:{...negotiation,target:{...offer,installments:[{date:start,share:"99.99"}]}}}]) {
    expect(economicsSchema.safeParse(input).success).toBe(false);
  }
});
