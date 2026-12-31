import Decimal from "decimal.js";
import { z } from "zod";

// Isolate arithmetic from any Decimal configuration in the calling application.
const D = Decimal.clone({ precision: 64, rounding: Decimal.ROUND_HALF_EVEN });
const cash = (v: Decimal) => v.toFixed(2);
const posted = (v: Decimal) => v.toDecimalPlaces(2);
const amount = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, "Enter a nonnegative amount, up to two decimal places.");
const signed = z.string().regex(/^-?\d{1,12}(\.\d{1,2})?$/, "Enter a signed amount, up to two decimal places.");
const pct = z.string().regex(/^\d{1,3}(\.\d{1,4})?$/, "Enter a percentage from 0 to 100.").refine(v => Number(v) <= 100, "Must not exceed 100%.");
const positive = amount.refine(v => Number(v) > 0, "Must be greater than zero.");
const day = z.iso.date();
const name = z.string().trim().min(1).max(80);
const flow = z.strictObject({date:day, label:name, amount:signed});
const flows = z.array(flow).max(40);
const base = { currency:z.string().regex(/^[A-Z]{3}$/, "Enter a three-letter currency code."), start:day, opening:signed, reserve:amount, discountRate:pct, common:flows };
const path = z.strictObject({name, arrival:day, cost:amount, lostMargin:amount, penalty:amount, disruption:amount, shortage:amount, feasible:z.enum(["yes","no"])});
const expedite = z.strictObject({...base, due:day, dailyDelayCost:amount, policyCap:amount.optional(), standard:path, accelerated:path,
  alternatives:z.array(path).max(6), downsideArrival:day.optional()});
const terms = z.strictObject({name, price:positive, discount:pct, quantity:positive, delivery:day, obligation:amount,
  installments:z.array(z.strictObject({date:day, share:pct})).min(1).max(12)});
const negotiation = z.strictObject({...base, side:z.enum(["sell","buy"]), unitCountervalue:amount, capacity:amount, deadline:day,
  minProfit:signed, minMarginPct:pct.optional(), maxWorkingCapital:amount, maxDownsideLoss:amount, receiptLossPct:pct, receiptDelayDays:z.number().int().min(0).max(3650),
  priceFrom:positive, priceTo:positive, tick:positive, initial:terms, target:terms, alternatives:z.array(terms).max(4)});
const financing = z.strictObject({...base, purchaseDate:day, purchase:positive, operating:flows, downside:flows, drawDate:day, principal:positive,
  interestRate:pct, dayCount:z.enum(["ACT/365","ACT/360"]), fee:amount, repayments:z.array(z.strictObject({date:day, principal:amount})).min(1).max(36)});

export const economicsSchema = z.strictObject({expedite:expedite.optional(), negotiation:negotiation.optional(), financing:financing.optional()}).superRefine((v,ctx) => {
  const fail = (path:(string|number)[], message:string) => ctx.addIssue({code:"custom",path,message});
  if (!v.expedite && !v.negotiation && !v.financing) fail([],"Select at least one calculator.");
  // A bounded complete horizon keeps date arithmetic and discounted valuations meaningful.
  for (const [section, s] of Object.entries(v)) if (s) {
    const checkDates = (o:unknown,p:(string|number)[]) => {
      if (!o || typeof o!=="object") return;
      for (const [k,val] of Object.entries(o)) {
        const next=[...p, Array.isArray(o)?Number(k):k];
        if (["date","arrival","due","delivery","deadline","purchaseDate","drawDate","downsideArrival"].includes(k) && typeof val==="string" && (val<s.start || days(s.start,val)>36525)) fail(next,"Date must be within 100 years of the valuation date and not earlier than it.");
        else checkDates(val,next);
      }
    };
    checkDates(s,[section]);
  }
  const e=v.expedite;
  if(e && e.accelerated.arrival>e.standard.arrival) fail(["expedite","accelerated","arrival"],"Acceleration cannot arrive after standard delivery.");
  if(e?.downsideArrival && e.downsideArrival<e.accelerated.arrival) fail(["expedite","downsideArrival"],"Downside arrival cannot be earlier than planned acceleration.");
  const n=v.negotiation;
  if(n) {
    if([n.priceFrom,n.priceTo,n.tick].every(x=>/^\d{1,12}(\.\d{1,2})?$/.test(x)) && Number(n.tick)>0) {
      const span=new D(n.priceTo).minus(n.priceFrom);
      if(span.lt(0)||span.div(n.tick).floor().gte(101)) fail(["negotiation","tick"],"Set an ordered range with at most 101 price ticks.");
    }
    [n.initial,n.target,...n.alternatives].forEach((t,i)=>{
      if([t.delivery,...t.installments.map(r=>r.date)].some(d=>Date.parse(d)+n.receiptDelayDays*86400000>Date.parse("9999-12-31"))) fail(["negotiation","receiptDelayDays"],"Stressed receipts must remain within the supported calendar.");
      if(t.installments.every(x=>/^\d{1,3}(\.\d{1,4})?$/.test(x.share)) && !t.installments.reduce((a,x)=>a.plus(x.share),new D(0)).eq(100)) fail(["negotiation",...(i<2?[i===0?"initial":"target"]:["alternatives",i-2]),"installments"],"Installment shares must total 100%.");
      if(t.installments.some((x,j)=>j>0 && x.date<=t.installments[j-1].date)) fail(["negotiation",...(i<2?[i===0?"initial":"target"]:["alternatives",i-2]),"installments"],"Installment dates must be distinct and increasing.");
    });
  }
  const f=v.financing;
  if(f) {
    if(f.repayments.some((x,i)=>x.date<=(i?f.repayments[i-1].date:f.drawDate))) fail(["financing","repayments"],"Repayment dates must increase strictly after the draw.");
    if([f.principal,...f.repayments.map(x=>x.principal)].every(x=>/^\d{1,12}(\.\d{1,2})?$/.test(x)) && !f.repayments.reduce((a,x)=>a.plus(x.principal),new D(0)).eq(f.principal)) fail(["financing","repayments"],"Principal repayments must reconcile to the draw.");
  }
});

type Flow=z.infer<typeof flow>;
type Base=Pick<z.infer<typeof financing>,keyof typeof base>;
const days=(a:string,b:string)=>(Date.parse(b)-Date.parse(a))/86400000;
const later=(a:string,n:number)=>new Date(Date.parse(a)+n*86400000).toISOString().split("T")[0];
const sum=(a:Decimal[])=>a.reduce((s,v)=>s.plus(v),new D(0));
const leg=(date:string,label:string,value:Decimal):Flow=>({date,label,amount:cash(value)});

export function cashModel(s:Pick<Base,"start"|"opening"|"reserve"|"discountRate">) {
  const factors=new Map<string,Decimal>();
  const pv=(entries:Flow[])=>sum(entries.map(f=>{
    let factor=factors.get(f.date);
    if(!factor) {factor=new D(1).plus(new D(s.discountRate).div(100)).pow(new D(days(s.start,f.date)).div(365));factors.set(f.date,factor);}
    return new D(f.amount).div(factor);
  }));
  const ledger=(entries:Flow[],opening=s.opening,reserve=s.reserve)=>{
    const grouped=new Map<string,Decimal>();
    for(const f of entries) grouped.set(f.date,(grouped.get(f.date)??new D(0)).plus(f.amount));
    let balance=new D(opening), low=balance, breach:string|null=low.lt(reserve)?s.start:null;
    const schedule=[...grouped].sort(([a],[b])=>a<b?-1:1).map(([date,net])=>{
      balance=balance.plus(net);low=D.min(low,balance);if(!breach && balance.lt(reserve)) breach=date;
      return {date,net:cash(net),closing:cash(balance)};
    });
    return {opening:cash(new D(opening)),minimum:cash(low),ending:cash(balance),headroom:cash(low.minus(reserve)),firstReserveBreach:breach,schedule};
  };
  return {pv,ledger};
}

function priceExpedite(s:z.infer<typeof expedite>) {
  const {pv,ledger}=cashModel(s);
  const evaluate=(p:z.infer<typeof path>)=>{
    const delayDays=Math.max(0,days(s.due,p.arrival)), delay=new D(s.dailyDelayCost).times(delayDays);
    const costs=[leg(s.start,"Action cost (before expedite premium)",new D(p.cost).neg()),leg(p.arrival,"Cost of delay",delay.neg()),
      ...(["lostMargin","penalty","disruption","shortage"] as const).map(k=>leg(p.arrival,k,new D(p[k]).neg()))];
    const cashPath=ledger([...s.common,...costs]);
    return {name:p.name,arrival:p.arrival,delayDays,costs,discountedCost:pv(costs).neg(),cashPath,feasible:p.feasible==="yes"&&!cashPath.firstReserveBreach};
  };
  const choices=[s.standard,...s.alternatives].map(evaluate);
  const best=choices.filter(c=>c.feasible).sort((a,b)=>a.discountedCost.cmp(b.discountedCost))[0];
  const bound=(p:ReturnType<typeof evaluate>)=>{
    const gain=best?.discountedCost.minus(p.discountedCost), liquidity=new D(p.cashPath.headroom);
    const limits=[...(gain?[{reason:"Avoided cost versus best feasible fallback",v:gain}]:[]),{reason:"Cash above reserve",v:liquidity},...(s.policyCap!==undefined?[{reason:"User policy cap",v:new D(s.policyCap)}]:[])];
    const limit=D.min(...limits.map(l=>l.v));
    return {arrival:p.arrival,delayDays:p.delayDays,costs:p.costs,discountedCost:cash(p.discountedCost),cashPath:p.cashPath,feasibleBeforePremium:p.feasible,
      incrementalValue:gain?cash(gain):null,ceiling:best && p.feasible && limit.gte(0)?limit.toDecimalPlaces(2,D.ROUND_FLOOR).toFixed(2):null,
      limitingFactors:!best?["No feasible fallback for comparison"]:!p.feasible?["Acceleration fails operating feasibility or reserve before premium"]:limits.filter(l=>l.v.eq(limit)).map(l=>l.reason)};
  };
  return {currency:s.currency,benchmark:best?.name??null,alternatives:choices.map(c=>({...c,discountedCost:cash(c.discountedCost)})),
    accelerated:bound(evaluate(s.accelerated)),downside:s.downsideArrival?bound(evaluate({...s.accelerated,arrival:s.downsideArrival})):null,
    limitation:"One immediate premium; stated losses reduce cash relative to the same unaffected baseline on arrival. Enter contribution, not lost sales, and avoid counting losses twice. Downside changes acceleration timing only; no probabilities or intraday liquidity inferred."};
}

function priceOffers(s:z.infer<typeof negotiation>) {
  const {pv,ledger}=cashModel(s),sell=s.side==="sell";
  const evaluate=(t:z.infer<typeof terms>,quote=t.price)=>{
    const face=posted(new D(quote).times(t.quantity).times(new D(1).minus(new D(t.discount).div(100))));
    // Allocate cumulative rounded shares, then difference, so no installment is negative and pennies reconcile.
    let cumulative=new D(0),allocated=new D(0);
    const entries=t.installments.map(x=>{cumulative=cumulative.plus(x.share);const next=posted(face.times(cumulative).div(100));const payment=next.minus(allocated);allocated=next;return leg(x.date,"Contract installment",sell?payment:payment.neg());});
    const other=new D(s.unitCountervalue).times(t.quantity);
    entries.push(leg(t.delivery,sell?"Unit costs":"Resale proceeds",sell?other.neg():other),leg(t.delivery,"Contract obligations",new D(t.obligation).neg()));
    const stress=entries.map(x=>new D(x.amount).gt(0)?{...x,date:later(x.date,s.receiptDelayDays),amount:cash(new D(x.amount).times(new D(1).minus(new D(s.receiptLossPct).div(100))))}:x);
    const profit=sum(entries.map(x=>new D(x.amount))), stressedProfit=sum(stress.map(x=>new D(x.amount)));
    const baseCash=ledger([...s.common,...entries]),stressCash=ledger([...s.common,...stress]);
    const capital=D.max(0,new D(ledger(entries,"0","0").minimum).neg(),new D(ledger(stress,"0","0").minimum).neg());
    const revenue=sell?face:posted(other),margin=revenue.isZero()?null:profit.div(revenue).times(100);
    const reasons=[...(profit.lt(s.minProfit)?["Minimum profit"]:[]),...(s.minMarginPct!==undefined && (!margin || margin.lt(s.minMarginPct))?["Minimum contribution margin"]:[]),...(new D(t.quantity).gt(s.capacity)?["Capacity / volume limit"]:[]),...(t.delivery>s.deadline?["Delivery deadline"]:[]),
      ...(baseCash.firstReserveBreach?["Base reserve"]:[]),...(stressCash.firstReserveBreach?["Downside reserve"]:[]),...(capital.gt(s.maxWorkingCapital)?["Working-capital limit"]:[]),...(stressedProfit.lt(new D(s.maxDownsideLoss).neg())?["Downside loss limit"]:[])];
    return {name:t.name,quote,discount:t.discount,quantity:t.quantity,delivery:t.delivery,leadDays:days(s.start,t.delivery),contractTotal:cash(face),profit:cash(profit),
      marginPct:margin?.toFixed(2)??null,presentValue:cash(pv(entries)),downsideProfit:cash(stressedProfit),peakFundingRequired:cash(capital),baseCash,downsideCash:stressCash,commitments:entries,downsideCommitments:stress,feasible:!reasons.length,reasons};
  };
  const initial=evaluate(s.initial),target=evaluate(s.target),alternatives=s.alternatives.map(t=>evaluate(t));
  const tested=[];
  for(let price=new D(s.priceFrom);price.lte(s.priceTo);price=price.plus(s.tick)) tested.push(evaluate(s.target,cash(price)));
  const feasible=tested.filter(p=>p.feasible);
  const reservation=(sell?feasible[0]:feasible.at(-1))?.quote??null;
  return {currency:s.currency,side:s.side,initial,target,alternatives,rejectionCash:ledger(s.common),rejectionIncrementalValue:"0.00",reservation,
    reservationMeaning:sell?"Minimum acceptable list selling price on tested target grid":"Maximum acceptable list buying price on tested target grid",
    testedPrices:tested.map(x=>({quote:x.quote,feasible:x.feasible,reasons:x.reasons})),feasibleFrom:feasible[0]?.quote??null,feasibleTo:feasible.at(-1)?.quote??null,
    limitation:"Reservation limits are calculated only on the entered discrete price grid, holding target terms fixed. Profit is undiscounted contribution; rejection adds no deal flows. Working capital is peak incremental cash tied up, not a balance-sheet forecast. Downside affects positive deal receipts only; no acceptance probability inferred."};
}

function compareFunding(s:z.infer<typeof financing>) {
  const {pv,ledger}=cashModel(s);let outstanding=new D(s.principal),previous=s.drawDate,totalInterest=new D(0);
  const debt=[leg(s.drawDate,"Facility draw",outstanding),leg(s.drawDate,"Upfront fee",new D(s.fee).neg())];
  const amortization=s.repayments.map(r=>{
    const elapsed=days(previous,r.date), interest=posted(outstanding.times(s.interestRate).div(100).times(elapsed).div(s.dayCount==="ACT/365"?365:360));
    totalInterest=totalInterest.plus(interest);outstanding=outstanding.minus(r.principal);previous=r.date;
    debt.push(leg(r.date,"Scheduled principal",new D(r.principal).neg()),leg(r.date,"Interest",interest.neg()));
    return {date:r.date,elapsedDays:elapsed,principal:r.principal,interest:cash(interest),outstanding:cash(outstanding)};
  });
  const compare=(operating:Flow[])=>{
    const activity=[leg(s.purchaseDate,"Purchase",new D(s.purchase).neg()),...operating];
    const branch=(facility:Flow[])=>{
      const legs=[...activity,...facility];const cashPath=ledger([...s.common,...legs]);
      const dueDates=new Set(facility.filter(x=>new D(x.amount).lt(0)).map(x=>x.date));
      const unfundedCommitments=cashPath.schedule.filter(x=>dueDates.has(x.date)&&new D(x.closing).lt(0)).map(x=>({date:x.date,shortfall:cash(new D(x.closing).neg())}));
      return {presentValue:cash(pv(legs)),netReturn:cash(sum(legs.map(x=>new D(x.amount)))),cashPath,unfundedCommitments,
        peakInternalFunding:cash(D.max(0,new D(ledger(legs,"0","0").minimum).neg())),feasible:!cashPath.firstReserveBreach};
    };
    const self=branch([]),financed=branch(debt),delta=posted(pv(debt));
    const preferred=!self.feasible&&!financed.feasible?"Neither":!self.feasible?"Financing":!financed.feasible?"Self-funding":delta.eq(0)?"Tie":delta.gt(0)?"Financing":"Self-funding";
    return {self,financed,incrementalFinancingPV:cash(delta),preferred,workingCapitalReleasedAtTrough:cash(new D(self.peakInternalFunding).minus(financed.peakInternalFunding))};
  };
  return {currency:s.currency,amortization,debtCommitments:debt,totalInterest:cash(totalInterest),totalFinancingCost:cash(totalInterest.plus(s.fee)),
    expected:compare(s.operating),downside:compare(s.downside),limitation:"Both branches pay the purchase once. Loan interest is simple on outstanding principal; interest is paid on each installment date. The explicit discount rate represents the opportunity cost of internal cash; do not also charge it as a cash outflow. Preference is among these two funding choices, conditional on this purchase, reserve feasibility and rounded incremental present value. Negative closing cash signals a funding gap, not a predicted legal default. No likelihood, tax, collateral or unstated covenant assumed."};
}

export function calculateEconomics(input:z.infer<typeof economicsSchema>) {
  const {expedite,negotiation,financing}=economicsSchema.parse(input);
  return {...(expedite?{expedite:priceExpedite(expedite)}:{}),...(negotiation?{negotiation:priceOffers(negotiation)}:{}),...(financing?{financing:compareFunding(financing)}:{})};
}
