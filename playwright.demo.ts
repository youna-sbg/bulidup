import { defineConfig } from "@playwright/test";

const baseURL="http://127.0.0.1:3227";
export default defineConfig({
  testDir:"tests/demo-browser",workers:1,outputDir:"test-results/demo",
  timeout:180000,expect:{timeout:25000},
  use:{baseURL,channel:process.env.PLAYWRIGHT_CHANNEL||undefined},
  webServer:{
    cwd:process.env.DEMO_SITE,
    command:"npm run dev -- --hostname 127.0.0.1 --port 3227",
    url:baseURL+"/api/health",reuseExistingServer:false,timeout:90000,
  }
});
