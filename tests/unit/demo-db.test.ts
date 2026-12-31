import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { getDb } from "@/server/db";
import { choices } from "@/server/auth/access";
import { setupDemo } from "@/modules/demo/service";
import { readWorkspace, runCommand } from "@/modules/model/application/business";
import { dashboard } from "@/modules/bi/application/service";
import { reportFilters } from "@/modules/demo/data";
import { library,command,readSimulation } from "@/modules/sim/application/service";
import { dispatch } from "@/worker/simulation";
import { decisionLibrary,readDecision } from "@/modules/decision/application/service";

let mockActor="alpha";
jest.mock("server-only",()=>({}));
jest.mock("@/server/auth",()=>({identity:async()=>mockActor?{user:{id:mockActor}}:null}));
const suite=process.env.DEMO_TEST_ADMIN?describe:describe.skip;
suite("demo lifecycle on local migrated PostgreSQL",()=>{
  const admin=new Pool({connectionString:process.env.DEMO_TEST_ADMIN});
  const headers=new Headers({host:"127.0.0.1:3000"});
  const open=(id:string|null=null)=>setupDemo(headers,id);
  const previous=process.env;
  beforeAll(async()=>{
    process.env={...previous,NODE_ENV:"development",LAST_PIECE_DEMO:"true",BETTER_AUTH_URL:"http://127.0.0.1:3000"};
    await admin.query("insert into app_user(id,name,email) values ('alpha','Demo','alpha@example.test'),('beta','Other','beta@example.test')");
  });
  afterAll(async()=>{process.env=previous;await admin.end();await getDb().$client.end();});
  test("atomic creation, validated imports, reports, replay and owner-only reset",async()=>{
    mockActor="";
    await expect(open()).rejects.toMatchObject({status:401});
    mockActor="alpha";
    const [personal]=await choices();
    const {orgId:org,result}=await open();
    expect(result).toMatchObject({runs:6,decisions:4,counts:{item:13,party:29,invoice:72}});
    const model=await readWorkspace(org);
    expect(model.records).toHaveLength(1244);
    expect(model.records.every(row=>!!row.batch && !!row.sourceRow)).toBe(true);
    expect(await open()).toMatchObject({orgId:org,fresh:false});
    const sim=await library(org);
    expect(sim.jobs.filter(j=>j.status==="complete")).toHaveLength(6);
    const base=sim.jobs.find(j=>sim.versions.some(v=>v.id===j.revision && !v.baseline))!;
    const bi=await dashboard(org,{...reportFilters,run:base.id});
    expect(bi.forecast?.periods).toHaveLength(6);
    expect(bi.rows.filter(r=>r.metric==="revenue" && r.bucket>0 && Number(r.amount)>0)).toHaveLength(12);
    const metric=(key:string)=>Number(bi.rows.find(r=>r.bucket===0&&r.metric===key)?.amount);
    expect(metric("outstandingPrincipal")).toBe(12000);
    expect(metric("receivable")).toBeGreaterThan(0);
    expect(metric("payable")).toBeGreaterThan(0);
    const original=await readSimulation(org,base.id);
    expect(metric("closingCash")).toBe(Number(original.plan.opening));
    const replay=await command(org,{action:"run",id:randomUUID(),version:base.revision,replay:base.id});
    await dispatch(replay.dispatch!);
    expect((await readSimulation(org,replay.job!)).result).toEqual(original.result);
    const decisions=await decisionLibrary(org);
    expect(decisions.history).toHaveLength(4);
    for(const v of decisions.history){
      const opened=await readDecision(org,v.id,1,"history");
      const reply=await readDecision(org,v.id,1,"replay");
      expect(reply).toMatchObject({replayed:true});
      expect(reply.evidence).toEqual(opened.evidence);
      expect(reply.evidence.sources[0].run).toBe(base.id);
      if(v.title.startsWith("04"))expect(reply.evidence.funding?.scenarios).toHaveLength(2);
      if(v.title.startsWith("01"))expect(reply.evidence.analysis.sensitivity.tornado[0].breakEven).toBeTruthy();
    }
    for(const [kind,name] of [["item","items.csv"],["party","parties.csv"],["movement","movements.csv"]] as const){
      const content=await readFile(`public/demo-samples/${name}`,"utf8");
      const mapping=Object.fromEntries(content.split(/\r?\n/,1)[0].split(",").map((column,index)=>[column,index]));
      const file=new File([content],name,{type:"text/csv"});
      const preview=await runCommand(org,{action:"preview",kind,mapping},file);
      expect(preview).toMatchObject({valid:2,errors:[]});
      // Only the practice items are needed to validate the referenced movements.
      if(kind==="item")expect(await runCommand(org,{action:"commit",kind,mapping,confirmation:preview.confirmation},file))
        .toMatchObject({imported:2,errors:[]});
    }
    await expect(open(personal.orgId)).rejects.toThrow();
    mockActor="beta";
    await expect(readWorkspace(org)).rejects.toMatchObject({status:403});
    await expect(open(org)).rejects.toThrow();
    const other=(await choices())[0];
    mockActor="alpha";
    const reset=await open(org);
    expect(reset.orgId).not.toBe(org);
    expect(reset.result).toEqual(result);
    await expect(readWorkspace(org)).rejects.toMatchObject({status:403});
    await expect(open(org)).rejects.toThrow();
    expect((await choices()).map(c=>c.orgId).sort()).toEqual([personal.orgId,reset.orgId].sort());
    expect((await readWorkspace(personal.orgId)).records).toHaveLength(0);
    expect((await admin.query("select id from organization where demo_replaces=$1",[org])).rows).toEqual([{id:reset.orgId}]);
    expect((await admin.query(`select o.demo_retired_at is not null as retired,m.revoked_at is not null as revoked,
      (select count(*)::int from model_revision where org_id=o.id) revisions,
      (select count(*)::int from sim_run where org=o.id and status='complete') runs,
      (select count(*)::int from decision_revision where org=o.id) decisions
      from organization o join membership m on m.org_id=o.id where o.id=$1 and m.user_id='alpha'`,[org])).rows)
      .toEqual([{retired:true,revoked:true,revisions:1246,runs:7,decisions:4}]);
    mockActor="beta";
    expect(await choices()).toEqual([other]);
    await expect(readWorkspace(reset.orgId)).rejects.toMatchObject({status:403});
  },120000);
});
