import { defineConfig } from "@playwright/test";
import { randomUUID } from "node:crypto";
import path from "node:path";

process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.resolve(__dirname, "../web/.playwright-browsers");

const baseURL = "http://127.0.0.1:38981";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./.next/test-results",
  workers: 1,
  use: { baseURL, viewport: { width: 1366, height: 850 } },
  webServer: {
    command: "pnpm exec next dev --hostname 127.0.0.1 --port 38981",
    url: baseURL + "/login",
    env: {
      NEXTAUTH_URL: baseURL,
      NEXTAUTH_SECRET: randomUUID(),
      NEXT_PUBLIC_API_URL: "http://127.0.0.1:38982",
    },
  },
});
