import { analyze, specSchema } from "@/modules/decision/domain/analysis";
import type { RecordView } from "@/modules/model/domain/catalog";
import { project } from "@/modules/sim/domain/v1/project";
import { blankPlan, type Inputs, type Result, type Plan } from "@/modules/sim/domain/v1/types";
import { execute } from "@/modules/sim/domain/v1/uncertainty";

const facts:RecordView[]=[{kind:"item",values:{basis:"fact",code:"service",kind:"service",currency:"USD",unit_cost:"0"},archived:false,version:1,created:"",updated:"",sourceRow:null,batch:null}];
const base:Plan={...blankPlan(),name:"A",currency:"USD",item:"service",start:"2028-01-01",frequency:"day",periods:1,opening:"0",base:{price:"2",demand:"10",fixed:"10",collection:"0",expenses:"0"}};
const second:Plan={...base,name:"B",base:{...base.base,price:"1",fixed:"0",demand:"7"}};
const alternatives=[{name:"A",run:"40000000-0000-4000-8000-000000000001"},{name:"B",run:"40000000-0000-4000-8000-000000000002"}];
function sources(a=base,b=second){
  return new Map<string,{inputs:Inputs;result:Result}>([a,b].map((plan,i)=>{const inputs={plan,facts};return [alternatives[i].run,{inputs,result:project(inputs)}];}));
}
const spec=(args:Record<string,unknown>={})=>specSchema.parse({title:"Supplier choice",category:"Contracts",alternatives,...args});
const conditions=[{name:"Pressure",overrides:{demand:"6"},weight:3}];

test("computes regret from each world's best attainable payoff and normalizes criterion weights",()=>{
  const r=analyze(spec({conditions}),sources());
  expect(r.worlds.map(w=>w.rows.map(r=>r.regret))).toEqual([["0","3"],["4","0"]]);
  expect(r.criteria[0]).toMatchObject({minimaxRegret:"4",weighted:"4",laplace:"6",maximin:"2",maximax:"10"});
  expect(r.criteria[1]).toMatchObject({minimaxRegret:"3",weighted:"6.25"});
  expect(r.recommended).toEqual(["B"]);
  expect(analyze(spec({conditions,criterion:"maximax"}),sources()).recommended).toEqual(["A"]);
  expect(specSchema.safeParse({...spec(),conditions:[{name:"Drop",overrides:{demand:"2"}}],criterion:"weighted"}).success).toBe(false);
});

test("cost-oriented frontier preserves tradeoffs and ties, and regret excludes infeasible actions",()=>{
  const input=spec({conditions,pareto:["outflow","revenue"],objective:"outflow"});
  const r=analyze(input,sources());
  expect(r.worlds[0].frontier).toEqual(["A","B"]);
  expect(r.recommended).toEqual(["B"]);
  expect(r.worlds[0].rows[0].regret).toBe("10");
  expect(analyze({...input,directions:{outflow:"max"}},sources()).worlds[0].frontier).toEqual(["A"]);
  const constrained=analyze(spec({conditions,constraints:[{metric:"operating",op:">=",value:"5"}]}),sources());
  expect(constrained.worlds[1].rows[0]).toMatchObject({feasible:false,regret:null});
  expect(constrained.criteria[0].minimaxRegret).toBeNull();
  expect(constrained.recommended).toEqual(["B"]);
  expect(analyze(input,sources(base,base)).recommended).toEqual(["A","B"]);
});

test("reprojects sensitivity ranges including existing period overrides, crossing brackets and joint interactions",()=>{
  const input=sources({...base,changes:[{key:"price",from:1,to:1,value:"2"}]});
  const r=analyze(spec({sensitivity:[{key:"demand",low:"0",high:"10"},{key:"price",low:"1",high:"3"}]}),input);
  expect(r.sensitivity.tornado.find(t=>t.name==="A" && t.key==="demand")).toMatchObject({impact:"20",slope:"2",breakEven:{low:"5",high:"5"}});
  expect(r.sensitivity.scenarios.find(s=>s.overrides.price==="1" && s.overrides.demand===undefined)?.reversals).toContain("A / B");
  const both=r.sensitivity.scenarios.find(s=>s.overrides.price==="1" && s.overrides.demand==="0");
  expect(both?.interactions.A).toBe("10");
  expect(input.get(alternatives[0].run)?.inputs.plan.changes[0].value).toBe("2");
});

test("combined stress and recovery re-optimize under exactly the same constraints",()=>{
  const r=analyze(spec({conditions:[{name:"Shock",overrides:{demand:"6",delay:"5"}}],recovery:[{name:"Cut overhead",overrides:{fixed:"0"}}]}),sources());
  expect(r.worlds[0].winners).toEqual(["A"]);
  expect(r.worlds[1].winners).toEqual(["B"]);
  expect(r.worlds[1].rows[0].metrics.cash).toBe("-10.00");
  expect(r.recovery[0].winners.map(w=>JSON.parse(w))).toEqual([["A","Cut overhead"]]);
  expect(r.recovery[0].rows.find(r=>r.alternative==="A" && r.action==="Cut overhead")).toMatchObject({delta:"10",metrics:{cash:"0.00"}});
});

test("risk derives inclusive thresholds and empirical tails only from matching, unmodified saved trials",async()=>{
  const p:Plan={...base,trials:100,variables:[{key:"demand",distribution:"uniform",min:"0",max:"10",from:1,to:1,center:"",deviation:""}]};
  const input=sources(p),source=input.get(alternatives[0].run)!;
  source.result=await execute(source.inputs,async()=>{});
  const decision=spec({conditions,thresholds:[{metric:"operating",op:">=",value:"0"},{metric:"volume",op:"<=",value:"2"}]});
  const result=analyze(decision,input),audit=result.risk[0];
  expect(analyze(decision,input)).toEqual(result);
  const saved=source.result.uncertainty!.operating.samples.map(Number).sort((a,b)=>a-b);
  expect(Number(audit.lossPercent)).toBe(saved.filter(v=>v<0).length);
  expect(audit.thresholds[0].hits).toBe(saved.filter(v=>v>=0).length);
  expect(audit.thresholds[1].percent).toBeNull();
  expect(result.worlds[0].rows[0].metrics.lossProbability).toBe(audit.lossPercent);
  expect(result.worlds[1].rows[0].metrics.lossProbability).toBeNull();
  const dist=audit.distributions.find(d=>d.metric==="operating")!;
  expect(Number(dist.tailMean)).toBeCloseTo(saved.slice(0,5).reduce((a,b)=>a+b)/5,2);
  expect(dist.histogram.reduce((s,b)=>s+b.count,0)).toBe(100);
  expect(result.risk[1].lossPercent).toBeNull();
  expect(result.worlds[1]).not.toHaveProperty("risk");
});

test("growth and fulfillment timing use comparable projected periods, not invented lead times",()=>{
  const p={...base,periods:2,changes:[{key:"demand" as const,from:2,to:2,value:"30"}]};
  const r=analyze(spec({objective:"fulfillmentPeriod",pareto:["growth","fulfillmentPeriod"]}),sources(p,{...second,periods:2}));
  expect(r.worlds[0].rows[0].metrics).toMatchObject({growth:"200.00",fulfillmentPeriod:"1.75"});
  expect(r.recommended).toEqual(["B"]);
  expect(r.worlds[0].frontier).toEqual(["A","B"]);
});

test("rejects incompatible runs, invalid driver values and excess work; never recommends on incomplete data",()=>{
  expect(()=>analyze(spec(),sources(base,{...second,start:"2029-01-01"}))).toThrow(/Incompatible/);
  expect(()=>analyze(spec(),new Map())).toThrow(/Missing saved run/);
  expect(()=>spec({sensitivity:[{key:"staffing",low:"0.2",high:"4"}]})).toThrow();
  expect(analyze(spec(),sources({...base,opening:""},{...second,opening:""})).recommended).toEqual([]);
  const input=sources({...base,periods:120},{...second,periods:120});
  input.get(alternatives[0].run)!.inputs.facts=Array(20000).fill(facts[0]);
  expect(()=>analyze(spec({conditions}),input)).toThrow(/budget/);
});
