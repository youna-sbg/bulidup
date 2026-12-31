import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";

export default defineConfig([
  ...next, ...ts,
  globalIgnores([".next/**", ".npm-cache/**", ".pg-test-*/**", "next-env.d.ts", "test-results/**", "playwright-report/**"]),
  {
    files: ["src/modules/*/domain/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [
      "react", "react/*", "next", "next/*", "pg", "drizzle-orm*", "@/server/*", "@/integrations/*"
    ] }] }
  }
]);
