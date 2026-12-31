import { businessYear, end, asOf } from "@/modules/demo/data";
import { demoEnabled } from "@/modules/demo/gate";
import type { Kind } from "@/modules/model/domain/catalog";

const env:NodeJS.ProcessEnv={NODE_ENV:"development",LAST_PIECE_DEMO:"true",BETTER_AUTH_URL:"http://127.0.0.1:3000",
  DATABASE_URL:"postgres://localhost/demo"};
test("demo requires local development, explicit opt-in and a matching loopback origin and database",()=>{
  const headers=new Headers({host:"127.0.0.1:3000"});
  expect(demoEnabled(headers,env)).toBe(true);
  for(const patch of [{NODE_ENV:"production" as const},{LAST_PIECE_DEMO:"false"},{DATABASE_URL:"postgres://other.test/db"},
    {BETTER_AUTH_URL:"https://external.test"},{DATABASE_URL:"postgres://localhost/db?host=remote.test"}]){
    expect(demoEnabled(headers,{...env,...patch})).toBe(false);
  }
  for(const [key,value] of [["host","evil.test"],["x-forwarded-host","remote.test"],["x-forwarded-for","192.0.2.4"],["x-real-ip","10.0.0.3"]]){
    const remote=new Headers(headers);remote.set(key,value);
    expect(demoEnabled(remote,env)).toBe(false);
  }
});

const {groups,cash}=businessYear();
const rows=(kind:Kind)=>groups.get(kind)!;
const entries=rows("entry");
test("repeatable year with reconciled invoices, receipts, supplier liabilities and cash",()=>{
  expect(businessYear()).toEqual({groups,cash});
  expect(rows("period").filter(v=>v.state==="closed")).toHaveLength(12);
  for(const list of groups.values())for(const r of list)if(r.currency)expect(r.currency).toBe("USD");
  let ar=0,ap=0;
  for(const bill of rows("invoice")){
    const lines=rows("line").filter(line=>line.order_ref===bill.order_ref);
    const paid=rows("payment").filter(p=>p.invoice===bill.code);
    expect(lines.reduce((s,l)=>s+Number(l.quantity)*Number(l.unit_price),0)).toBe(Number(bill.amount));
    const balance=Number(bill.amount)-paid.reduce((s,p)=>s+Number(p.amount),0);
    expect(balance).toBeGreaterThanOrEqual(0);
    const sale=bill.direction==="sale";
    if(sale)ar+=balance;else ap+=balance;
    for(const p of paid){
      expect(p.paid>=bill.issued && p.paid<=end).toBe(true);
      expect(entries.find(e=>e.payment===p.code)).toMatchObject({posted:p.paid,amount:p.amount,
        debit:sale?"CASH":"AP",credit:sale?"AR":"CASH"});
    }
  }
  const ledger=(account:string)=>entries.filter(e=>e.posted<=end).reduce((s,e)=>s+(e.debit===account?+e.amount:e.credit===account?-e.amount:0),0);
  expect(ar).toBeGreaterThan(0);expect(ap).toBeGreaterThan(0);
  expect(ledger("AR")).toEqual(ar);expect(ledger("AP")).toEqual(-ap);
  expect(ledger("CASH")).toEqual(cash);
  expect(ledger("DEBT")).toBe(-12000);
  for(const e of rows("expense"))expect(entries.find(r=>r.expense===e.code)).toMatchObject({amount:e.amount,posted:e.incurred});
  expect(ledger("STOCK")).toBe(rows("stock").filter(r=>r.as_of===end).reduce((s,r)=>
    s+Number(r.quantity)*Number(rows("item").find(i=>i.code===r.item)!.unit_cost),0));
});
test("every stock count reconciles to dated movement by site and variant",()=>{
  const moves=rows("movement");
  expect(rows("stock").some(s=>s.quantity==="0")).toBe(true);
  for(const s of rows("stock")){
    const quantity=moves.filter(m=>m.item===s.item && m.variant===s.variant && m.occurred<=s.as_of)
      .reduce((n,m)=>n+(m.destination===s.location?+m.quantity:m.origin===s.location?-m.quantity:0),0);
    expect(quantity).toBe(+s.quantity);
    expect(quantity).toBeGreaterThanOrEqual(0);
  }
  for(const m of moves)expect(rows("line").find(l=>l.code===m.code)).toMatchObject({quantity:m.quantity,variant:m.variant,item:m.item});
});
test("loan principal, interest, fees and journal allocations use actual payment dates only",()=>{
  for(const f of rows("facility")){
    const due=rows("installment").filter(i=>i.facility===f.code).sort((a,b)=>a.due.localeCompare(b.due));
    let balance=Number(f.principal);
    for(const i of due){
      expect(Number(i.interest)).toBe(balance*Number(f.annual_rate)/1200);
      balance-=Number(i.principal);
      const payment=rows("repayment").find(p=>p.installment===i.code);
      if(i.due>=asOf){expect(payment).toBeUndefined();continue;}
      expect(payment).toMatchObject({principal:i.principal,interest:i.interest,fee:i.fee,paid:i.due});
      expect(entries.find(e=>e.code==="PR-"+i.code)).toMatchObject({posted:i.due,amount:i.principal});
      expect(entries.find(e=>e.code==="COST-"+i.code)).toMatchObject({posted:i.due,amount:String(+i.interest + +i.fee)});
    }
    expect(balance).toBe(0);
  }
});
