import type { Kind, Values } from "@/modules/model/domain/catalog";
import { Calendar, D, boundary, days, fmt, known, money, shift } from "./calendar";
import type { Driver, Inputs, Period, Projection } from "./types";

type FinancingLedger=(inputs:Inputs,calendar:Calendar,gap:(message:string)=>void)=>void;
export function operatingProjection({facts,plan:p}:Inputs,financing?:FinancingLedger):Projection {
  const groups=new Map<Kind,Values[]>();
  for (const r of [...facts].sort((a,b)=>a.values.code<b.values.code?-1:a.values.code>b.values.code?1:0)) {
    if(r.archived || r.values.basis!=="fact") continue;
    if(!groups.has(r.kind)) groups.set(r.kind,[]);
    groups.get(r.kind)!.push(r.values);
  }
  const all=(k:Kind)=>groups.get(k)??[];
  const find=(k:Kind,code:string)=>all(k).find(v=>v.code===code);
  const target=(v:Values)=>v.item===p.item && (known(v.variant)?v.variant:"")===p.variant;
  const item=find("item",p.item);
  const service=item?.kind==="service";
  const gaps=new Set<string>();
  const gap=(s:string)=>{gaps.add(s);};
  const same=(v:Values)=> {
    if(v.currency===p.currency) return true;
    gap("Missing or different currency on "+v.code+" · expected "+p.currency);
    return false;
  };
  if(!item) gap("Missing catalog item "+p.item);
  if(p.variant && find("variant",p.variant)?.item!==p.item) gap("Variant does not match the selected item");
  if(!known(p.opening)) gap("Opening cash is required to assess liquidity");
  const calendar=new Calendar(p);
  financing?.({facts,plan:p},calendar,gap);
  const horizon=boundary(p,p.periods);
  const periods:Period[]=[];
  const settings=Array.from({length:p.periods},(_,i)=>{
    const values={...p.base};
    for (const c of p.changes) if(c.from<=i+1 && c.to>=i+1) values[c.key]=c.value;
    return values;
  });
  const starts=settings.map((_,i)=>boundary(p,i));
  const terms=(date:string)=>settings[Math.max(0,starts.findLastIndex(d=>d<=date))];
  const lag=(date:string,key:Driver)=>Number(terms(date)[key]||0);
  const customer=find("party",p.customer),supplier=find("party",p.supplier);
  if(p.customer && (!customer || customer.kind==="supplier")) gap("Invalid customer");
  if(p.supplier && (!supplier || supplier.kind==="customer")) gap("Invalid supplier");
  function trade(date:string,source:string,incoming:boolean,amount:InstanceType<typeof D>,party?:Values) {
    if(amount.isZero()) return;
    const value=terms(date)[incoming?"collection":"supplier"] || party?.payment_days;
    if(!known(value)) gap("Missing payment terms for "+source);
    const due=known(value)?shift(date,+value+lag(date,incoming?"delay":"payDelay")):undefined;
    calendar.book(source,incoming?"Customer collection":"Supplier payment",incoming,amount,due,date);
  }
  const invoiced=new Set<string>();
  for(const bill of all("invoice")) {
    if(bill.state!=="issued") continue;
    if(known(bill.order_ref)) invoiced.add(bill.order_ref);
    if(bill.issued>=horizon || !same(bill)) continue;
    const incoming=bill.direction==="sale";
    let rest=new D(bill.amount);
    for(const payment of all("payment").filter(v=>v.invoice===bill.code)) {
      if(!same(payment)) continue;
      rest=rest.minus(payment.amount);
      calendar.book("Payment "+payment.code,"Recorded payment",incoming,new D(payment.amount),payment.paid,bill.issued);
    }
    if(rest.lte(0)) continue;
    let due:string|undefined=bill.due;
    if(due<p.start) {
      if(!known(p.overdue)) {gap("Overdue invoice "+bill.code+" needs collection/payment timing");due=undefined;}
      else due=shift(p.start,+p.overdue);
    }
    if(due) due=shift(due,lag(due,incoming?"delay":"payDelay"));
    calendar.book("Invoice "+bill.code,incoming?"Customer collection":"Supplier payment",incoming,rest,due,bill.issued);
  }
  for(const c of all("commitment")) {
    if(c.starts>=horizon || (known(c.ends)&&c.ends<p.start) || !same(c)) continue;
    const months=({monthly:1,quarterly:3,yearly:12} as Record<string,number>)[c.frequency];
    const startIndex=Math.max(0,Math.floor((days(c.starts,p.start)-1)/(months?31*months:7))-1);
    for(let n=startIndex;;n++) {
      const date=shift(c.starts,n*(months||7),!!months);
      if(date>=horizon || (known(c.ends)&&date>c.ends)) break;
      if(date>=p.start) calendar.book("Commitment "+c.code,c.name,c.direction==="inflow",new D(c.amount),date);
    }
  }
  const latest=new Map<string,Values>();
  for(const s of all("stock").filter(target)) {
    if(s.as_of<=p.start && (latest.get(s.location)?.as_of??"")<s.as_of) latest.set(s.location,s);
  }
  let stock=known(p.stock)?new D(p.stock):[...latest.values()].reduce((q,s)=>q.plus(s.quantity),new D(0));
  const stockKnown=service || known(p.stock) || !!latest.size;
  if(!stockKnown) gap("Missing opening inventory · enter an explicit balance");
  const orders=all("line").filter(target).flatMap(line=>{
    const order=find("order",line.order_ref);
    if(!order || order.state!=="confirmed") return [];
    if(!known(order.delivery)) {gap("Missing delivery date for order "+order.code);return [];}
    if(order.delivery<p.start) {gap("Overdue confirmed order "+order.code+" needs an updated delivery date");return [];}
    if(order.delivery>=horizon || !same(order)) return [];
    return [{line,order}];
  }).sort((a,b)=>a.order.delivery.localeCompare(b.order.delivery) ||
    Number(a.order.direction==="sale")-Number(b.order.direction==="sale") || (a.line.code<b.line.code?-1:1));
  for(let i=0;i<p.periods;i++) {
    const start=starts[i],end=shift(boundary(p,i+1),-1);
    const a=settings[i];
    const num=(key:Driver)=>new D(a[key]||0);
    const active=(v:Values)=>v.starts<=end && (!known(v.ends)||v.ends>=start);
    const fraction=(from:string,to:string,left:string,right:string)=>new D(days(from>left?from:left,to<right?to:right)).div(days(left,right));
    const rate=a.unitCost || (item && known(item.unit_cost) && same(item)?item.unit_cost:"");
    if(!known(rate)) gap("Missing unit cost · "+start);
    const unitCost=new D(rate||0);
    let limit=known(a.capacity)?num("capacity"):null;
    if(!limit && p.resource) {
      const slots=all("capacity").filter(v=>v.resource===p.resource && active(v));
      if(!slots.length) gap("Missing capacity schedule · "+start);
      if(!known(a.resourceUse)) gap("Specify resource units consumed per output · "+start);
      const available=slots.reduce((total,s)=>{
        if(!known(s.reserved)) gap("Missing reserved capacity on "+s.code);
        return total.plus(new D(s.available).minus(known(s.reserved)?s.reserved:0)
          .times(fraction(start,end,s.starts,s.ends)));
      },new D(0));
      limit=known(a.resourceUse)?available.div(a.resourceUse).toDecimalPlaces(6,D.ROUND_DOWN):null;
    }
    let revenue=new D(0),demand=new D(0),volume=new D(0),purchases=new D(0);
    const discount=new D(1).minus(num("discount").div(100));
    const receive=(qty:typeof stock,price:typeof stock,source:string,date:string,party?:Values,linked=false)=>{
      if(!service) stock=stock.plus(qty);
      const cost=money(qty.times(price));
      purchases=purchases.plus(cost);
      if(!linked) trade(date,source,false,cost,party);
    };
    const sell=(qty:typeof stock,price:typeof stock,source:string,date:string,party?:Values,linked=false)=>{
      demand=demand.plus(qty);
      let sold=service?qty:D.min(qty,stock);
      if(limit) sold=D.min(sold,limit.minus(volume));
      volume=volume.plus(sold);
      if(!service) stock=stock.minus(sold);
      const sale=money(sold.times(price).times(linked?1:discount));
      revenue=revenue.plus(sale);
      if(!linked) trade(date,source,true,sale,party);
    };
    if(service && num("replenish").gt(0)) gap("Services cannot be replenished");
    if(!service) receive(num("replenish"),unitCost,"Replenishment "+p.supplier,start,supplier);
    for(const {order,line} of orders) {
      if(order.delivery<start || order.delivery>end) continue;
      const apply=order.direction==="sale"?sell:receive;
      apply(new D(line.quantity),new D(line.unit_price),"Order "+order.code+" / "+line.code,order.delivery,
        find("party",order.party),invoiced.has(order.code));
    }
    if(num("demand").gt(0)) {
      const price=all("price").find(v=>target(v) && v.starts<=end && (!known(v.ends)||v.ends>=end));
      const value=a.price || (price && same(price)?price.amount:"");
      if(!known(value)) gap("Missing selling price · "+end);
      sell(num("demand"),new D(value||0),"Projected sales "+p.customer,end,customer);
    }
    let payroll=new D(0);
    const employees=all("employee").filter(v=>v.hire_date<=end && (!known(v.end_date)||v.end_date>=start));
    const staff=known(a.staffing)?num("staffing"):new D(employees.length);
    if(staff.gt(0) && !known(a.hours)) gap("Missing hours per employee · "+start);
    if(known(a.staffing)) {
      if(staff.gt(0) && !known(a.wage)) gap("Staff override requires hourly cost · "+start);
      payroll=money(staff.times(num("wage")).times(num("hours")));
    } else for(const employee of employees) {
      const wage=a.wage || (known(employee.hourly_cost) && same(employee)?employee.hourly_cost:"");
      if(!known(wage)) gap("Missing wage for "+employee.code);
      payroll=payroll.plus(money(new D(wage||0).times(num("hours")).times(
        fraction(employee.hire_date,known(employee.end_date)?employee.end_date:end,start,end))));
    }
    function operating(source:string,date:string,amount:typeof payroll,key:"payroll"|"expenses") {
      if(amount.isZero()) return;
      if(!known(a[key])) gap("Missing "+key+" payment lag · "+start);
      calendar.book(source,key==="payroll"?"Payroll":"Operating expense",false,amount,
        known(a[key])?shift(date,lag(date,key)):undefined,date);
    }
    let fixed=money(num("fixed")),variable=money(num("variable").times(volume));
    operating("Additional costs",end,fixed.plus(variable),"expenses");
    operating("Staff costs",end,payroll,"payroll");
    for(const expense of all("expense")) {
      if(expense.incurred<start || expense.incurred>end || !same(expense)) continue;
      const cost=money(new D(expense.amount));
      if(expense.kind==="variable" || expense.kind==="direct") variable=variable.plus(cost);
      else fixed=fixed.plus(cost);
      if(!known(expense.invoice)) operating("Expense "+expense.code,expense.incurred,cost,"expenses");
      else if(find("invoice",expense.invoice)?.state!=="issued") gap("Unissued invoice for expense "+expense.code);
    }
    if(num("interest").gt(num("repayment"))) gap("Interest exceeds repayment · "+start);
    calendar.book("Scenario","Financing draw",true,num("financing"),start);
    calendar.book("Scenario","Principal payment",false,D.max(0,num("repayment").minus(num("interest"))),end);
    calendar.book("Scenario","Interest",false,num("interest"),end);
    const cogs=money(volume.times(unitCost)),gross=revenue.minus(cogs);
    const profit=gross.minus(fixed).minus(variable).minus(payroll);
    periods.push({start,end,demand:demand.toFixed(),volume:volume.toFixed(),lost:demand.minus(volume).toFixed(),
      inventory:service||!stockKnown?null:stock.toFixed(),capacity:limit?.toFixed()??null,
      utilization:limit?.gt(0)?fmt(volume.div(limit).times(100)):null,
      revenue:fmt(revenue),cogs:fmt(cogs),gross:fmt(gross),fixed:fmt(fixed),variable:fmt(variable),
      staff:staff.toFixed(),payroll:fmt(payroll),operating:fmt(profit),purchases:fmt(purchases),
      ...calendar.close(start,end,service?new D(0):stockKnown && known(rate)?money(stock.times(unitCost)):null)});
  }
  const total=(key:"revenue"|"operating")=>fmt(periods.reduce((sum,r)=>sum.plus(r[key]),new D(0)));
  const cash=periods.at(-1)!.cash;
  return {periods,events:calendar.events.sort((a,b)=>a.date.localeCompare(b.date)),gaps:[...gaps],
    summary:{revenue:total("revenue"),operating:total("operating"),cash,
      minimum:cash===null?null:fmt(D.min(...periods.map(r=>r.minimum!))),
      pressure:cash===null?null:periods.some(r=>r.pressure)}};
}
