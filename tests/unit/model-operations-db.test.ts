import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import type { Transaction } from "@/server/auth/access";
import { runCommand } from "@/modules/model/application/business";
import type { Revision,Values } from "@/modules/model/domain/catalog";

jest.mock("server-only",()=>({}));
jest.mock("@/server/auth/access",()=>({ authorized:(org:string,_permission:string,work:(tx:Transaction,ctx:{orgId:string,userId:string})=>unknown)=>
  scoped(org,work) }));
const url=process.env.MODEL_OPS_URL, org=process.env.MODEL_OPS_ORG!,other=process.env.MODEL_OTHER_ORG!;
const pool=new Pool({connectionString:url});
async function scoped(orgId:string,work:(tx:Transaction,ctx:{orgId:string,userId:string})=>unknown) {
  const client=await pool.connect();
  const userId=orgId===org?"ops":"other";
  try {
    await client.query("BEGIN");
    await client.query("select set_config('app.org',$1,true),set_config('app.actor',$2,true)",[orgId,userId]);
    const answer=await work(drizzle(client) as unknown as Transaction,{orgId,userId});
    await client.query("COMMIT");return answer;
  } catch(e) { await client.query("ROLLBACK");throw e; } finally {client.release();}
}
afterAll(()=>pool.end());

const write=(kind:string,code:string,fields:Values={},action="create",version=0,tenant=org)=>runCommand(tenant,{kind,action,values:{code,name:code,...fields},version});
const day="2026-02-01";
(url?test:test.skip)("tenant-scoped operations persist edits, source revisions, references, transfer and compensating postings",async()=>{
  const file=new File(["code,name,kind,unit_of_measure,unit_cost,currency\nx,Widget,product,ea,001.2300,usd"],"items.csv");
  const mapping={code:0,name:1,kind:2,unit_of_measure:3,unit_cost:4,currency:5};
  const preview=await runCommand(org,{kind:"item",action:"preview",mapping},file) as {confirmation:string};
  await runCommand(org,{kind:"item",action:"commit",mapping,confirmation:preview.confirmation},file);
  await write("item","X",{name:"Widget",kind:"product",unit_of_measure:"ea",unit_cost:"2.500",currency:"USD"},"edit",1);
  const history=(await runCommand(org,{kind:"item",action:"history",code:"X"}) as {history:Revision[]}).history;
  expect(history.map(h=>[h.record.version,h.actor,h.record.values.unit_cost])).toEqual([[2,"ops","2.5"],[1,"ops","1.23"]]);
  expect(history[1].lineage?.unit_cost).toMatchObject({source:"file",input:"001.2300",row:2,column:5,transform:"model-normalize/v1:money",adapter:"csv-utf8/v1"});
  expect(history[0].lineage?.unit_cost).toMatchObject({source:"manual",input:"2.500"});
  expect(history[0].lineage?.code).toEqual({source:"prior",version:1});
  expect(await runCommand(other,{kind:"item",action:"history",code:"X"})).toEqual({history:[]});
  await write("party","BUYER",{kind:"both",source_connection:"erp",external_id:"42"});
  await expect(write("party","COPY",{kind:"customer",source_connection:"erp",external_id:"42"})).rejects.toThrow(/Duplicate party source identity/);
  await write("project","PROJECT"); await write("contract","C",{party:"BUYER",terms:"Net 30"});
  const order={direction:"sale",party:"BUYER",ordered:day,currency:"USD",state:"confirmed",project_ref:"PROJECT",contract_ref:"C"};
  await write("order","O",order);
  await expect(write("project","PROJECT",{},"archive",1)).rejects.toThrow(/Referenced by O/);
  await write("line","L",{order_ref:"O",item:"X",quantity:"2",unit_price:"1.25",line_number:"1"});
  expect(await write("line","L2",{order_ref:"O",item:"X",quantity:"1",unit_price:"2"})).toMatchObject({saved:{values:{line_number:"2"}}});
  await write("location","A"); await write("location","B");
  await write("reservation","R",{line_ref:"L",location:"B",quantity:"1",starts:day});
  await write("movement","M",{kind:"transfer",item:"X",origin:"A",destination:"B",quantity:"2",occurred:day});
  await write("item","Y",{kind:"material",unit_of_measure:"ea"});
  await write("recipe","XY",{input:"Y",output:"X",quantity:"2"});
  await expect(write("recipe","YX",{input:"X",output:"Y",quantity:"1"})).rejects.toThrow(/cycle/);
  await write("account","D",{kind:"asset",currency:"USD"});await write("account","C",{kind:"revenue",currency:"USD"});
  await write("period","FY",{starts:day,ends:day,state:"open"});
  const sale={amount:"2.55",currency:"USD",debit:"D",credit:"C",period:"FY",posted:day};
  await write("entry","SALE",sale);
  await expect(write("entry","SALE",sale,"archive",1)).rejects.toThrow(/compensating entry/);
  const reversal={...sale,debit:"C",credit:"D",reverses:"SALE"};
  const concurrent=await Promise.allSettled([write("entry","R1",reversal),write("entry","R2",reversal)]);
  expect(concurrent.map(r=>r.status).sort()).toEqual(["fulfilled","rejected"]);
},30000);
