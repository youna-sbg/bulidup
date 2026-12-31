import "server-only";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { provisionWorkspace, type Transaction, Denied } from "@/server/auth/access";
import { catalog } from "@/modules/model/domain/catalog";
import { runCommand } from "@/modules/model/application/business";
import { command, savedInputs } from "@/modules/sim/application/service";
import { blankPlan, type Plan } from "@/modules/sim/domain/v1/types";
import { dispatch } from "@/worker/simulation";
import { decide } from "@/modules/decision/application/service";
import { asOf, businessYear, csvBatch, dataset, seed } from "./data";
import { demoEnabled } from "./gate";

async function populate(tx:Transaction, org:string) {
  const {groups,cash}=businessYear();
  const counts: Record<string,number>={};
  // Catalog order places referenced entities before dependants. A single
  // rejected source row aborts the entire setup, including tenant allocation.
  for(const {key:kind} of catalog){
    const rows=groups.get(kind);
    if(!rows)continue;
    const {csv,mapping}=csvBatch(kind,rows);
    const file=new File([csv],"DEMO-harbor-v1-"+kind+".csv",{type:"text/csv"});
    const checked=await runCommand(org,{kind,mapping,action:"preview"},file);
    if(checked.valid!==rows.length)throw new Error(kind+": "+String(checked.errors).slice(0,160));
    const committed=await runCommand(org,{kind,mapping,action:"commit",confirmation:checked.confirmation},file);
    if(committed.imported!==rows.length)throw new Error("Incomplete demo import: "+kind);
    counts[kind]=committed.imported;
  }

  const base:Plan={...blankPlan(),name:"01 · Harbor baseline",item:"D01",variant:"D01-BLUE",
    currency:"USD",customer:"C01",supplier:"S1",start:asOf,periods:6,opening:String(cash),
    reserve:String(cash-15000),overdue:"7",seed,base:{demand:"180",replenish:"180",
      capacity:"230",fixed:"2300",variable:"2",staffing:"1",hours:"120",wage:"18",payroll:"0",expenses:"0"}};
  const plans:Plan[]=[
    base,
    {...base,name:"02 · Price +10%",base:{...base.base,price:"132",demand:"162"}},
    {...base,name:"03 · Demand shock",base:{...base.base,demand:"126"}},
    {...base,name:"04 · North Loom delay",changes:[
      {key:"replenish",from:1,to:1,value:"0"},{key:"replenish",from:2,to:2,value:"360"}]},
    {...base,name:"05 · Inlet express",supplier:"S2",base:{...base.base,unitCost:"76"}},
    {...base,name:"06 · Bridge prepayment",earlyRepayments:[{facility:"BRIDGE",date:"2026-02-10",principal:"6000"}]},
  ];
  const alternatives:{name:string;run:string}[]=[];
  let baseline:string|undefined;
  for(const plan of plans){
    const {version}=await command(org,baseline?{action:"branch",version:baseline,plan}:{action:"baseline",plan});
    if(!version)throw new Error("Missing revision");
    baseline??=version;
    const {dispatch:ticket}=await command(org,{action:"run",version,id:randomUUID()});
    if(!ticket)throw new Error("Missing run ticket");
    await dispatch(ticket,tx);
    const {job}=await savedInputs(tx,org,ticket.id);
    if(job.status!=="complete")throw new Error(job.result?.gaps[0]??job.error??"Incomplete demo run");
    alternatives.push({name:plan.name,run:ticket.id});
  }

  const action={cost:"0",lostMargin:"0",penalty:"0",disruption:"0",shortage:"0",feasible:"yes"};
  const economics={expedite:{start:asOf,opening:base.opening,reserve:base.reserve,currency:"USD",
    discountRate:"9",common:[],due:"2026-01-01",dailyDelayCost:"180",downsideArrival:"2026-01-05",
    standard:{...action,name:"Consolidated",arrival:"2026-02-01"},
    accelerated:{...action,name:"Direct freight",arrival:"2026-01-01"},alternatives:[]}};
  const cases=[
    {spec:{title:"01 · Price vs volume",category:"Pricing",objective:"operating",
      alternatives:alternatives.slice(0,3),pareto:["operating","volume"],
      conditions:[{name:"Cost squeeze",overrides:{unitCost:"85"}}],
      sensitivity:[{key:"demand",low:"40",high:"200"}],breakEvenTarget:"0"}},
    {spec:{title:"02 · North Loom vs Inlet",category:"Supply",objective:"operating",
      alternatives:[alternatives[0],alternatives[3],alternatives[4]],pareto:["lost","minimum","operating"],
      conditions:[{name:"Peak season",overrides:{demand:"220"}}]}},
    {spec:{title:"03 · Expedite ceiling",category:"Logistics",objective:"lost",
      alternatives:[alternatives[0],alternatives[3],alternatives[4]]},economics},
    {spec:{title:"04 · Bridge vs internal cash",category:"Funding",objective:"minimum",
      alternatives:[alternatives[0],alternatives[5]],funding:{facility:"BRIDGE",discountRate:"9"}}}
  ];
  for(const example of cases){
    const {review}=await decide(org,{...example,action:"evaluate"});
    await decide(org,{...example,action:"save",review});
  }
  return {counts,runs:alternatives.length,decisions:cases.length};
}

export function setupDemo(headers:Headers,target:string|null) {
  if(!demoEnabled(headers))throw new Denied(403);
  return provisionWorkspace(async tx=>{
    const {rows}=await tx.execute<{workspace:string;fresh:boolean}>(
      sql`select * from public.local_demo_workspace(${target}::uuid,${dataset})`);
    return {orgId:rows[0].workspace,fresh:rows[0].fresh};
  },populate);
}
