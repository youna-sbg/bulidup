import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { expect, type Page } from "@playwright/test";
import type { Evidence, Library } from "@/modules/sim/application/contracts";
import { blankPlan } from "@/modules/sim/domain/v1/types";

export async function exerciseBI(page: Page) {
  const org = (await page.context().cookies()).find(c => c.name === "last-piece-org")!.value;
  const db = new Client({ connectionString: process.env.TEST_ADMIN_URL });
  await db.connect();
  try {
    const foreign = (await db.query("select org_id from membership where user_id='b'")).rows[0].org_id;
    const insert = (text: string, id = org) => db.query(text, [id]);
    await insert("insert into model_party(org_id,code,name,basis,kind,payment_days) values ($1,'B','Buyer','fact','customer',0),($1,'S','Supplier','fact','supplier',0)");
    await insert("insert into model_category(org_id,code,name,basis) values ($1,'CAT','Service group','fact')");
    await insert(`insert into model_item(org_id,code,name,basis,kind,category,unit_of_measure,unit_cost,currency) values
      ($1,'X','Consulting','fact','service','CAT','hours',2.25,'USD'),($1,'Y','Stock item','fact','product','CAT','kg',0.1,'USD')`);
    await insert("insert into model_branch(org_id,code,name,basis,address,country) values ($1,'BR','Branch','fact','Address','US')");
    await insert("insert into model_unit(org_id,code,name,basis,branch) values ($1,'BU','Support','fact','BR')");
    await insert("insert into model_location(org_id,code,name,basis,branch) values ($1,'WH','Storage','fact','BR')");
    await insert(`insert into model_stock(org_id,code,name,basis,location,item,as_of,quantity,reorder_level) values
      ($1,'OLD','Opening','fact','WH','Y','2025-01-31',5,5),($1,'NEW','Closing','fact','WH','Y','2025-02-12',3,5)`);
    await insert(`insert into model_order(org_id,code,name,basis,direction,party,ordered,currency,state,project) values
      ($1,'SO','Sale','fact','sale','B','2025-02-03','USD','fulfilled','Project A'),
      ($1,'PO','Purchase','fact','purchase','S','2025-02-01','USD','fulfilled',null)`);
    await insert(`insert into model_line(org_id,code,name,basis,order_ref,item,quantity,unit_price) values
      ($1,'LINE','Service','fact','SO','X',1.500001,0.2),($1,'BUY','Material','fact','PO','Y',4,0.1)`);
    await insert(`insert into model_invoice(org_id,code,name,basis,status,direction,party,order_ref,issued,due,amount,currency,state) values
      ($1,'PREV','Previous','fact','active','sale','B',null,'2025-01-15','2025-02-01',1,'USD','issued'),
      ($1,'ACT','Business','fact','active','sale','B','SO','2025-02-03','2025-02-04',0.300001,'USD','issued'),
      ($1,'PO','Purchase','fact','active','purchase','S','PO','2025-02-03','2025-02-10',0.2,'USD','issued'),
      ($1,'DRAFT','Draft','fact','active','sale','B',null,'2025-02-03','2025-02-03',99,'USD','draft'),
      ($1,'ARCH','Archive','fact','archived','sale','B',null,'2025-02-03','2025-02-03',99,'USD','issued'),
      ($1,'ASSUME','Assumption','assumption','active','sale','B',null,'2025-02-03','2025-02-03',99,'USD','issued'),
      ($1,'FX','Other currency','fact','active','sale','B',null,'2025-02-03','2025-02-03',99,'EUR','issued')`);
    await insert(`insert into model_payment(org_id,code,name,basis,invoice,paid,amount,currency) values
      ($1,'FIRST','Payment','fact','ACT','2025-02-15',0.1,'USD'),($1,'LATER','Later','fact','ACT','2025-03-01',0.200001,'USD')`);
    await insert(`insert into model_expense(org_id,code,name,basis,kind,incurred,amount,currency,business_unit) values
      ($1,'DIRECT','COGS','fact','direct','2025-02-03',0.100001,'USD','BU'),($1,'OPEX','Overhead','fact','fixed','2025-02-04',0.1,'USD','BU')`);
    await insert("insert into model_period(org_id,code,name,basis,starts,ends,state) values ($1,'FY','Year','fact','2025-01-01','2025-12-31','closed')");
    await insert("insert into model_account(org_id,code,name,basis,kind,currency) values ($1,'CASH','Cash','fact','asset','USD'),($1,'REV','Revenue','fact','revenue','USD')");
    await insert(`insert into model_entry(org_id,code,name,basis,debit,credit,amount,currency,posted,period) values
      ($1,'OPEN','Opening','fact','CASH','REV',0.2,'USD','2025-01-01','FY'),($1,'OUT','Out','fact','REV','CASH',0.1,'USD','2025-02-15','FY')`);
    await insert("insert into model_employee(org_id,code,name,basis,business_unit,job_title,hire_date) values ($1,'EMP','Employee','fact','BU','Test','2025-01-01')");
    await insert("insert into model_resource(org_id,code,name,basis,kind,business_unit,capacity_unit) values ($1,'R','Team','fact','labor','BU','hours')");
    await insert("insert into model_capacity(org_id,code,name,basis,resource,starts,ends,available,reserved) values ($1,'C','Schedule','fact','R','2025-02-01','2025-02-28',80,72)");
    await insert("insert into model_party(org_id,code,name,basis,kind) values ($1,'B','Foreign','fact','customer')", foreign);
    await insert(`insert into model_invoice(org_id,code,name,basis,direction,party,issued,due,amount,currency,state)
      values ($1,'FOREIGN','Foreign','fact','sale','B','2025-02-03','2025-02-03',999,'USD','issued')`, foreign);

    const qs = "from=2025-02-01&to=2025-02-28&grain=week&currency=USD&cash=CASH";
    await page.goto("/intelligence");
    await expect(page).toHaveURL("/bi");
    await page.getByLabel("From", { exact: true }).fill("2025-02-01");
    await page.getByLabel("Through").fill("2025-02-28");
    await page.getByLabel("Aggregation").selectOption("week");
    await page.getByLabel("Currency", { exact: true }).selectOption("USD");
    await page.getByLabel("Cash asset account").selectOption("CASH");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page.getByText(/90% of scheduled capacity/)).toBeVisible();
    const report = page.locator("section").filter({ has: page.getByRole("heading", { name: "Revenue and profitability" }) }).getByRole("table");
    await expect(report.getByRole("row", { name: /Recorded operating profit/ })).toContainText("0.1");
    await expect(page.getByText("Service group · CAT", { exact: true }).first()).toBeVisible();
    await page.getByRole("row", { name: /category Service group · CAT Fulfilled order value/i }).getByRole("link").click();
    await expect(page.locator("#evidence").getByRole("row", { name: /line \/ LINE/ })).toHaveCount(1);
    await expect(page.locator("#evidence").getByRole("row", { name: /line \/ BUY/ })).toHaveCount(0);
    await page.getByRole("link", { name: "Receivables", exact: true }).first().click();
    await expect(page.getByRole("row", { name: /payment \/ FIRST/ })).toContainText("Applied to ACT");
    await expect(page.getByRole("row", { name: /payment \/ LATER|FOREIGN/ })).toHaveCount(0);
    const csv = await page.request.get("/api/bi/export?" + qs + "&org=" + foreign);
    expect(csv.status(), await csv.text()).toBe(200);
    const text = await csv.text();
    for (const [metric, unit, amount] of [["Invoiced revenue", "USD", "0.300001"], ["Gross margin", "%", "66.666444445185"],
      ["Fulfilled order value", "USD", "0.300000200000"], ["Receivables", "USD", "1.200001"], ["Payables", "USD", "0.200000"],
      ["Trade working capital", "USD", "1.300001"], ["Inventory turnover proxy", "× (USD)", "0.2500025"],
      ["Net stock snapshot change", "kg", "-2"], ["Journal cash flow", "USD", "-0.100000"], ["Journal closing cash", "USD", "0.100000"],
      ["Purchase fulfillment rate", "%", "100"], ["Reservation utilization", "% (labor: hours)", "90"]]) {
      expect(text).toContain(`"Current","2025-02-01","2025-02-28","${metric}","${unit}","${amount}"`);
    }
    expect(text).toContain('"Trend","2025-02-03","2025-02-09","Invoiced revenue","USD","0.300001"');
    expect((await page.request.get("/api/bi/export?cash=REV&currency=USD")).status()).toBe(400);
    expect((await page.request.get("/api/bi/export?grain=quarter")).status()).toBe(400);

    await insert("update model_invoice set status='archived' where org_id=$1 and code='FX'");
    const headers = { "x-workspace": org, origin: new URL(page.url()).origin };
    const post = async (data: object) => {
      const response = await page.request.post("/api/simulation", { headers, data });
      expect(response.ok(), await response.text()).toBe(true);
      return response.json();
    };
    const getRun = async (id: string): Promise<Evidence> => (await page.request.get(`/api/simulation?run=${id}`, { headers })).json();
    const start = "2025-04-01";
    await insert("update model_order set delivery=ordered where org_id=$1 and code='SO'");
    await insert("insert into model_capacity(org_id,code,name,basis,resource,starts,ends,available,reserved) values ($1,'SPRING','Spring','fact','R','2025-04-01','2025-05-31',122,0)");
    const plan = { ...blankPlan(), name: "BI baseline", currency: "USD", item: "X", resource:"R", start, periods: 2, opening: "5", overdue: "0",
      base: { staffing: "0", demand: "2", price: "4", collection: "0", resourceUse:"2" } };
    const { version } = await post({ action: "baseline", plan });
    const { version: branch } = await post({ action: "branch", version, plan: { ...plan, name: "BI scenario", opening: "" } });
    async function complete(revision: string, status: string, replay?: string) {
      const { job } = await post({ action: "run", version: revision, id: randomUUID(), replay });
      await expect.poll(async () => {
        const library: Library = await (await page.request.get("/api/simulation", { headers })).json();
        return library.jobs.find(r => r.id === job)?.status;
      }).toBe(status);
      return job;
    }
    const base = await complete(version, "complete");
    const scenario = await complete(branch, "incomplete");
    const replay = await complete(version, "complete", base);
    expect(await getRun(replay)).toEqual(await getRun(base));
    await page.goto("/bi?" + qs);
    await page.getByLabel("Saved baseline or scenario").selectOption(base);
    await page.getByRole("button", { name: "View forecast" }).click();
    await expect(page.getByRole("heading", { name: /BI baseline/ })).toBeVisible();
    await expect(page.getByRole("row", { name: /^2025-04-30/ })).toContainText("8.00");
    const forecastCsv = await page.request.get(`/api/bi/export?forecast=${base}`);
    expect(forecastCsv.status()).toBe(200);
    expect(await forecastCsv.text()).toContain('"Saved simulation projection","' + base + '"');
    // Represent a historical run without mutating the worker result. All observed facts below are added after capture.
    const historic=(await db.query(`insert into sim_run(org,actor,revision,engine,runtime,digest,status,result,created,started,finished)
      select org,actor,revision,engine,runtime,digest,status,result,'2025-03-30','2025-03-30','2025-03-31' from sim_run where org=$1 and id=$2 returning id`,[org,base])).rows[0].id;
    await insert(`insert into model_order(org_id,code,name,basis,direction,party,ordered,delivery,currency,state) values
      ($1,'APR','April delivery','fact','sale','B','2025-03-31','2025-04-15','USD','fulfilled')`);
    await insert(`insert into model_line(org_id,code,name,basis,order_ref,item,quantity,unit_price) values
      ($1,'APR-X','Scoped','fact','APR','X',2.300001,4),($1,'APR-Y','Unrelated','fact','APR','Y',999,3)`);
    await insert(`insert into model_expense(org_id,code,name,basis,kind,incurred,amount,currency) values
      ($1,'APR-D','Direct','fact','direct','2025-04-01',0.100001,'USD'),($1,'APR-I','Indirect','fact','indirect','2025-04-30',0,'USD'),
      ($1,'APR-FX','Foreign currency','fact','direct','2025-04-30',999,'EUR')`);
    await insert("update model_capacity set reserved=61 where org_id=$1 and code='SPRING'");
    await page.goto(`/bi?${qs}&run=${historic}`);
    await page.getByText('Prediction versus actual · financial, demand and capacity metrics',{exact:true}).click();
    for(const [label,coverage,actual,error,source] of [
      ['Demand','1/2','2.300001','0.300001','line APR-X'],['Fixed costs','1/2','0.000000','0','expense APR-I'],
      ['Variable costs','1/2','0.100001','0.100001','expense APR-D'],['Capacity','2/2','15','-15','capacity SPRING']]) {
      const summary=page.getByText(`${label} · ${coverage} matched`,{exact:true});
      await summary.click();
      const cells=summary.locator('..').getByRole('row',{name:/2025-04-01 – 2025-04-30/}).getByRole('cell');
      await expect(cells.nth(1)).toHaveText(actual);await expect(cells.nth(2)).toHaveText(error);await expect(cells.nth(4)).toContainText(source);
    }
    await page.getByText('Revenue · Unsupported',{exact:true}).click();
    await expect(page.getByText(/invoices have no canonical item\/variant allocation/)).toBeVisible();
    await insert("update model_item set unit_of_measure='days' where org_id=$1 and code='X'");
    await page.reload();
    await page.getByText('Prediction versus actual · financial, demand and capacity metrics',{exact:true}).click();
    await expect(page.getByText('Demand · 0/2 matched',{exact:true})).toBeVisible();
    await expect(page.getByText('Capacity · 0/2 matched',{exact:true})).toBeVisible();
    await expect(page.getByText('Variable costs · 1/2 matched',{exact:true})).toBeVisible();
    await insert("update model_item set unit_of_measure='hours' where org_id=$1 and code='X'");
    await page.getByLabel("Saved baseline or scenario").selectOption(scenario);
    await page.getByRole("button", { name: "View forecast" }).click();
    await expect(page.getByText(/Opening cash is required/)).toBeVisible();
    await page.getByText("Historical demand reference (not included automatically)").click();
    await expect(page.getByText(/Insufficient observations/)).toBeVisible();

    const otherRun = (await db.query("insert into sim_snapshot(org,actor,digest,facts) values ($1,'b','foreign','[]') returning id", [foreign])).rows[0].id;
    const otherScenario = (await db.query("insert into sim_scenario(org,actor) values ($1,'b') returning id", [foreign])).rows[0].id;
    const otherVersion = (await db.query("insert into sim_revision(org,actor,scenario,number,snapshot,operation,plan) values ($1,'b',$2,1,$3,'baseline','{}') returning id", [foreign, otherScenario, otherRun])).rows[0].id;
    const foreignId = (await db.query("insert into sim_run(org,actor,revision,engine,runtime,digest) values ($1,'b',$2,'test','test','test') returning id", [foreign, otherVersion])).rows[0].id;
    await page.goto(`/bi?${qs}&run=${foreignId}`);
    await expect(page.locator("#forecast").getByRole("alert")).toContainText("Saved forecast unavailable in this workspace");
    expect((await page.request.get(`/api/bi/export?forecast=${foreignId}`)).status()).toBe(400);

    await insert(`insert into model_invoice(org_id,code,name,basis,direction,party,issued,due,amount,currency,state)
      select $1,'LOAD'||i,'Load','fact','sale','B','2025-02-03','2025-02-10',0.000001,'USD','issued' from generate_series(1,25000) i`);
    const started = performance.now();
    const large = await page.request.get("/api/bi/export?" + qs, { timeout: 10000 });
    expect(large.status()).toBe(200);
    expect(await large.text()).toContain('"Invoiced revenue","USD","0.325001"');
    expect(performance.now() - started).toBeLessThan(10000);
    await page.goto(`/bi?${qs}&metric=revenue&unit=USD#evidence`);
    await expect(page.getByRole("link", { name: "More sources" })).toBeVisible();
    await page.getByRole("link", { name: "More sources" }).click();
    await expect(page.getByRole("link", { name: "Previous sources" })).toBeVisible();
  } finally { await db.end(); }
}
