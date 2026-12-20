import { setTimeout as delay } from "node:timers/promises";

const site = process.env.REVIEWPILOT_URL?.trim();
const url = site && URL.canParse(site) ? new URL(site) : null;
const secret = process.env.RAG_WORKER_SECRET;
const args = process.argv.slice(2);
if (
  !url ||
  url.username ||
  url.password ||
  url.pathname !== "/" ||
  url.search ||
  url.hash ||
  (url.protocol !== "https:" &&
    !(
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )) ||
  !secret?.trim() ||
  secret.trim() !== secret ||
  args.length > 1 ||
  (args.length && args[0] !== "--once")
) {
  console.error(
    "Set REVIEWPILOT_URL to a trusted HTTPS or local origin and provide RAG_WORKER_SECRET. Optional argument: --once",
  );
  process.exit(1);
}

const once = args[0] === "--once";
// Do not follow redirects or print response bodies, URLs or credentials.
do {
  const started = Date.now();
  try {
    const response = await fetch(new URL("/api/rag/worker", url), {
      method: "POST",
      headers: { Authorization: "Bearer " + secret },
      signal: AbortSignal.timeout(130000),
      redirect: "error",
    });
    await response.body?.cancel();
    if (response.status !== 204) {
      console.error("RAG worker returned HTTP", response.status);
      if (once || response.status === 401 || response.status === 403)
        process.exit(1);
    } else if (once) console.log("RAG worker completed one pass.");
  } catch {
    console.error(
      "RAG worker request failed. Check connectivity and the configured origin.",
    );
    if (once) process.exit(1);
  }
  if (!once) await delay(Math.max(1000, 60000 - (Date.now() - started)));
} while (!once);
