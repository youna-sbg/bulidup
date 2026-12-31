import { readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const ownerPassword = process.env.POSTGRES_PASSWORD;
const appPassword = process.env.POSTGRES_APP_PASSWORD;
const isHexSecret = value => /^[a-f0-9]{64}$/.test(value ?? "");

if (!isHexSecret(ownerPassword) || !isHexSecret(appPassword) || ownerPassword === appPassword) {
  throw new Error("Generate distinct 64-character lowercase hex database passwords as documented.");
}

const connection = { host: "db", port: 5432, database: "last_piece", connectionTimeoutMillis: 5000 };
const owner = new pg.Client({ ...connection, user: "last_piece_owner", password: ownerPassword });
let stage = "connect as migration owner";

try {
  await owner.connect();
  stage = "acquire the migration lock";
  await owner.query("SET lock_timeout = '60s'");
  // The same session holds the lock until role setup, Drizzle and grants all complete.
  await owner.query("SELECT pg_advisory_lock(116407177, 1)");
  await owner.query("RESET lock_timeout");

  stage = "provision the restricted runtime login";
  const role = await owner.query(`SELECT rolcanlogin AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
    AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid) AS restricted
    FROM pg_roles r WHERE rolname = 'last_piece_app'`);
  if (role.rowCount === 0) {
    const result = await owner.query(`SELECT format('CREATE ROLE last_piece_app LOGIN PASSWORD %L', $1::text) AS ddl`, [appPassword]);
    await owner.query(result.rows[0].ddl);
  } else if (!role.rows[0].restricted) {
    throw new Error("Existing runtime role is not restricted");
  }

  stage = "verify the runtime database password (keep the original credentials for an existing volume)";
  const runtime = new pg.Client({ ...connection, user: "last_piece_app", password: appPassword });
  try {
    await runtime.connect();
  } finally {
    await runtime.end();
  }

  stage = "apply the Drizzle migration journal";
  await migrate(drizzle(owner), { migrationsFolder: "drizzle" });
  stage = "apply runtime grants";
  await owner.query(await readFile(new URL("./grants.sql", import.meta.url), "utf8"));
  console.log("Drizzle migrations and runtime grants are ready.");
} catch (error) {
  const code = typeof error?.code === "string" && /^[A-Z0-9_]+$/.test(error.code) ? ` (${error.code})` : "";
  console.error(`Unable to ${stage}${code}.`);
  process.exitCode = 1;
} finally {
  await owner.end();
}
