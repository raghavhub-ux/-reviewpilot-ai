import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:3200";
const authURL = "http://127.0.0.1:3201";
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
  webServer: [
    {
      command: "node tests/mock-supabase.mjs",
      url: authURL,
      gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    },
    {
      command: "npm run build && npm run start -- -H 127.0.0.1 -p 3200",
      timeout: 240000,
      url: baseURL,
      gracefulShutdown: { signal: "SIGTERM", timeout: 10000 },
      env: {
        REVIEWPILOT_E2E: "1",
        REVIEWPILOT_URL: baseURL,
        PR_WORKER_SECRET: "",
        RAG_WORKER_SECRET: "",
        GITHUB_WEBHOOK_SECRET: "",
        GITHUB_APP_PRIVATE_KEY: "",
        PINECONE_API_KEY: "",
        RAG_ENABLED: "false",
        BILLING_ENABLED: "false",
        STRIPE_SECRET_KEY: "",
        STRIPE_WEBHOOK_SECRET: "",
        SUPABASE_SERVICE_ROLE_KEY: "",
        GEMINI_API_KEY: "",
        NEXT_PUBLIC_SUPABASE_URL: authURL,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture_only",
      },
    },
  ],
});
