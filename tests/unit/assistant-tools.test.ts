import { after } from "next/server";
import { executeTool } from "@/modules/assistant/tools";
import { intentSchema, plannerIntentSchema } from "@/modules/assistant/intents";
import { readMetricEvidence, readForecast } from "@/modules/bi/application/service";
import { forecastView } from "@/modules/bi/domain/forecast";
import { decide, DecisionProblem, type DecisionEvidence } from "@/modules/decision/application/service";
import { branchAndRun, savedInputs, scenarioInputs } from "@/modules/sim/application/service";
import { blankPlan, type Plan, type Inputs } from "@/modules/sim/domain/v1/types";
import { project } from "@/modules/sim/domain/v1/project";
import { dispatch } from "@/worker/simulation";

jest.mock("server-only",()=>({}));
jest.mock("next/server",()=>({after:jest.fn()}));
jest.mock("@/server/auth/access",()=>({authorized:jest.fn((_:string,__:string,op:(tx:object,ctx:object)=>unknown)=>op({},{userId:"reviewer"}))}));
jest.mock("@/modules/bi/application/service",()=>({readMetricEvidence:jest.fn(),readForecast:jest.fn()}));
jest.mock("@/modules/model/application/business",()=>({factualLookup:jest.fn()}));
jest.mock("@/modules/decision/application/service",()=>({decide:jest.fn(),DecisionProblem:class extends Error {}}));
jest.mock("@/modules/sim/application/service",()=>({...jest.requireActual("@/modules/sim/application/service"),branchAndRun:jest.fn(),savedInputs:jest.fn(),scenarioInputs:jest.fn()}));
jest.mock("@/worker/simulation",()=>({dispatch:jest.fn()}));

const revision="456789ab-1234-4000-8000-123456789abc",snapshot="456789ab-1234-4000-8000-123456789abd",snapshotDigest="e".repeat(64);
const org="456789ab-1234-4000-8000-123456789abe", run="456789ab-1234-4000-8000-123456789abf";
const plan:Plan={...blankPlan(),name:"Baseline",currency:"USD",item:"X",start:"2026-01-01",frequency:"day",periods:2,opening:"0",
  base:{price:"10",unitCost:"0",collection:"0"},changes:[{key:"demand",from:1,to:1,value:"1"}],
  variables:[{key:"demand",distribution:"uniform",from:1,to:2,min:"0",max:"10",center:"",deviation:""}]};
const facts:Inputs["facts"]=[{kind:"item",values:{code:"X",kind:"service",basis:"fact",unit_of_measure:"units"},archived:false,created:"",updated:"",version:1,batch:null,sourceRow:null}];
const oldKey=process.env.BETTER_AUTH_SECRET;
beforeAll(()=>{process.env.BETTER_AUTH_SECRET="A local test key, never a real credential";});
afterAll(()=>{if(oldKey===undefined) delete process.env.BETTER_AUTH_SECRET;else process.env.BETTER_AUTH_SECRET=oldKey;});
beforeEach(()=>jest.clearAllMocks());

test("preview freezes exact absolute changes; only unmodified, tenant-bound explicit confirmation enqueues",async()=>{
  jest.mocked(scenarioInputs).mockResolvedValue({revision,snapshot,snapshotDigest,plan,facts});
  const r=await executeTool(org,{tool:"whatIf",revision,overrides:{demand:"5"}},true);
  expect(r.kind).toBe("preview");
  const frozen=intentSchema.parse(JSON.parse(JSON.stringify(r.followup)));
  if(frozen.tool!=="confirmScenario") throw new Error("missing server followup");
  expect(plannerIntentSchema.safeParse(frozen).success).toBe(false);
  expect(frozen.plan).toMatchObject({base:{demand:"5"},changes:[],variables:[]});
  expect(plan.changes).toHaveLength(1);
  expect(r.data).toMatchObject({source:{revision,snapshot,snapshotDigest},summary:{revenue:"100.00"}});
  expect((await executeTool(org,frozen,false)).kind).toBe("clarification");
  expect((await executeTool(snapshot,frozen,true)).kind).toBe("clarification");
  expect((await executeTool(org,{...frozen,plan:{...frozen.plan,reserve:"100"}},true)).kind).toBe("clarification");
  expect(branchAndRun).not.toHaveBeenCalled();
  const ticket={org,id:frozen.job,actor:"reviewer"};
  jest.mocked(branchAndRun).mockResolvedValue({revision:snapshot,job:frozen.job,status:"queued",dispatch:ticket});
  const result=await executeTool(org,frozen,true);
  expect(result.followup).toEqual({tool:"forecast",run:frozen.job});
  expect(branchAndRun).toHaveBeenCalledWith(org,revision,snapshotDigest,frozen.engine,frozen.plan,frozen.job);
  const work=jest.mocked(after).mock.calls[0][0];
  if(typeof work==="function") await work();
  expect(dispatch).toHaveBeenCalledWith(ticket);
});

test("status-only reads continue for pending jobs; complete forecasts preserve dated observations and coverage",async()=>{
  const input={job:{id:run,status:"queued",result:null,digest:"i",engine:"v",finished:null},inputs:{plan,facts},record:{id:snapshot,digest:snapshotDigest},version:{id:revision,baseline:null}};
  const mock=(v:unknown)=>jest.mocked(savedInputs).mockResolvedValue(v as Awaited<ReturnType<typeof savedInputs>>);
  mock(input);
  const pending=await executeTool(org,{tool:"forecast",run},false);
  expect(pending.followup).toEqual({tool:"forecast",run});
  expect(pending.data).toMatchObject({status:"queued",source:{run,snapshot,revision}});
  expect(readForecast).not.toHaveBeenCalled();
  const result=project({plan,facts});
  mock({...input,job:{...input.job,status:"complete",result,finished:new Date()}});
  const obs={end:"2026-01-02",eligible:true,predicted:"2",actual:"3",error:"1",sources:1};
  const view=forecastView({id:run,name:plan.name,version:1,baseline:true,item:"X",currency:"USD",status:"complete",finished:plan.start},plan,result,
    {facts,digest:snapshotDigest,captured:plan.start},"v","i",revision);
  jest.mocked(readForecast).mockResolvedValue({...view,snapshotId:snapshot,metricEvaluation:{asOf:plan.start,metrics:[]},evaluation:{unit:"units",eligible:1,matched:1,mae:"1",method:"Closing inventory",rows:[obs]}});
  const done=await executeTool(org,pending.followup!,false);
  expect(done.followup).toBeUndefined();
  expect(done.data).toMatchObject({evaluation:{mae:"1",eligible:1,matched:1,observations:{rows:[obs]}}});
  const missing=await executeTool(org,{tool:"risk",run},false);
  expect(missing.kind).toBe("clarification");
  expect(missing.data).not.toHaveProperty("lossPercent");
});

test("metric never merges incompatible units and preserves missing versus zero with provenance",async()=>{
  const i={tool:"metric",metric:"stock",from:"2026-01-01",to:"2026-01-02",currency:"USD"} as const;
  const row={bucket:0,metric:"stock" as const,unit:"each",amount:"0",sources:1,missing:0,latest:i.to,updated:i.to};
  const ref={kind:"stock",version:4,code:"A",updated:i.to,day:i.to,unit:"each",amount:"0",batch:null,sourceRow:null,metric:"stock" as const,related:null};
  const response={rows:[row],detail:{rows:[ref],more:false},period:{id:0,start:i.from,end:i.to},comparison:{id:-1,start:"2025-12-30",end:"2025-12-31"},alerts:[]};
  jest.mocked(readMetricEvidence).mockResolvedValue({...response,rows:[row,{...row,unit:"kg"}]});
  expect((await executeTool(org,i,false)).kind).toBe("clarification");
  jest.mocked(readMetricEvidence).mockResolvedValue(response);
  const zero=await executeTool(org,{...i,unit:"each"},false);
  expect(zero).toMatchObject({kind:"evidence",data:{source:{unit:"each",from:i.from},value:"0",sources:[ref]}});
  jest.mocked(readMetricEvidence).mockResolvedValue({...response,rows:[{...row,amount:null}]});
  expect(await executeTool(org,i,false)).toMatchObject({kind:"clarification",data:{value:null}});
});

test("toman is ten rials without FX or changes to canonical precision",async()=>{
  const change={tool:"whatIf" as const,revision,overrides:{price:"123.456789"},priceUnit:"toman"};
  jest.mocked(scenarioInputs).mockResolvedValue({revision,snapshot,snapshotDigest,plan,facts});
  expect(await executeTool(org,change,false)).toMatchObject({kind:"clarification",data:{currency:"USD"}});
  jest.mocked(scenarioInputs).mockResolvedValue({revision,snapshot,snapshotDigest,plan:{...plan,currency:"IRR"},facts});
  expect(await executeTool(org,change,false)).toMatchObject({kind:"preview",followup:{plan:{base:{price:"1234.56789"}}}});
  const day="2026-01-01",row={bucket:0,metric:"revenue" as const,unit:"IRR",amount:"9007199254740993.000001",sources:1,missing:0,latest:day,updated:day};
  jest.mocked(readMetricEvidence).mockResolvedValue({rows:[row],detail:null,period:{id:0,start:day,end:day},comparison:{id:-1,start:day,end:day},alerts:[]});
  expect(await executeTool(org,{tool:"metric",metric:"revenue",currency:"IRR",displayToman:true,from:day,to:day},false)).toMatchObject({kind:"evidence",data:{value:row.amount,toman:"900719925474099.3000001",unit:"IRR"}});
});

test("saving a decision freezes facility comparison, selection, rationale and review and rechecks changed evidence",async()=>{
  const intent=plannerIntentSchema.parse({tool:"decision",spec:{title:"Choose",category:"Supply",funding:{facility:"LOAN",discountRate:"5"},alternatives:[{name:"A",run},{name:"B",run:revision}]},selected:"A",rationale:"Reserve test"});
  if(intent.tool!=="decision") throw new Error();
  const facility={...facts[0],kind:"facility",version:2,values:{code:"LOAN",currency:"USD"}},path={minimum:"2",ending:"10",firstReserveBreach:null};
  const evidence={spec:intent.spec,analysis:{worlds:[],criteria:[],recommended:[],sensitivity:{tornado:[],scenarios:[]},risk:[],recovery:[]},sources:[],selected:"A",rationale:intent.rationale,
    funding:{method:"frozen-facility/1",discountRate:"5",facility,installments:[],repayments:[],scenarios:[{run,name:"A",interest:"2",fees:"0",financingCost:"2",financingPVAdvantage:"-1",preferred:"Self-funding",self:path,financed:path,schedule:[]}]}} as unknown as DecisionEvidence;
  jest.mocked(decide).mockResolvedValue({evidence,review:snapshotDigest});
  const r=await executeTool(org,intent,true),frozen=intentSchema.parse(JSON.parse(JSON.stringify(r.followup)));
  expect(r.data).toMatchObject({funding:{discountRate:"5",facility:{kind:"facility",code:"LOAN",version:2},scenarios:[{run,preferred:"Self-funding",financingCost:"2"}]}});
  expect(frozen.tool).toBe("confirmDecision");
  if(frozen.tool!=="confirmDecision") throw new Error();
  expect(plannerIntentSchema.safeParse(frozen).success).toBe(false);
  expect(await executeTool(org,{...frozen,selected:"B"},true)).toMatchObject({kind:"clarification"});
  expect(decide).toHaveBeenCalledTimes(1);
  jest.mocked(decide).mockRejectedValueOnce(new DecisionProblem("Inputs changed",409));
  expect(await executeTool(org,frozen,true)).toMatchObject({kind:"clarification",title:"Inputs changed"});
  expect(decide).toHaveBeenLastCalledWith(org,expect.objectContaining({action:"save",review:snapshotDigest,selected:"A",rationale:"Reserve test"}),frozen.id);
});
