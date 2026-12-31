import { randomBytes } from "node:crypto";
import { execFileSync, fork } from "node:child_process";
import { once } from "node:events";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import assert from "node:assert/strict";

const secret = () => randomBytes(32).toString("hex");
const portFinder = createServer();
await new Promise(resolve => portFinder.listen(0, "127.0.0.1", resolve));
const { port } = portFinder.address();
await new Promise(resolve => portFinder.close(resolve));
const root = mkdtempSync(resolve(".pg-test-"));
const data = join(root, "data");
const password = secret();
const runtimePassword = secret();
const passwordFile = join(root, "password");
const base = "@127.0.0.1:" + port + "/postgres";
const adminUrl = "postgresql://test_admin:" + password + base;
const appUrl = "postgresql://last_piece_app:" + runtimePassword + base;
const admin = new pg.Pool({ connectionString: adminUrl });
const runtime = new pg.Pool({ connectionString: appUrl, max: 1 });
let running = false;
try {
  writeFileSync(passwordFile, password, { mode: 0o600 });
  execFileSync("initdb", ["-D", data, "-U", "test_admin", "--pwfile=" + passwordFile,
    "-A", "scram-sha-256", "--no-locale", "-E", "UTF8", "--no-sync"]);
  execFileSync("pg_ctl", ["-D", data, "-l", join(root, "server.log"), "-o",
    "-h 127.0.0.1 -p " + port + " -F", "-w", "start"], { stdio: "inherit" });
  running = true;
  await admin.query("CREATE ROLE last_piece_app LOGIN PASSWORD '" + runtimePassword + "'");
  const db = drizzle(admin);
  await migrate(db, { migrationsFolder: "./drizzle" });
  await migrate(db, { migrationsFolder: "./drizzle" });
  const {entries}=JSON.parse(readFileSync("drizzle/meta/_journal.json","utf8"));
  const applied=await admin.query("select created_at::text from drizzle.__drizzle_migrations order by id");
  assert.deepEqual(applied.rows.map(r=>r.created_at),entries.map(e=>String(e.when)));
  await admin.query(readFileSync("scripts/grants.sql", "utf8"));
  if (process.argv.includes("--demo-browser")) {
    await admin.query(readFileSync("scripts/enable-demo.sql","utf8"));
    // A second dev server needs its own Next build lock. Never copy credentials.
    const site=join(root,"site");
    for(const path of ["src","public","package.json","tsconfig.json","next.config.mjs"])
      cpSync(resolve(path),join(site,path),{recursive:true});
    execFileSync(process.execPath, ["node_modules/@playwright/test/cli.js","test","-c","playwright.demo.ts"],{
      stdio:"inherit",env:{...process.env,DATABASE_URL:appUrl,DEMO_SITE:site,LAST_PIECE_DEMO:"true",
        BETTER_AUTH_URL:"http://127.0.0.1:3227",BETTER_AUTH_SECRET:secret(),ASSISTANT_API_KEY:""},
    });
  } else if (process.argv.includes("--demo-only")) {
    await admin.query(readFileSync("scripts/enable-demo.sql","utf8"));
    execFileSync(process.execPath, ["node_modules/jest/bin/jest.js","--runInBand","--runTestsByPath","tests/unit/demo-db.test.ts"], {
      stdio:"inherit",env:{...process.env,DATABASE_URL:appUrl,DEMO_TEST_ADMIN:adminUrl},
    });
  } else if (process.argv.includes("--model-operations-only")) {
    await (await import("../tests/model-operations-db.mjs")).verifyModelOperations(admin,runtime);
  } else if (process.argv.includes("--platform-only")) {
    execFileSync(process.execPath, ["node_modules/jest/bin/jest.js", "--runInBand", "--runTestsByPath", "tests/unit/platform-db.test.ts"], {
      stdio:"inherit", env:{...process.env,DATABASE_URL:appUrl,PLATFORM_TEST_ADMIN_URL:adminUrl},
    });
  } else {
  const { rows } = await admin.query(`INSERT INTO app_user(id,name,email)
    VALUES ('a','One','one@example.test'),('b','Two','two@example.test') RETURNING id`);
  assert.equal(rows.length, 2);
  const memberships = await admin.query("SELECT * FROM membership ORDER BY user_id");
  assert.equal(memberships.rowCount, 2);
  const [a,b] = memberships.rows;
  for (const [org, code] of [[a.org_id,'OWN'],[b.org_id,'OTHER']]) {
    await admin.query(`insert into model_facility(org_id,code,name,basis,principal,currency,starts,maturity,rate_type,annual_rate,frequency,state,drawn) values ($1,$2,'Test facility','fact',10,'USD','2025-01-01','2025-12-31','fixed',0,'once','active','2025-01-01')`,[org,code]);
    await admin.query(`insert into model_installment(org_id,code,name,basis,facility,due,principal,interest,fee) values ($1,$2,'Installment','fact',$2,'2025-12-31',10,0,0)`,[org,code]);
    await admin.query(`insert into model_repayment(org_id,code,name,basis,installment,paid,principal,interest,fee) values ($1,$2,'Payment','fact',$2,'2025-02-01',1,0,0)`,[org,code]);
  }
  await assert.rejects(admin.query(`insert into model_repayment(org_id,code,name,basis,installment,paid,principal,interest,fee) values ($1,'BAD','Payment','fact','OTHER','2025-02-01',1,0,0)`,[a.org_id]),{code:'23503'});
  const snap=(await admin.query("INSERT INTO sim_snapshot(org,actor,digest,facts) VALUES ($1,'b','test','[]') RETURNING id",[b.org_id])).rows[0];
  const scenario=(await admin.query("INSERT INTO sim_scenario(org,actor) VALUES ($1,'a') RETURNING id",[a.org_id])).rows[0];
  await assert.rejects(admin.query("INSERT INTO sim_revision(org,actor,scenario,number,snapshot,operation,plan) VALUES ($1,'a',$2,1,$3,'baseline','{}')",[a.org_id,scenario.id,snap.id]),{code:"23503"});
  await assert.rejects(runtime.query("UPDATE sim_snapshot SET facts='[]'"),{code:"42501"});
  const decision="71665136-5110-4b13-8fe4-42453e0f744c";
  await admin.query("insert into decision_revision(org,id,version,actor,title,evidence,digest) values ($1,$2,1,'b','Foreign','{}','test')",[b.org_id,decision]);
  await admin.query("insert into assistant_thread(org,actor,id,title) values ($1,'b',$2,'Private chat')",[b.org_id,decision]);
  await assert.rejects(runtime.query("update assistant_event set next=null"),{code:"42501"});
  await assert.rejects(runtime.query("update decision_revision set title='mutated'"),{code:"42501"});
  await assert.rejects(runtime.query("delete from decision_source"),{code:"42501"});
  await admin.query("INSERT INTO model_category(org_id,code,name,basis) VALUES ($1,'CAT','Isolated','fact')",[a.org_id]);
  await assert.rejects(admin.query("INSERT INTO model_item(org_id,code,name,basis,kind,category,unit_of_measure) VALUES ($1,'X','Invalid','fact','product','CAT','kg')",[b.org_id]),{code:"23503"});
  await assert.rejects(admin.query("INSERT INTO model_item(org_id,code,name,basis,kind,unit_of_measure,unit_cost) VALUES ($1,'X','Invalid','fact','product','kg',-1)",[b.org_id]),{code:"23514"});
  assert.equal(a.role_id, "owner");
  await assert.rejects(admin.query("INSERT INTO app_user(id,name,email) VALUES ('c','Dup','ONE@example.test')"), {code:"23505"});
  await assert.rejects(admin.query("INSERT INTO membership SELECT * FROM membership LIMIT 1"), {code:"23505"});
  await assert.rejects(admin.query("UPDATE membership SET role_id='absent'"), {code:"23503"});
  await assert.rejects(admin.query(`INSERT INTO invitation(org_id,invited_by,email,role_id,token_digest,expires_at)
    VALUES ($1,'b','test@example.test','member','digest',now()+ interval '1 day')`, [a.org_id]), {code:"23503"});
  await admin.query("insert into membership(org_id,user_id,role_id) values ($1,'b','member')",[a.org_id]);
  await admin.query("insert into assistant_thread(org,actor,id,title) values ($1,'b',$2,'Same workspace private chat')",[a.org_id,decision]);
  for (const end of ["COMMIT", "ROLLBACK"]) {
    const client = await runtime.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.actor','a',true),set_config('app.org',$1,true)", [a.org_id]);
      assert.deepEqual((await client.query("SELECT id FROM organization")).rows, [{id:a.org_id}]);
      assert.equal((await client.query("SELECT * FROM model_category")).rowCount,1);
      assert.equal((await client.query("SELECT * FROM sim_snapshot")).rowCount,0);
      assert.equal((await client.query("SELECT * FROM sim_scenario")).rowCount,1);
      assert.equal((await client.query("SELECT * FROM decision_revision")).rowCount,0);
      assert.equal((await client.query("SELECT * FROM assistant_thread")).rowCount,0);
      await client.query("SAVEPOINT decision_guard");
      await assert.rejects(client.query("insert into decision_revision(org,id,version,actor,title,evidence,digest) values ($1,$2,2,'a','invalid','{}','x')",[b.org_id,decision]),{code:"42501"});
      await client.query("ROLLBACK TO decision_guard");
      await client.query("SELECT set_config('app.simulation_only','yes',true)");
      for (const table of ['model_facility','model_installment','model_repayment']) {
        assert.deepEqual((await client.query(`select code from ${table}`)).rows,[{code:'OWN'}]);
        assert.equal((await client.query(`update ${table} set name='Worker change'`)).rowCount,0);
      }
      assert.equal((await client.query("UPDATE model_category SET name='forbidden'")).rowCount,0);
      await client.query("SAVEPOINT before_insert");
      await assert.rejects(client.query("INSERT INTO model_category(org_id,code,name,basis) VALUES ($1,'NEW','forbidden','fact')",[a.org_id]),{code:"42501"});
      await client.query("ROLLBACK TO before_insert");
      assert.equal((await client.query("SELECT * FROM model_category WHERE org_id=$1",[b.org_id])).rowCount,0);
      assert.equal((await client.query("UPDATE organization SET name='blocked' WHERE id=$1", [b.org_id])).rowCount,0);
      await client.query(end);
    } finally { client.release(); }
    assert.equal((await runtime.query("SELECT * FROM membership")).rowCount,0);
    assert.equal((await runtime.query("SELECT * FROM organization")).rowCount,0);
    assert.equal((await runtime.query("SELECT * FROM model_category")).rowCount,0);
    assert.equal((await runtime.query("SELECT * FROM sim_scenario")).rowCount,0);
  }
  console.log("PostgreSQL migrations, constraints and pooled RLS isolation passed.");
  await admin.query("delete from assistant_thread where org=$1 and actor='b'",[a.org_id]);
  await admin.query("delete from membership where org_id=$1 and user_id='b'",[a.org_id]);
  if (!process.argv.includes("--database-only")) {
    const fixture=fork(resolve("tests/browser/provider-fixture.mjs"),[],{env:{},stdio:["ignore","ignore","inherit","ipc"]});
    try {
    const [fixturePort]=await once(fixture,"message");
    execFileSync(process.execPath, ["node_modules/@playwright/test/cli.js", "test", ...process.argv.slice(2)], {
      stdio: "inherit",
      env: { ...process.env, DATABASE_URL: appUrl, TEST_ADMIN_URL: adminUrl,
        ASSISTANT_API_KEY:secret(),ASSISTANT_MODEL:"contract-test",ASSISTANT_BASE_URL:`http://127.0.0.1:${fixturePort}/v1`,ASSISTANT_STREAM:"false",ASSISTANT_ALLOW_REMOTE:"false",ASSISTANT_REQUESTS_PER_HOUR:"60",
        BETTER_AUTH_URL: "http://127.0.0.1:3217", BETTER_AUTH_SECRET: secret() },
    });
    } finally { fixture.kill(); }
  }
  }
} finally {
  await runtime.end();
  await admin.end();
  if (running) execFileSync("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"]);
  rmSync(root, { recursive: true, force: true });
}
