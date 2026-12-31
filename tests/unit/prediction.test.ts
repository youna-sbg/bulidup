import { evaluateStock, evaluateMetrics } from "@/modules/bi/domain/evaluation";
import { blankPlan, engineVersion } from "@/modules/sim/domain/v1/types";
import { project } from "@/modules/sim/domain/v1/project";
import type { ForecastObservation } from "@/modules/bi/infrastructure/actuals";

test("scores only prospective forecasts with matched closing counts; zero actuals are observations",()=>{
  const periods=["01","02","03","04","05","06"].map(m=>({start:`2025-${m}-01`,end:`2025-${m}-28`,inventory:"2.300001"}));
  const counts=[{day:"2025-01-28",amount:"80",n:1},{day:"2025-02-28",amount:"0",n:1},{day:"2025-03-28",amount:"2.300002",n:2},{day:"2025-04-28",amount:null,n:2}];
  const scored=evaluateStock(periods,counts,"2025-01-02T00:00:00Z","2025-06-28","kg");
  expect(scored).toMatchObject({eligible:4,matched:2,mae:"1.150001"});
  expect(scored.rows.map(r=>r.error)).toEqual([null,"-2.300001","0.000001",null,null,null]);
  expect(evaluateStock(periods,counts,"2025-01-02","2025-06-28",null)).toMatchObject({eligible:0,matched:0,mae:null});
  expect(evaluateStock(periods,counts,"2025-01-02","2025-06-28","kg",false)).toMatchObject({eligible:0,matched:0,mae:null,method:expect.stringContaining("incomplete")});
});

const plan={...blankPlan(),start:"2025-01-01",periods:4,item:"X",resource:"R",currency:"USD",base:{resourceUse:"3",demand:"1"},
  changes:[{key:"capacity" as const,from:3,to:3,value:"0"}]};
const periods=project({plan,facts:[]}).periods.map(p=>({...p,capacity:"2.3"}));
const context={unit:"kg",resourceUnit:"hours",finished:"2025-01-01T00:00:00Z",today:"2025-04-30",engine:engineVersion,complete:true};
const observation=(bucket:number,metric:ForecastObservation['metric'],amount:string|null)=>({bucket,metric,amount,sources:2,latest:"2025-06-01",example:"source v2"});
test("matches only closed prospective periods; uses decimal errors and excludes missing observations and direct capacity overrides",()=>{
  const metrics=evaluateMetrics(plan,periods,[observation(0,"demand","90"),observation(1,"demand","1.000001"),observation(2,"demand","0"),
    observation(1,"fixed","0"),observation(1,"capacity","8"),observation(2,"capacity","900"),observation(3,"capacity","1")],context);
  const demand=metrics.find(m=>m.metric==="demand")!;
  expect(demand).toMatchObject({eligible:2,matched:2,unit:"kg",mae:"0.5000005"});
  expect(demand.rows.map(r=>r.error)).toEqual([null,"0.000001","-1",null]);
  expect(metrics.find(m=>m.metric==="fixed")).toMatchObject({eligible:2,matched:1,mae:"0",unit:"USD"});
  const capacity=metrics.find(m=>m.metric==="capacity")!;
  expect(capacity).toMatchObject({eligible:1,matched:1,mae:"0.366666"});
  expect(capacity.rows[1]).toMatchObject({actual:"2.666666",sources:2,example:"source v2"});
  expect(capacity.rows[2].reason).toContain("Direct output limit");
});

test("does not score incompatible definitions, partial runs, or quantities without frozen units",()=>{
  const metrics=evaluateMetrics(plan,periods,[],{...context,unit:null});
  for(const metric of ["cash","revenue","operating","utilization","demand","capacity"]) {
    const entry=metrics.find(m=>m.metric===metric)!;
    expect(entry.reason).toBeTruthy();expect(entry).toMatchObject({eligible:0,matched:0,mae:null});
  }
  expect(evaluateMetrics(plan,periods,[observation(1,"fixed","0")],{...context,complete:false}).find(m=>m.metric==="fixed")?.reason).toMatch(/Incomplete run/);
});

test("legacy and financing-aware ledgers agree on observed demand; unknown ledgers do not score",()=>{
  const demand=(engine:string)=>evaluateMetrics(plan,periods,[observation(1,"demand","3")],{...context,engine}).find(m=>m.metric==="demand");
  expect(demand("period-ledger/1")).toEqual(demand("period-ledger/2"));
  expect(demand("period-ledger/1")).toMatchObject({matched:1,mae:"2"});
  expect(demand("unknown")).toMatchObject({matched:0,mae:null});
});
