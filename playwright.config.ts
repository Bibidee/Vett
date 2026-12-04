import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";

const exe = existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined;
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "test-results/e2e.json" }]],
  use: { baseURL: "http://localhost:3200", trace: "off", launchOptions: exe ? { executablePath: exe } : {} },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"], launchOptions: exe ? { executablePath: exe } : {} } },
  ],
  webServer: {
    command: "npx next dev -p 3200",
    url: "http://localhost:3200/method",
    timeout: 120_000,
    reuseExistingServer: true,
    // No DATABASE_URL: the dev server uses an in-memory, migrated PGlite. No keys: pattern extractor, no receipts.
    env: { SOLANA_NETWORK: "devnet", ADMIN_SECRET: "e2e-admin", CG_PRO_API_KEY: process.env.CG_PRO_API_KEY ?? "" },
  },
});
