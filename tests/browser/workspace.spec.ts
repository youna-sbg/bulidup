import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { exerciseModel } from "./modeling";
import { exerciseSimulation } from "./simulation";
import { exerciseBI } from "./bi";
import { exerciseFinancing } from "./financing";

async function register(page: Page) {
  const email = randomUUID() + "@example.test";
  const password = randomUUID();
  await page.goto("/login");
  await page.getByText("Create account").click();
  await page.getByLabel("Name", { exact: true }).fill("Workspace Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByText("Register", { exact: true }).click();
  await page.getByRole("button", { name: /workspace · owner/ }).click();
  await expect(page).toHaveURL("/");
  return { email, password };
}

test("production shell, modeling and simulation", async ({ page }) => {
  page.setDefaultTimeout(7500);
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await register(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Business Simulation & Decision Intelligence");
  const entries = [
    ["modeling", "Business Modeling"],
    ["simulation", "Simulation Engine"],
    ["bi", "Business Intelligence"],
    ["decisions", "Risk & Decision Analysis"],
    ["assistant", "AI Decision Assistant"],
  ];
  for (const [slug, title] of entries) {
    await page.getByRole("main").getByRole("link", { name: new RegExp(title) }).click();
    await expect(page).toHaveURL("/" + slug);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.locator("nav [aria-current]")).toHaveText(title);
    if (slug === "modeling") await expect(page.getByRole("heading",{name:"Business profile"})).toBeVisible();
    else if (slug==="simulation") await expect(page.getByRole("heading",{name:"Scenarios"})).toBeVisible();
    else if (slug==="bi") await expect(page.getByText(/No eligible factual records contribute/)).toBeVisible();
    else if (slug === "decisions") await expect(page.getByRole("main")).not.toContainText("unavailable in this build");
    else await expect(page.getByRole("main")).not.toContainText("unavailable in this build");
    await page.getByText("Back to overview").click();
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await page.getByRole("navigation").getByText("Risk & Decision Analysis").click();
  await expect(page).toHaveURL("/decisions");
  await expect(page.getByRole("navigation")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await test.step("Business Modeling CRUD, readiness and imports",()=>exerciseModel(page));
  await test.step("Scenario lifecycle, cash flow, concurrency and replay",()=>exerciseSimulation(page));
  expect(errors).toEqual([]);
});

test("canonical financing reconciles across all five modules", async ({ page }) => {
  test.setTimeout(90000);
  await register(page);
  await exerciseFinancing(page);
});

test("unauthenticated requests cannot open workspaces", async ({ request }) => {
  for (const route of ["/", "/modeling", "/simulation", "/bi", "/intelligence", "/decisions", "/assistant", "/organizations"]) {
    const result = await request.get(route);
    expect(new URL(result.url()).pathname).toBe("/login");
  }
  expect((await request.get("/api/organizations/" + randomUUID())).status()).toBe(401);
  expect((await request.get("/api/bi/export")).status()).toBe(401);
  expect((await request.get("/api/decision")).status()).toBe(401);
  expect((await request.get("/api/assistant")).status()).toBe(401);
});

test("registration, logout, login, revocation and expiry", async ({ page, request, baseURL }) => {
  test.setTimeout(60000);
  const { email, password } = await register(page);
  await test.step("BI reports, lineage and saved forecasts on PostgreSQL", () => exerciseBI(page));
  const jar = await page.context().cookies();
  const session = jar.find(c => c.name.endsWith("session_token"));
  expect(session?.httpOnly).toBe(true);
  expect(session?.sameSite).toBe("Lax");
  const api = "/api/organizations/" + jar.find(c => c.name === "last-piece-org")?.value;
  expect((await page.request.get(api)).status()).toBe(200);
  await page.getByText("Sign out").click();
  await expect(page).toHaveURL("/login");
  const replay = await request.get(api, { headers: { cookie: session!.name + "=" + session!.value } });
  expect(replay.status()).toBe(401);
  const login = "/api/auth/sign-in/email";
  expect((await request.post(login, { data: { email, password }, headers: { origin: "https://invalid.example" } })).status()).toBe(403);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password + "x");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/organizations");
  const db = new Client({ connectionString: process.env.TEST_ADMIN_URL });
  await db.connect();
  try {
    const credentials = await db.query("SELECT password FROM identity_account JOIN app_user u ON u.id=user_id WHERE email=$1", [email]);
    expect(credentials.rows[0].password).toBeTruthy();
    expect(credentials.rows[0].password).not.toBe(password);
    await db.query("UPDATE auth_session SET expires_at=now()-interval '1 minute' WHERE user_id=(SELECT id FROM app_user WHERE email=$1)", [email]);
    expect((await page.request.get(api)).status()).toBe(401);
    await page.goto(baseURL + "/modeling");
    await expect(page).toHaveURL("/login");
  } finally { await db.end(); }
});

test("tenant selection, role permissions and immediate membership revocation", async ({ page, baseURL }) => {
  const { email } = await register(page);
  const db = new Client({ connectionString: process.env.TEST_ADMIN_URL });
  await db.connect();
  try {
    const org = (await db.query("SELECT org_id FROM membership WHERE user_id='b'")).rows[0].org_id;
    const api = "/api/organizations/" + org;
    const rename = () => page.request.patch(api, { headers: { origin: baseURL! }, data: { name: "Shared workspace" } });
    expect((await page.request.get(api)).status()).toBe(403);
    expect((await rename()).status()).toBe(403);
    expect((await page.request.get(api + "/invitations")).status()).toBe(403);
    await page.context().addCookies([{ name: "last-piece-org", value: org, url: baseURL! }]);
    await page.goto("/assistant");
    await expect(page).toHaveURL("/forbidden");
    expect((await page.request.get("/api/bi/export")).status()).toBe(403);
    const actor = (await db.query("SELECT id FROM app_user WHERE email=$1", [email])).rows[0].id;
    await db.query("INSERT INTO membership(user_id,org_id,role_id) VALUES ($1,$2,'member')", [actor, org]);
    await page.goto("/organizations");
    await page.getByRole("button", { name: /Two workspace/ }).click();
    await expect(page).toHaveURL("/");
    expect((await page.request.get("/api/assistant?thread=71665136-5110-4b13-8fe4-42453e0f744c",{headers:{"x-workspace":org}})).status()).toBe(404);
    expect((await page.request.get(api)).status()).toBe(200);
    expect((await page.request.get("/api/bi/export")).status()).toBe(200);
    const model = () => page.request.post("/api/model",{ headers:{origin:baseURL!,"x-workspace":org},
      multipart:{command:JSON.stringify({kind:"category",action:"create",version:0,values:{code:"NEW",name:"Test"}})} });
    expect((await model()).status()).toBe(403);
    expect((await page.request.post("/api/decision",{headers:{origin:baseURL!,"x-workspace":org},data:{action:"save"}})).status()).toBe(403);
    expect((await page.request.post("/api/simulation",{ headers:{origin:baseURL!,"x-workspace":org},
      data:{action:"cancel",id:randomUUID()} })).status()).toBe(403);
    expect((await rename()).status()).toBe(403);
    for (const role of ["manager", "admin", "owner"]) {
      await db.query("UPDATE membership SET role_id=$3 WHERE user_id=$1 AND org_id=$2", [actor, org, role]);
      expect((await rename()).status()).toBe(200);
      if (role==="manager") expect((await model()).status()).toBe(200);
      expect((await page.request.get(api + "/invitations")).status()).toBe(role === "manager" ? 403 : 200);
    }
    await db.query("UPDATE membership SET revoked_at=now() WHERE user_id=$1 AND org_id=$2", [actor, org]);
    expect((await model()).status()).toBe(403);
    expect((await page.request.get(api)).status()).toBe(403);
    expect((await page.request.get("/api/bi/export")).status()).toBe(403);
    await page.goto("/simulation");
    await expect(page).toHaveURL("/forbidden");
  } finally { await db.end(); }
});

test("unknown module and liveness", async ({ page, request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
  await page.goto("/missing-module");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
