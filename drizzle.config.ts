import { loadEnvConfig } from "@next/env";
import { defineConfig } from "drizzle-kit";
import { databaseUrl } from "./src/server/config/database";

loadEnvConfig(process.cwd());
export default defineConfig({
  dialect: "postgresql",
  schema: ["./src/server/db/schema.ts", "./src/server/db/model.ts", "./src/server/db/model-operations.ts", "./src/server/db/simulation.ts", "./src/server/db/decision.ts", "./src/server/db/assistant.ts", "./src/server/db/export-audit.ts"],
  out: "./drizzle",
  strict: true,
  ...(process.argv.includes("generate") ? {} : {
    dbCredentials: { url: databaseUrl(process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL) },
  }),
});
