import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:3200";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 60000,
  expect: { timeout: 12000 },
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
    reducedMotion: "reduce",
  },
  webServer: {
    command: "npm run start -- -H 127.0.0.1 -p 3200",
    url: baseURL,
    env: { GEMINI_API_KEY: "" },
    reuseExistingServer: false,
  },
});
