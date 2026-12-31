import { fa } from "../../src/i18n/fa";
import { randomUUID } from "node:crypto";
import { expect, type APIResponse, type Page } from "@playwright/test";
import { blankPlan, type Result } from "@/modules/sim/domain/v1/types";

export async function exerciseFinancing(page: Page) {
  const org = (await page.context().cookies()).find(c => c.name === "last-piece-org")!.value;
  const headers = { origin: new URL(page.url()).origin, "x-workspace": org };
  const json = async (response: APIResponse) => { expect(response.ok(), await response.text()).toBe(true); return response.json(); };
  const post = async (module: string, data: object) => json(await page.request.post(`/api/${module}`, { headers, data }));
  const get = async (path: string) => json(await page.request.get(path, {headers}));
  const model = (kind: string, values: Record<string,string>, action="create", version=0) => page.request.post("/api/model", {headers,
    multipart:{command:JSON.stringify({kind,action,version,values:{name:values.code,...values}})}});
  const facility = {code:"LOAN",principal:"100",currency:"USD",starts:"2025-01-01",maturity:"2025-03-01",rate_type:"fixed",annual_rate:"5",frequency:"custom",grace_end:"2025-02-01",balloon:"60",state:"planned"};
  await json(await model("item",{code:"SVC",kind:"service",unit_of_measure:"hr",unit_cost:"0",currency:"USD"}));
  await json(await model("facility",facility));
  await json(await model("facility",{...facility,code:"HYP",basis:"assumption",principal:"999"}));
  await json(await model("installment",{code:"I1",facility:"LOAN",due:"2025-02-01",principal:"40",interest:"2",fee:"1"}));
  await json(await model("installment",{code:"I2",facility:"LOAN",due:"2025-03-01",principal:"60",interest:"1",fee:"0"}));
  await json(await model("facility",{...facility,state:"active",drawn:"2025-01-03"},"edit",1));
  const paid={code:"PAY",installment:"I1",paid:"2025-01-20",principal:"15",interest:"0.5",fee:"0.25"};
  await json(await model("repayment",paid));
  await json(await model("repayment",{...paid,code:"LATER",installment:"I2",paid:"2025-02-25",principal:"5",interest:"0",fee:"0"}));
  expect((await model("repayment",{...paid,code:"OVER",principal:"26"})).status()).toBe(400);
  const filters="from=2025-01-01&to=2025-01-31&grain=month&currency=USD";
  const report=await page.request.get("/api/bi/export?"+filters); expect(report.status()).toBe(200);
  const csv=await report.text();
  for(const [label,amount] of [["Financing proceeds received","100"],["Principal repaid","15"],["Financing interest paid","0.5"],["Financing fees paid","0.25"],["Outstanding financing principal","85"],["Scheduled financing due in 30 days","88.25"]]) {
    const row=csv.split("\r\n").find(r=>r.includes('"Current"')&&r.includes(`"${label}"`));
    expect(row).toContain(`"${Number(amount).toFixed(6)}"`);
  }
  const answer=await post("assistant",{action:"ask",message:"مانده اصل وام از ۲۰۲۵/۰۱/۰۱ تا ۲۰۲۵/۰۱/۳۱ به دلار"});
  expect(answer.events.at(-1)).toMatchObject({kind:"evidence",data:{value:"85.000000",sources:expect.arrayContaining([expect.objectContaining({code:"PAY"}),expect.objectContaining({code:"LOAN"})])}});
  const lookup=await post("assistant",{action:"ask",message:JSON.stringify({tool:"model",entity:"facility",code:"LOAN"})});
  expect(lookup.events.at(-1)).toMatchObject({kind:"evidence",data:{source:{code:"LOAN",version:2},recordedSchedule:{currency:"USD",more:false,rows:[{code:"I1",principal:"40"},{code:"I2",principal:"60"}]}}});
  const plan={...blankPlan(),item:"SVC",name:"Contract",start:"2025-01-01",periods:3,currency:"USD",opening:"10"};
  const create=await post("simulation",{action:"baseline",plan});
  const branch=await post("simulation",{action:"branch",version:create.version,plan:{...plan,name:"Accelerate",earlyRepayments:[{facility:"LOAN",date:"2025-01-25",principal:"10"}]}});
  async function run(version:string) {
    const {job}=await post("simulation",{action:"run",id:randomUUID(),version});
    let result:Result|null=null;
    await expect.poll(async()=>{result=(await get(`/api/simulation?run=${job}`)).result; return result?.summary.cash;},{timeout:15000}).toBe("6.00");
    return {job,result:result! as Result};
  }
  const base=await run(create.version), fast=await run(branch.version);
  expect(base.result.periods[0].cash).toBe("94.25"); expect(fast.result.periods[0].cash).toBe("84.25");
  expect(base.result.gaps).toEqual([]); expect(fast.result.gaps).toEqual([]);
  const payload={spec:{title:"Source-backed funding",category:"Finance",objective:"cash",alternatives:[{name:"Contract",run:base.job},{name:"Accelerate",run:fast.job}],funding:{facility:"LOAN",discountRate:"0"}},metric:"revenue",selected:"Contract",rationale:"Keep contractual timing."};
  const preview=await post("decision",{...payload,action:"evaluate"});
  expect(preview.evidence.funding.scenarios[0]).toMatchObject({financingCost:"4.00",financed:{ending:"6.00"},self:{ending:"10.00"}});
  const saved=await post("decision",{...payload,action:"save",review:preview.review});
  await json(await model("repayment",{...paid,principal:"16"},"edit",1));
  const replay=await get(`/api/decision?id=${saved.id}&version=${saved.version}&replay=1`);
  expect(replay.replayed).toBe(true); expect(replay.evidence.funding).toEqual(preview.evidence.funding);
  const restated=await post("assistant",{action:"ask",message:"Loan balance from 2025-01-01 to 2025-01-31 in USD"});
  expect(restated.events.at(-1)).toMatchObject({kind:"evidence",data:{value:"84.000000"}});

  // Real saved results in RTL, including the original currency, codes and user-entered text.
  await page.goto("/bi?"+filters+"&run="+base.job);
  const savedLocale=page.waitForResponse(r=>r.url().endsWith("/api/language"));
  await page.locator("header button[lang=fa]").click();
  expect((await savedLocale).ok()).toBe(true);
  await expect(page.locator("main")).toContainText(fa["Outstanding financing principal"]);
  await expect(page.locator("main")).toContainText("۸۴٫۰۰۰۰۰۰");
  await expect(page.locator(".bi-chart").first()).toHaveAttribute("dir","ltr");
  for(const width of [360,390,768,1440]){
    await page.setViewportSize({width,height:850});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.goto("/decisions");
  await page.getByRole("button",{name:fa["Review latest revision"]}).click();
  await expect(page.getByRole("heading",{name:fa["Decision analysis"],exact:true})).toBeVisible();
  await expect(page.locator("textarea")).toHaveValue(payload.rationale);
  await page.setViewportSize({width:360,height:812});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.goto("/simulation");
  await page.getByRole("button",{name:fa.Details,exact:true}).first().click();
  await expect(page.locator(".sim-plot").first()).toBeVisible();
  await expect(page.locator(".sim-plot").first()).toHaveCSS("direction","ltr");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

}
