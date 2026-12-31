import { expect, type Page } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

export async function exerciseModel(page: Page) {
  await page.setViewportSize({width:1280,height:840});
  await page.goto("/modeling");
  const button = (name:string)=>page.getByRole("button",{name,exact:true});
  const field = (name:string)=>page.getByLabel(name,{exact:true});
  const type = (kind:string)=>field("Record type").selectOption(kind);
  await type("category");
  await button("New record").click();
  await button("Save record").click();
  await expect(page.locator("small.validation").first()).toHaveText("Please complete this field.");
  await field("Code").fill("CAT");
  await field("Name").fill("Materials");
  await button("Save record").click();
  await expect(page.getByText("Revision history")).toBeVisible();
  await button("Edit record").click();
  await field("Name").fill("Raw materials");
  await button("Save record").click();
  await expect(page.getByText(/v2 · edit/)).toBeVisible();
  await button("Archive").click();
  await field("Filter records").selectOption("archived");
  await field("Search records").fill("Raw");
  await button("CAT").click();
  await button("Restore").click();
  await expect(button("CAT")).toBeVisible();
  await type("item");
  await button("Import file").click();
  const csv = { name:"items.csv",mimeType:"text/csv",buffer:Buffer.from(
    "sku,name,kind,category,unit_of_measure,unit_cost,currency\nA,Flour,material,CAT,kg,0,USD\nA,Flour,material,CAT,kg,0,USD\nA,Different,material,CAT,kg,1,USD\nB,Milk,material,ABSENT,l,1,USD") };
  await expect(page.getByText(/External business feeds: disconnected/)).toContainText("No committed import yet.");
  const mode=page.getByRole("combobox",{name:"File adapter mode",exact:true});
  await mode.selectOption("demo");
  await page.route("**/api/model",route=>route.fulfill({status:503,json:{error:"File inspection interrupted"}}),{times:1});
  await field("Upload records").setInputFiles(csv);
  await button("Retry inspect").click();
  await expect(page.getByText(/4 source rows/)).toBeVisible();
  await expect(button("Validate rows")).toHaveCount(0);
  await expect(page.getByText(/External business feeds: disconnected/)).toContainText("No committed import yet.");
  await mode.selectOption("manual");
  async function preview() {
    await field("Upload records").setInputFiles(csv);
    await page.getByLabel(/^Code/).selectOption("0");
    await button("Validate rows").click();
  }
  await preview();
  await expect(page.getByText("1 valid · 3 skipped")).toBeVisible();
  await expect(page.getByText(/Duplicate record/)).toBeVisible();
  await expect(page.getByText(/Conflicting code/)).toBeVisible();
  await expect(page.getByText(/missing or archived/)).toBeVisible();
  await button("Import 1 valid rows").click();
  await expect(page.getByText("1 imported · 3 skipped")).toBeVisible();
  await expect(page.getByText(/External business feeds: disconnected/)).toContainText("(items.csv)");
  await button("View list").click();
  await button("A").click();
  await expect(page.getByText(/Imported from items.csv · row 2/)).toBeVisible();
  await button("Import file").click();
  await preview();
  await expect(page.getByText(/Already imported/)).toBeVisible();
  await type("party");
  await button("Import file").click();
  const xml = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>code</t></is></c><c r="B1" t="inlineStr"><is><t>name</t></is></c><c r="C1" t="inlineStr"><is><t>kind</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>P1</t></is></c><c r="B2" t="inlineStr"><is><t>Buyer</t></is></c><c r="C2" t="inlineStr"><is><t>customer</t></is></c></row></sheetData></worksheet>';
  await field("Upload records").setInputFiles({ name:"buyers.xlsx",mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer:Buffer.from(zipSync({"xl/worksheets/sheet1.xml":strToU8(xml)})) });
  await button("Validate rows").click();
  await button("Import 1 valid rows").click();
  await expect(page.getByText("1 imported · 0 skipped")).toBeVisible();
  await page.getByText("Readiness issues").click();
  await expect(page.getByText(/No contact information/)).toBeVisible();
  await page.getByText("Import batches").click();
  await expect(page.locator("summary")).toHaveCount(2);
  await checkLinkedRecords(page);
}

async function checkLinkedRecords(page: Page) {
  const org = (await page.context().cookies()).find(c=>c.name==="last-piece-org")!.value;
  const headers = { origin:new URL(page.url()).origin,"x-workspace":org };
  const request = (kind:string,code:string,fields:Record<string,string>,action="create",version=0)=>
    page.request.post("/api/model",{ headers, multipart:{command:JSON.stringify({
      kind,action,version,values:{code,name:code,...fields},
    })} });
  const starts="2026-01-01", ends="2026-12-31", currency="USD";
  const fixtures: [string,string,Record<string,string>][] = [
    ["profile","HQ",{industry:"Retail",country:"US",currency,timezone:"UTC",fiscal_month:"1"}],
    ["branch","NY",{address:"Main",country:"US"}],
    ["unit","OPS",{branch:"NY"}],
    ["period","FY",{starts,ends,state:"open"}],
    ["variant","PACK",{item:"A",attributes:"Bag"}],
    ["price","LIST",{item:"A",variant:"PACK",amount:"12345678901234567.000001",currency,starts}],
    ["employee","EMP",{business_unit:"OPS",job_title:"Operator",hire_date:starts,hourly_cost:"?"}],
    ["location","WH",{branch:"NY"}],
    ["stock","STOCK",{location:"WH",item:"A",variant:"PACK",as_of:starts,quantity:"0"}],
    ["resource","TEAM",{kind:"labor",employee:"EMP",capacity_unit:"hours"}],
    ["capacity","SHIFT",{resource:"TEAM",starts,ends,available:"8",reserved:"3"}],
    ["order","SO",{direction:"sale",party:"P1",ordered:starts,currency,state:"confirmed"}],
    ["line","LINE",{order_ref:"SO",item:"A",quantity:"2",unit_price:"5"}],
    ["invoice","INV",{order_ref:"SO",party:"P1",direction:"sale",issued:starts,due:ends,amount:"10",currency,period:"FY",state:"issued"}],
    ["expense","COST",{kind:"direct",amount:"3",incurred:starts,currency,period:"FY"}],
    ["account","CASH",{kind:"asset",currency}],
    ["account","REV",{kind:"revenue",currency}],
    ["entry","POST",{debit:"CASH",credit:"REV",amount:"10",currency,posted:starts,period:"FY"}],
    ["commitment","RENT",{direction:"outflow",currency,amount:"20",frequency:"monthly",starts}],
  ];
  for (const [kind,code,fields] of fixtures) {
    const response=await request(kind,code,fields);
    expect(response.status(),kind+" "+await response.text()).toBe(200);
  }
  const payments=await Promise.all(["PA","PB"].map(code=>request("payment",code,{invoice:"INV",paid:starts,amount:"6",currency})));
  expect(payments.map(r=>r.status()).sort()).toEqual([200,400]);
  expect((await request("category","CAT",{},"archive",4)).status()).toBe(400);
  expect((await request("category","CAT",{},"edit",1)).status()).toBe(400);
  const response=await page.request.get("/api/model",{headers});
  const {records}=await response.json();
  expect(records).toEqual(expect.arrayContaining([
    expect.objectContaining({kind:"price",values:expect.objectContaining({amount:"12345678901234567.000001"})}),
    expect.objectContaining({kind:"employee",values:expect.objectContaining({hourly_cost:"?",currency:""})}),
    expect.objectContaining({kind:"stock",values:expect.objectContaining({quantity:"0"})}),
  ]));
  await checkFinancingRecords(page, headers);
}

async function checkFinancingRecords(page:Page, headers: Record<string,string>) {
  const post=(command:object, csv?:string)=>page.request.post("/api/model", {headers, multipart:{command:JSON.stringify(command),
    ...(csv ? {file:{name:"loan-schedule.csv", mimeType:"text/csv", buffer:Buffer.from(csv)}} : {})}});
  const save=(kind:string,code:string,fields:Record<string,string>={},action="create",version=0)=>post({kind,action,version,values:{name:code,code,...fields}});
  const facility={principal:"10", currency:"USD", starts:"2026-01-01", maturity:"2026-12-31", drawn:"2026-02-01", state:"active", rate_type:"fixed", annual_rate:"5", frequency:"once"};
  expect((await save("facility","TEST-LOAN",facility)).status()).toBe(200);
  const csv="code,name,facility,due,principal,interest,fee\nINST,Final,TEST-LOAN,2026-12-31,۱۰,١,0\nEXCESS,Too much,TEST-LOAN,2026-12-31,1,0,0";
  const mapping=Object.fromEntries(csv.split("\n")[0].split(",").map((field,index)=>[field,index]));
  const preview=await (await post({kind:"installment",action:"preview",mapping},csv)).json();
  expect(preview).toMatchObject({valid:1,errors:[expect.stringContaining("exceeds facility principal")]});
  expect((await post({kind:"installment",action:"commit",mapping,confirmation:preview.confirmation},csv)).status()).toBe(200);
  const {history}=await (await post({action:"history",kind:"installment",code:"INST"})).json();
  expect(history[0]).toMatchObject({action:"import",record:{sourceRow:2,batch:expect.any(String),values:{principal:"10",interest:"1"}},lineage:{principal:{input:"۱۰"}}});
  const fields={installment:"INST",paid:"2026-05-15",principal:"6",interest:"1",fee:"0"};
  const attempts=await Promise.all([save("repayment","ALLOC-A",fields),save("repayment","ALLOC-B",fields)]);
  expect(attempts.map(r=>r.status()).sort()).toEqual([200,400]);
  expect((await save("facility","TEST-LOAN",{...facility,drawn:"2026-06-01"},"edit",1)).status()).toBe(400);
  expect((await save("installment","INST",{},"archive",1)).status()).toBe(400);
  expect((await save("facility","TEST-LOAN",{},"archive",1)).status()).toBe(400);
  expect((await save("repayment",attempts[0].ok()?"ALLOC-A":"ALLOC-B",{},"archive",1)).status()).toBe(200);
  expect((await save("installment","INST",{},"archive",1)).status()).toBe(200);
  expect((await save("facility","TEST-LOAN",{},"archive",1)).status()).toBe(200);
}
