import { POST } from "../../src/app/api/review/route";
import { samples } from "./fixtures";
async function run() {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    console.log("Skipped live Gemini checks: no GEMINI_API_KEY configured.");
    return;
  }
  for (const input of samples) {
    const res = await POST(
      new Request("http://localhost/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
    );
    console.log(
      input.language,
      res.status,
      res.ok ? "validated" : (await res.json()).error,
    );
    if (!res.ok) {
      process.exitCode = 1;
      break;
    }
  }
}
void run();
