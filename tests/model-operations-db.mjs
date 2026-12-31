import { execFileSync } from "node:child_process";

export async function verifyModelOperations(admin,runtime) {
  await admin.query("insert into app_user(id,name,email) values ('ops','Operator','ops@example.test'),('other','Other','other@example.test')");
  const {rows}=await admin.query("select org_id,user_id from membership where user_id in ('ops','other')");
  const org=user=>rows.find(r=>r.user_id===user).org_id;
  execFileSync(process.execPath,["node_modules/jest/bin/jest.js","--runInBand","--runTestsByPath","tests/unit/model-operations-db.test.ts"],{
    stdio:"inherit",env:{...process.env,MODEL_OPS_URL:runtime.options.connectionString,MODEL_OPS_ORG:org("ops"),MODEL_OTHER_ORG:org("other")},
  });
}
