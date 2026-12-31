import { createHash, randomUUID } from "node:crypto";
import { Client } from "pg";
import { expect, type Page } from "@playwright/test";
import type { Library } from "@/modules/sim/application/contracts";
import { exerciseDecision } from "./decision";

export async function exerciseSimulation(page: Page) {
  const org=(await page.context().cookies()).find(c=>c.name==="last-piece-org")!.value;
  const headers={origin:new URL(page.url()).origin,"x-workspace":org};
  const get=async (path="/api/simulation")=>{
    const response=await page.request.get(path,{headers});
    expect(response.status(),await response.text()).toBe(200);
    return response.json();
  };
  const library=():Promise<Library>=>get();
  const post=async (data:object)=>{
    const response=await page.request.post("/api/simulation",{headers,data});
    expect(response.ok(),await response.text()).toBe(true);
    return response.json();
  };
  const wait=async (id:string,status="complete")=>{
    await expect.poll(async()=> (await library()).jobs.find(j=>j.id===id)?.status,{timeout:15000}).toBe(status);
    return get("/api/simulation?run="+id);
  };
  const before=await get("/api/model");
  await page.goto("/simulation");
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  await button("New baseline").click();
  await page.getByLabel("Scenario name").fill("Reference");
  await page.getByLabel("Product or service").selectOption("A");
  await page.getByRole("combobox",{name:"Variant",exact:true}).selectOption("PACK");
  await page.getByLabel("Start date").fill("2026-01-01");
  await page.getByLabel("Opening cash").fill("100");
  await page.getByLabel("Staff count").fill("0");
  await page.getByLabel("Expense lag").fill("0");
  await button("Save scenario").click();
  await button("Run scenario").click();
  await expect(page.getByText("Commitment calendar",{exact:true})).toBeVisible({timeout:12000});
  const first=(await library()).jobs[0];
  const evidence=await wait(first.id);
  expect(evidence.result.summary.cash).toBe("-133.00");
  await button("Branch").click();
  await page.getByLabel("Scenario name").fill("Upside");
  await page.getByLabel("Financing draw").fill("20");
  await button("Save scenario").click();
  await button("Run scenario").click();
  await expect(page.getByText("Against Reference",{exact:false})).toBeVisible();
  await expect(page.getByText("107.00",{exact:true}).first()).toBeVisible({timeout:10000});
  const branch=(await library()).versions[0];
  expect(branch.baseline).toEqual(first.revision);
  const duplicated=await post({action:"duplicate",version:branch.id,plan:{...branch.plan,name:"Copy"}});
  await post({action:"archive",version:duplicated.version});
  expect((await library()).versions.find(v=>v.id===duplicated.version)?.archived).toBe(true);
  await post({action:"restore",version:duplicated.version});
  const edited=await post({action:"edit",version:branch.id,plan:{...branch.plan,opening:""}});
  const missing=await post({action:"run",id:randomUUID(),version:edited.version});
  expect((await wait(missing.job,"incomplete")).result.summary.cash).toBeNull();
  const monte={...branch.plan,trials:5000,variables:[{key:"fixed",distribution:"uniform",from:1,to:12,min:"1",max:"4",center:"",deviation:""}]};
  const long=await post({action:"branch",version:branch.id,plan:monte});
  const launch=()=>post({action:"run",id:randomUUID(),version:long.version});
  const [a,b]=await Promise.all([launch(),launch()]);
  expect(a.job).toEqual(b.job);
  await post({action:"cancel",id:a.job});
  expect((await wait(a.job,"cancelled")).result).toBeNull();
  const short=await post({action:"branch",version:branch.id,plan:{...monte,trials:20}});
  const job=await post({action:"run",id:randomUUID(),version:short.version});
  const uncertainty=await wait(job.job);
  expect(uncertainty.result.uncertainty.trials).toBe(20);
  expect((await get("/api/model")).records).toEqual(before.records);
  const rent=before.records.find((r:{kind:string})=>r.kind==="commitment");
  const correction=await page.request.post("/api/model",{headers,multipart:{
    command:JSON.stringify({action:"edit",kind:"commitment",values:{...rent.values,amount:"99"},version:rent.version}),
  }});
  expect(correction.status()).toBe(200);
  const corrected=await get("/api/model");
  const replay=await post({action:"run",id:randomUUID(),version:short.version,replay:job.job});
  expect(await wait(replay.job)).toEqual(uncertainty);
  const db=new Client({connectionString:process.env.TEST_ADMIN_URL});
  await db.connect();
  try {
    const unavailable=randomUUID();
    const engine="test-unavailable";
    const digest=createHash("sha256").update(JSON.stringify({engine,plan:uncertainty.plan,snapshotDigest:uncertainty.snapshotDigest},
      (_,v)=>v && typeof v==="object" && !Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)).digest("hex");
    await db.query("INSERT INTO sim_run(id,org,actor,revision,engine,runtime,digest) VALUES ($1,$2,$3,$4,$5,'test',$6)",
      [unavailable,org,first.actor,short.version,engine,digest]);
    await post({action:"resume",id:unavailable});
    expect((await wait(unavailable,"failed")).result).toBeNull();
    const failure=(await library()).jobs.find(j=>j.id===unavailable);
    expect(failure?.error).toMatch(/Pinned engine unavailable/);
    expect((await get("/api/model")).records).toEqual(corrected.records);
    const other=(await db.query("select org_id from membership where user_id='b'")).rows[0].org_id;
    const foreign=(await db.query("insert into sim_scenario(org,actor) values ($1,'b') returning id",[other])).rows[0];
    const snap=(await db.query("select id from sim_snapshot where org=$1 limit 1",[other])).rows[0];
    const version=(await db.query("insert into sim_revision(org,actor,scenario,number,snapshot,operation,plan) values ($1,'b',$2,1,$3,'baseline','{}') returning id",[other,foreign.id,snap.id])).rows[0];
    const foreignRun=(await db.query("insert into sim_run(org,actor,revision,engine,runtime,digest) values ($1,'b',$2,'foreign','foreign','foreign') returning id",[other,version.id])).rows[0];
    const financed=(await library()).jobs.find(j=>j.revision===branch.id && j.status==="complete")!;
    await exerciseDecision(page,db,headers,first.id,financed.id,foreignRun.id);
  } finally {await db.end();}
  expect((await page.request.get("/api/simulation?run="+first.id,{headers:{...headers,"x-workspace":randomUUID()}})).status()).toBe(403);
}
