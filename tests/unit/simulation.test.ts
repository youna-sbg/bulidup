import type { Kind, RecordView, Values } from "@/modules/model/domain/catalog";
import { project } from "@/modules/sim/domain/v1/project";
import { blankPlan, schema, type Plan, type Variable } from "@/modules/sim/domain/v1/types";
import { execute, generator, sample, statistics } from "@/modules/sim/domain/v1/uncertainty";
import { shift } from "@/modules/sim/domain/v1/calendar";
import { difference } from "@/modules/sim/domain/compare";

const start="2028-01-01",currency="USD";
function fact(kind:Kind,values:Values):RecordView {
  return {kind,values:{code:"A",basis:"fact",currency,...values},archived:false,version:1,
    created:"",updated:"",sourceRow:null,batch:null};
}
const item=fact("item",{kind:"product",unit_cost:"0.1"});
const plan:Plan={...blankPlan(),name:"Unit",item:"A",start,periods:2,currency,opening:"10",stock:"10",
  base:{price:"0.3",demand:"3",collection:"1"}};
const variable:Variable={key:"demand",from:1,to:2,distribution:"uniform",min:"1",max:"4",center:"",deviation:""};
const noop=async()=>{};

test("decimal projections, period steps, leap months and collections",()=>{
  const result=project({plan:{...plan,changes:[{key:"price",value:"0.5",from:2,to:2}]},facts:[item]});
  expect(result.gaps).toEqual([]);
  expect(result.periods[0]).toMatchObject({revenue:"0.90",cogs:"0.30",gross:"0.60",cash:"10.00",receivable:"0.90",workingCapital:"1.60"});
  expect(result.periods[1]).toMatchObject({end:"2028-02-29",revenue:"1.50",cash:"10.90",receivable:"1.50",inventory:"4"});
  expect(result.events.at(-1)?.date).toBe("2028-03-01");
  expect(shift("2028-01-31",1,true)).toBe("2028-02-29");
  expect(shift("2028-01-31",2,true)).toBe("2028-03-31");
});

test("stock and capacity bind, financing and expenses affect different outputs",()=>{
  const p={...plan,stock:"0",base:{...plan.base,discount:"10",capacity:"2",replenish:"1",supplier:"40",
    staffing:"2",hours:"3",wage:"4",payroll:"0",expenses:"0",fixed:"2",variable:"1",financing:"12",repayment:"4",interest:"1"}};
  const r=project({plan:p,facts:[item]});
  expect(r.gaps).toEqual([]);
  expect(r.periods[0]).toMatchObject({volume:"1",lost:"2",utilization:"50.00",gross:"0.17",payroll:"24.00",
    operating:"-26.83",inflow:"12.00",outflow:"31.00",cash:"-9.00",pressure:true,payable:"0.10"});
});

test("confirmed supply precedes same-day sales and respects supplier terms",()=>{
  const facts=[item,fact("party",{payment_days:"14"}),fact("order",{state:"confirmed",delivery:start,direction:"purchase",party:"A"}),
    fact("line",{item:"A",quantity:"3",unit_price:"0.2",order_ref:"A"}),
    fact("capacity",{resource:"M",starts:start,ends:"2028-01-31",available:"4",reserved:"2"})];
  const p={...plan,base:{...plan.base,resourceUse:"1"},stock:"0",resource:"M",periods:1};
  const r=project({plan:p,facts});
  expect(r.periods[0]).toMatchObject({inventory:"1",volume:"2",utilization:"100.00",purchases:"0.60"});
  expect(r.events[0]).toMatchObject({date:"2028-01-15",amount:"0.60"});
  expect(project({plan:p,facts:[...facts].reverse()})).toEqual(r);
});

test("partial invoices, due dates, delayed payments and recurring cash pressure",()=>{
  const facts=[item,fact("invoice",{state:"issued",direction:"sale",issued:"2027-12-01",due:"2028-01-30",amount:"100"}),
    fact("payment",{invoice:"A",paid:"2027-12-15",amount:"40"}),
    fact("commitment",{name:"Rent",direction:"outflow",starts:"2028-01-31",frequency:"monthly",amount:"11"})];
  const r=project({plan:{...plan,base:{delay:"2"}},facts});
  expect(r.periods[0]).toMatchObject({cash:"-1.00",receivable:"60.00",pressure:true});
  expect(r.periods[1]).toMatchObject({cash:"48.00",receivable:"0.00"});
  expect(r.events.map(e=>e.date)).toEqual(["2028-01-31","2028-02-01","2028-02-29"]);
});

test("do not manufacture opening cash, missing payment dates or distributions",async()=>{
  const r=await execute({plan:{...plan,opening:"",base:{demand:"5",price:"1"},variables:[variable]},facts:[item]},noop);
  expect(r.summary.cash).toBeNull();
  expect(r.gaps.join()).toMatch(/payment terms/);
  expect(r.events).toEqual([]);
  expect(r.uncertainty).toBeUndefined();
});

test.each(["normal","triangular","uniform"] as const)("reproducible %s, valid bounds and percentile statistics",async distribution=>{
  const v={...variable,distribution,center:"2",deviation:"0.5"};
  const random=generator(7);
  for(let i=0;i<100;i++) {
    const n=Number(sample(v,random));
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(4);
  }
  const p=schema.parse({...plan,variables:[v],trials:40,reserve:"11"});
  const one=await execute({plan:p,facts:[item]},noop);
  expect(await execute({plan:p,facts:[item]},noop)).toEqual(one);
  expect(one.uncertainty?.breachPercent).toBe("100.00");
  expect((await execute({plan:{...p,seed:42},facts:[item]},noop)).uncertainty?.cash.samples).not.toEqual(one.uncertainty?.cash.samples);
  expect(statistics(["1","3","2","4"])).toMatchObject({median:"2.50",mean:"2.50",p05:"1.15",p95:"3.85"});
});

test("invalid distributions, overrides, and horizon are rejected",()=>{
  for(const v of [{min:"invalid"},{min:"4"},{distribution:"normal",center:"2",deviation:"0"},{distribution:"triangular",center:"5"},{to:3}])
    expect(schema.safeParse({...plan,variables:[{...variable,...v}]}).success).toBe(false);
  expect(schema.safeParse({...plan,periods:0}).success).toBe(false);
  expect(schema.safeParse({...plan,base:{discount:"105"}}).success).toBe(false);
});

test("comparisons reject drift and use decimal deltas",()=>{
  const a={plan,baseline:"b",snapshot:"s",engine:"1",summary:project({plan,facts:[item]}).summary};
  expect(difference(a,{...a,summary:{...a.summary,revenue:"2.10"}}).revenue).toBe("0.30");
  expect(()=>difference(a,{...a,snapshot:"other"})).toThrow("Incompatible");
});
