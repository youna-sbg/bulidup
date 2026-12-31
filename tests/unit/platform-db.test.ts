import { createHash } from "node:crypto";
import { Pool } from "pg";
import { sql } from "drizzle-orm";
import { GET } from "@/app/api/bi/export/route";
import { authorized } from "@/server/auth/access";
import { getDb } from "@/server/db";
import { command, library } from "@/modules/sim/application/service";
import { blankPlan } from "@/modules/sim/domain/v1/types";
import { project } from "@/modules/sim/domain/v1/project";
import { runCommand, readWorkspace } from "@/modules/model/application/business";

let mockOrg="", mockActor:string|null="alpha";
jest.mock("server-only",()=>({}));
jest.mock("next/headers",()=>({cookies:async()=>({get:()=>mockOrg?{value:mockOrg}:undefined})}));
jest.mock("@/server/auth",()=>({identity:async()=>mockActor?{user:{id:mockActor}}:null}));

const suite=process.env.PLATFORM_TEST_ADMIN_URL?describe:describe.skip;
suite("platform routes and services on migrated PostgreSQL",()=>{
  let db:Pool, org:string, foreign:string;
  const plan={...blankPlan(),name:"Base",item:"X",currency:"USD",start:"2025-01-01",periods:1,opening:"0"};
  const get=(query:string)=>GET(new Request("http://localhost/api/bi/export?"+query));
  beforeAll(async()=>{
    db=new Pool({connectionString:process.env.PLATFORM_TEST_ADMIN_URL});
    await db.query("insert into app_user(id,name,email) values ('alpha','Alpha','alpha@example.test'),('beta','Beta','beta@example.test')");
    [org,foreign]=(await db.query("select org_id from membership order by user_id")).rows.map(r=>r.org_id);
    for(const [id,amount] of [[org,"2.50"],[foreign,"98765"]]) {
      await db.query("insert into model_item(org_id,code,name,basis,kind,unit_of_measure) values ($1,'X','Item','fact','product','kg')",[id]);
      await db.query("insert into model_party(org_id,code,name,basis,kind) values ($1,'C','Customer','fact','customer')",[id]);
      await db.query("insert into model_invoice(org_id,code,name,basis,direction,party,issued,due,amount,currency,state) values ($1,$2,'Sale','fact','sale','C','2025-01-01','2025-01-02',$3,'USD','issued')",[id,id===org?"OWN":"FOREIGN",amount]);
    }
  });
  beforeEach(()=>{mockOrg=org;mockActor="alpha";});
  afterAll(async()=>{await db.end();await getDb().$client.end();});

  test("download bytes, committed audit, pinned references and actor agree; denied exports leave no event",async()=>{
    const query="from=2025-01-01&to=2025-01-01&grain=day&currency=USD";
    const check=async(response:Response,kind:string)=>{
      expect(response.status).toBe(200);
      const bytes=Buffer.from(await response.arrayBuffer());
      const {rows:[audit]}=await db.query("select * from export_audit where org=$1 and id=$2",[org,response.headers.get("x-export-id")]);
      expect(audit).toMatchObject({org,actor:"alpha",kind,output_digest:createHash("sha256").update(bytes).digest("hex")});
      return {audit,text:bytes.toString("utf8")};
    };
    const {audit,text}=await check(await get(query+"&org="+foreign),"actuals");
    expect(text).toContain('"Invoiced revenue","USD","2.500000"');expect(text).not.toContain("98765");
    expect(audit.inputs).toMatchObject({currency:"USD",from:"2025-01-01",sourceVersions:{invoice:[["OWN",1]]}});
    expect(audit.inputs).not.toHaveProperty("org");
    const {version}=await command(org,{action:"baseline",plan});
    const {job}=await command(org,{action:"run",version,id:crypto.randomUUID()});
    const {rows:[pinned]}=await db.query("select v.snapshot,s.digest,s.facts from sim_revision v join sim_snapshot s on (v.org,v.snapshot)=(s.org,s.id) where v.org=$1 and v.id=$2",[org,version]);
    const result=project({plan,facts:pinned.facts});
    await db.query("update sim_run set status='complete',result=$3,finished=now() where org=$1 and id=$2",[org,job,JSON.stringify(result)]);
    const forecast=await check(await get("forecast="+job+"&workspace="+org),"forecast");
    expect(forecast.audit.inputs).toMatchObject({run:job,revision:version,snapshot:pinned.snapshot,snapshotDigest:pinned.digest});
    expect(forecast.text).toContain(`"Saved simulation projection","${job}","${version}"`);
    expect((await get(query+"&workspace="+foreign)).status).toBe(403);
    mockOrg=foreign;expect((await get(query)).status).toBe(403);
    mockActor="beta";expect((await get("forecast="+job)).status).toBe(400);
    expect(await authorized(foreign,"workspace.read",tx=>tx.execute(sql`select * from export_audit`))).toMatchObject({rowCount:0});
    mockActor=null;expect((await get(query)).status).toBe(401);
    expect((await db.query("select count(*)::int n from export_audit")).rows[0].n).toBe(2);
    for(const text of ["update export_audit set kind='actuals'","delete from export_audit","truncate export_audit"]) {
      await expect(db.query(text)).rejects.toMatchObject({code:"55000"});
    }
    mockActor="alpha";mockOrg=org;
    await expect(authorized(org,"workspace.read",tx=>tx.execute(sql`delete from export_audit`))).rejects.toThrow();
    await expect(authorized(org,"workspace.read",tx=>tx.execute(sql`insert into export_audit(org,actor,kind,inputs,output_digest) values (${foreign},'beta','actuals','{}',repeat('0',64))`))).rejects.toThrow();
  });

  test("parallel forks pin one snapshot; concurrent edits and conflicting rebases never overwrite history",async()=>{
    const {version}=await command(org,{action:"baseline",plan});
    const fork=(name:string,opening:string)=>command(org,{action:"branch",version,plan:{...plan,name,opening}});
    const [a,b]=await Promise.all([fork("A","1"),fork("B","0")]);
    const edit=()=>command(org,{action:"edit",version,plan:{...plan,name:"New baseline",opening:"3"}});
    const settled=await Promise.allSettled([edit(),edit()]);
    expect(settled.filter(x=>x.status==="fulfilled")).toHaveLength(1);
    const onto=settled.find(x=>x.status==="fulfilled")!.value.version;
    await expect(command(org,{action:"rebase",version:a.version,onto})).rejects.toThrow(/Rebase conflict in opening/);
    const {version:rebased}=await command(org,{action:"rebase",version:b.version,onto});
    const {versions}=await library(org),base=versions.find(v=>v.id===version)!;
    expect(base.plan.opening).toBe("0");
    for(const child of [a,b]) expect(versions.find(v=>v.id===child.version)).toMatchObject({snapshot:base.snapshot,parent:base.id,baseline:base.id,number:1});
    expect(versions.filter(v=>v.scenario===versions.find(v=>v.id===a.version)!.scenario)).toHaveLength(1);
    expect(versions.find(v=>v.id===rebased)).toMatchObject({snapshot:base.snapshot,parent:b.version,baseline:onto,number:2,plan:{name:"B",opening:"3"}});
    await expect(command(org,{action:"rebase",version:b.version,onto})).rejects.toThrow(/current active branch/);
  });

  test("file inspection does not publish facts; preview, corrected retry and replay preserve committed freshness",async()=>{
    const file=new File(["code,name\nFILE,Imported"],"source.csv"),mapping={code:0,name:1};
    const act=(action:string,extra:object={})=>runCommand(org,{action,kind:"category",mapping,...extra},file);
    expect(await act("inspect")).toMatchObject({count:1});
    expect((await readWorkspace(org)).batches).toEqual([]);
    await expect(act("preview",{mapping:{}})).rejects.toThrow(/Map each required/);
    const preview=await act("preview");
    expect((await readWorkspace(org)).records.some(r=>r.values.code==="FILE")).toBe(false);
    const confirmation="confirmation" in preview?preview.confirmation:undefined;
    await act("commit",{confirmation});
    const batches=(await readWorkspace(org)).batches;
    expect(batches).toHaveLength(1);expect(batches[0]).toMatchObject({file:"source.csv",actor:"alpha",imported:1});
    expect(await act("commit",{confirmation})).toMatchObject({replay:true});
    expect((await readWorkspace(org)).batches).toEqual(batches);
  });
});
