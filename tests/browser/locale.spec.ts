import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { fa } from "../../src/i18n/fa";

test("bilingual SSR, account preference, live forms and all workspace breakpoints",async({page,baseURL},info)=>{
  test.setTimeout(150000);
  page.setDefaultTimeout(9000);
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error" && /hydration|hydrated/i.test(m.text())) errors.push(m.text());});
  const email=randomUUID()+"@example.test",password=randomUUID();
  const change=async(code:"en"|"fa")=>{
    const button=page.locator(".language:visible button[lang="+code+"]").first();
    const response=page.waitForResponse(r=>r.url().endsWith("/api/language")&&r.request().method()==="POST");
    await button.press("Enter");
    expect((await response).status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("dir",code==="fa"?"rtl":"ltr");
    await expect(button).toHaveAttribute("aria-pressed","true");
  };
  const check=async(width:number,slug:string,locale:string)=>{
    await page.setViewportSize({width,height:850});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth),slug+" "+locale).toBeLessThanOrEqual(width);
    if(width===360||width===1440)await page.screenshot({path:info.outputPath(slug+"-"+locale+"-"+width+".png"),animations:"disabled"});
  };
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/login");
  await page.locator("form button").click();
  await expect(page.locator("[aria-invalid=true]").first()).toBeVisible();
  await page.getByText("Create account").click();
  await page.locator("[name=name]").fill("New record");
  await page.locator("[name=email]").fill(email);
  await change("fa");
  await expect(page.locator("[name=email]")).toHaveValue(email);
  await page.locator("form button").click();
  await expect(page.locator(".validation").last()).toContainText(fa["Please complete this field."]);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang","fa");
  expect(await (await page.request.get("/login")).text()).toContain('lang="fa" dir="rtl"');
  await page.locator(".account .back").click();
  await page.locator("[name=name]").fill("New record");
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(password);
  await page.locator("form button").click();
  await page.locator(".account .primary").click();
  await expect(page).toHaveURL("/");
  await page.locator("footer .settings").click();
  await page.getByRole("switch").press("Space");
  await expect(page.getByRole("switch")).toHaveAttribute("aria-checked","true");
  await page.keyboard.press("Escape");
  await expect(page.locator("footer .settings")).toBeFocused();
  for(const [slug,title] of Object.entries({overview:"Business Simulation & Decision Intelligence",modeling:"Business Modeling",simulation:"Simulation Engine",bi:"Business Intelligence",decisions:"Risk & Decision Analysis",assistant:"AI Decision Assistant"})){
    await page.goto(slug==="overview"?"/":"/"+slug);
    await expect(page.locator("h1")).toHaveText(fa[title as keyof typeof fa]);
    if(slug==="simulation")await expect(page.getByRole("heading",{name:fa.Scenarios})).toBeVisible();
    await page.evaluate(()=>document.fonts.ready);
    for(const w of [1440,768,390,360])await check(w,slug,"fa");
    await page.locator(".toggle").click();
    await expect(page.locator("nav")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("nav")).toBeHidden();
    if(slug==="assistant"){
      await page.locator("textarea").fill("Tehran ۲۰۲۶ · USD");
    }
    if(slug==="modeling"){
      await page.getByRole("button",{name:fa["New record"],exact:true}).click();
      await page.locator("form input").first().fill("TEST-123");
      await page.locator('input[inputmode="decimal"]').first().fill("١۲");
    }
    if(slug==="bi")await page.locator("input[data-solar]").first().fill("۱۴۰۳/۰۱/۰۱");
    await change("en");
    await expect(page.locator("h1")).toHaveText(title);
    if(slug==="modeling"){
      await expect(page.locator("form input").first()).toHaveValue("TEST-123");
      await expect(page.locator('input[inputmode="decimal"]').first()).toHaveValue("12");
    }
    if(slug==="assistant")await expect(page.locator("textarea")).toHaveValue("Tehran ۲۰۲۶ · USD");
    if(slug==="bi")await expect(page.locator('input[name="from"]')).toHaveValue("2024-03-20");
    for(const w of [360,390,768,1440])await check(w,slug,"en");
    await change("fa");
  }
  await page.locator("header .back").click();
  await expect(page).toHaveURL("/login");
  await change("en");
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(password);
  await page.locator("form button").click();
  await expect(page).toHaveURL("/organizations");
  await expect(page.locator("html")).toHaveAttribute("lang","fa");
  expect((await page.request.post("/api/language",{headers:{origin:baseURL!},data:{locale:"zz"}})).status()).toBe(400);
  expect((await page.request.post("/api/language",{headers:{origin:"https://example.test"},data:{locale:"en"}})).status()).toBe(403);
  expect(errors).toEqual([]);
});
