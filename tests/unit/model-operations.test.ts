import { definition,type Kind,type RecordView,type Values } from "@/modules/model/domain/catalog";
import { fieldSources } from "@/modules/model/domain/lineage";
import { capacityAt,inventoryPosition } from "@/modules/model/domain/operations";
import { relationships,validate } from "@/modules/model/domain/validation";

const row=(kind:Kind,code:string,fields:Values={}):RecordView=>({kind,values:{code,name:code,basis:"fact",...fields},
  version:1,archived:false,created:"",updated:"",batch:null,sourceRow:null});
const check=(r:RecordView,rows:RecordView[])=>relationships(definition(r.kind)!,r.values,rows);
const sites=[row("location","A"),row("location","B")];
const items=[row("item","X",{kind:"product"}),row("item","Y",{kind:"material"}),row("item","Z",{kind:"product"}),row("item","S",{kind:"service"})];
const day="2026-02-01";

test("import field locators, exact parsed input and transform survive correction and archival history",()=>{
  const e=definition("item")!,raw={name:"Raw flour",code:"flour",kind:"material",unit_of_measure:"kg",unit_cost:"000.9000",currency:"usd"};
  const original={...row("item","FLOUR"),values:validate(e,raw).values,batch:"batch-id",sourceRow:9};
  const file=fieldSources(e,original,raw,undefined,{adapter:"csv-utf8/v1",digest:"artifact-digest",mapping:{unit_cost:4,code:0}});
  expect(file.unit_cost).toEqual({source:"file",row:9,column:5,batch:"batch-id",adapter:"csv-utf8/v1",digest:"artifact-digest",input:"000.9000",transform:"model-normalize/v1:money"});
  expect(file.basis.source).toBe("default");
  const changed={...original,version:2,values:{...original.values,unit_cost:"1.1"}};
  const edit=fieldSources(e,changed,{...changed.values,unit_cost:"1.100"},original);
  expect(edit.unit_cost).toEqual({source:"manual",input:"1.100",transform:"model-normalize/v1:money"});
  expect(edit.code).toEqual({source:"prior",version:1});
  expect(fieldSources(e,{...changed,version:3,archived:true},{},changed).unit_cost).toEqual({source:"prior",version:2});
  expect(original.values.unit_cost).toBe("0.9");
});

test("both trade roles are accepted, but a connection cannot reuse a party identity",()=>{
  const party=row("party","P",{kind:"both",source_connection:"erp",external_id:"42"});
  for (const direction of ["sale","purchase"]) expect(check(row("order","O",{party:"P",direction}),[party])).toEqual([]);
  expect(check(row("party","Q",{...party.values,code:"Q"}),[party])).toContain("Duplicate party source identity");
  expect(check(row("party","Q",{...party.values,code:"Q",source_connection:"crm"}),[party])).toEqual([]);
});

test("calendar distinguishes an unscheduled date from a zero-capacity slot; overlap is per resource",()=>{
  const shift=row("capacity","DAY",{resource:"R",starts:day,ends:day,available:"0",reserved:"0"});
  expect(capacityAt([shift],"R","fact",day)).toEqual({supplied:"0",free:"0"});
  expect(capacityAt([shift],"R","fact","2026-02-02")).toBeNull();
  expect(capacityAt([{...shift,values:{...shift.values,reserved:"?"}}],"R","fact",day)?.free).toBeNull();
  const next=row("capacity","NEW",{...shift.values,code:"NEW",ends:"2026-02-02"});
  expect(check(next,[row("resource","R"),shift])).toContain("Overlapping date range");
  expect(check({...next,values:{...next.values,resource:"Q"}},[row("resource","Q"),shift])).toEqual([]);
});

test("a transfer conserves inventory across sites, each reservation reduces available once",()=>{
  const balances=sites.map(s=>row("stock",s.values.code,{location:s.values.code,item:"X",as_of:"2026-01-31",quantity:"5.1"}));
  const move=row("movement","M",{item:"X",kind:"transfer",origin:"A",destination:"B",occurred:day,quantity:"1.3"});
  const line=row("line","L",{item:"X"}), reserve=row("reservation","R",{line_ref:"L",location:"B",starts:day,ends:day,quantity:"0.7"});
  const inputs=[...items,...sites,...balances,move,line,reserve];
  expect(check(move,inputs)).toEqual([]);
  expect(check({...move,values:{...move.values,destination:"A"}},inputs)).toContain("Movement sites do not match its direction");
  expect(inventoryPosition(inputs,"X","","A",day,"fact")).toEqual({net:"-1.3",onHand:"3.8",reserved:"0",available:"3.8"});
  expect(inventoryPosition(inputs,"X","","B",day,"fact")).toEqual({net:"1.3",onHand:"6.4",reserved:"0.7",available:"5.7"});
  expect(inventoryPosition(inputs,"X","","B","2026-02-02","fact").reserved).toBe("0");
  expect(inventoryPosition([move],"X","","B",day,"fact").onHand).toBeNull();
  expect(check(row("stock","S1",{location:"A",item:"S"}),inputs)).toContain("Services cannot hold stock");
  expect(check({...move,values:{...move.values,item:"S"}},inputs)).toContain("Services cannot hold stock");
  expect(check(row("item","X",{kind:"service"}),inputs)).toContain("Services cannot hold stock reservations");
});

test("recipe edits reject transitive and direct cycles but allow shared inputs",()=>{
  const edge=(output:string,input:string)=>row("recipe",output+input,{output,input,quantity:"1"});
  const graph=[...items,edge("X","Y"),edge("Y","Z")];
  expect(check(edge("Z","X"),graph)).toContain("Recipe would create a cycle");
  expect(check(edge("X","X"),graph)).toContain("Recipe would create a cycle");
  expect(check(edge("X","Z"),graph)).toEqual([]);
});

test("line → order → contract terms and project are checked tenant-record references",()=>{
  const party=row("party","P",{kind:"customer"}), project=row("project","PROJECT"), contract=row("contract","C",{party:"P",terms:"On delivery"});
  const order=row("order","O",{party:"P",project_ref:"PROJECT",contract_ref:"C",direction:"sale"});
  expect(check(order,[party,project,contract])).toEqual([]);
  expect(check(order,[party,contract])).toContain("Project ref references a missing or archived record");
  expect(check(order,[party,project,{...contract,values:{...contract.values,party:"OTHER"}}])).toContain("Contract belongs to a different party");
  const line=row("line","L",{order_ref:"O",item:"X",line_number:"1"});
  expect(check(line,[order,...items])).toEqual([]);
  expect(check({...line,values:{...line.values,code:"L2"}},[line,order,...items])).toContain("Duplicate line number on order");
});

test("journal entries compensate exactly once in the original currency and basis",()=>{
  const ledger=[row("account","CASH",{currency:"USD"}),row("account","SALES",{currency:"USD"}),row("period","FY",{starts:day,ends:day})];
  const entry=row("entry","SALE",{debit:"CASH",credit:"SALES",currency:"USD",amount:"0.3",posted:day,period:"FY"});
  expect(validate(definition("entry")!,{...entry.values,debit_amount:"1",credit_amount:"2"}).errors.join(" ")).toMatch(/one balanced amount/);
  const rev=row("entry","REV",{...entry.values,code:"REV",debit:"SALES",credit:"CASH",reverses:"SALE"});
  expect(check(rev,[entry,...ledger])).toEqual([]);
  const invalid:Values[]=[{amount:"0.31"},{credit:"SALES"},{currency:"EUR"},{basis:"assumption"}];
  for (const patch of invalid) {
    expect(check({...rev,values:{...rev.values,...patch}},[entry,...ledger])).toContain("Reversal must compensate the original entry in full");
  }
  expect(check({...rev,values:{...rev.values,code:"REV2"}},[entry,rev,...ledger])).toContain("Entry is already reversed");
});
