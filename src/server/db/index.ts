import "server-only";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { databaseUrl } from "@/server/config/database";
import * as schema from "./schema";
import * as model from "./model";
import * as simulation from "./simulation";

function connect() {
  const pool = new Pool({
    connectionString: databaseUrl(),
    max: 5,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
  });
  pool.on("error", () => console.error("Idle PostgreSQL connection failed."));
  return drizzle(pool, { schema: { ...schema, ...model, ...simulation } });
}

const runtime = globalThis as typeof globalThis & {
  lastPieceDb?: ReturnType<typeof connect>;
};

export function getDb() {
  return runtime.lastPieceDb ??= connect();
}
