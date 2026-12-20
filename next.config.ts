import type { NextConfig } from "next";
const config: NextConfig = {
  devIndicators: false,
  logging: { incomingRequests: { ignore: [/^\/auth\/callback/] } },
  distDir: process.env.REVIEWPILOT_E2E === "1" ? ".next-e2e" : ".next",
};
export default config;
