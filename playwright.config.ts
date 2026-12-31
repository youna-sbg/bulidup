import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3217";

export default defineConfig({
  testDir: "./tests/browser",
  workers: 1,
  use: {
    baseURL,
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  },
  webServer: {
    env: { TEST_ADMIN_URL: "", MIGRATION_DATABASE_URL: "" },
    command: "npm run start -- --hostname 127.0.0.1 --port 3217",
    url: baseURL + "/api/health",
    reuseExistingServer: false,
  },
});
