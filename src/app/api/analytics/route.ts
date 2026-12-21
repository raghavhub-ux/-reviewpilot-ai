import { localRequest, rollingLimit } from "@/services/http";
import { z } from "zod";
import { account } from "@/lib/supabase/server";
import {
  askGemini,
  loadAnalytics,
  OversizedReport,
} from "@/services/analytics";
import { defaultModel } from "@/services/gemini";
import { reserveUsage, UsageError } from "@/services/billing/usage";

export const runtime = "nodejs";
export const maxDuration = 50;

const query = z.strictObject({
  days: z.coerce
    .number()
    .pipe(z.union([z.literal(7), z.literal(14), z.literal(30), z.literal(90)])),
  source: z.enum(["all", "file", "pr"]),
  repo: z
    .string()
    .max(150)
    .regex(/^(?:Playground|[\w-]+\/[\w.-]+)?$/),
});
const headers = { "Cache-Control": "private, no-store" };
function fail(error: string, status: number) {
  return Response.json({ error }, { status, headers });
}
const allow = rollingLimit();
const active = new Set<string>();
async function report(request: Request, generate: boolean) {
  const url = new URL(request.url);
  if (!localRequest(request)) return fail("Request blocked.", 403);
  if (request.body || url.searchParams.size > 3)
    return fail("Invalid request.", 400);
  if (generate && request.headers.get("x-reviewpilot-action") !== "insight")
    return fail("Invalid request.", 400);
  const params = query.safeParse(Object.fromEntries(url.searchParams));
  if (!params.success) return fail("Invalid filters.", 400);
  let running: string | undefined;
  try {
    const session = await account();
    if (!session) return fail("Sign in to view your analytics.", 401);
    const key = process.env.GEMINI_API_KEY?.trim();
    const model = process.env.GEMINI_MODEL?.trim() || defaultModel;
    const enabled = Boolean(key && /^gemini-[a-z0-9.-]{1,90}$/.test(model));
    if (generate && (!key || !enabled))
      return fail("Gemini is unavailable.", 503);
    const user = session.user.id;
    if (!allow("read:" + user, 30))
      return fail("Refresh analytics in a minute.", 429);
    if (generate) {
      if (active.has(user))
        return fail("An insight is already being generated.", 409);
      if (!allow("generate:" + user, 3) || !allow("global", 30))
        return fail(
          "Please wait a minute before requesting another insight.",
          429,
        );
      running = user;
      active.add(user);
    }
    const data = await loadAnalytics(session, params.data);
    if (!generate || !key) return Response.json({ data, enabled }, { headers });
    if (!data.current.reviews)
      return fail("Select a period with at least one review.", 422);
    if (request.signal.aborted) return fail("Request interrupted.", 408);
    const ticket = await reserveUsage(session.user.id, "insight");
    let success = false;
    try {
      const advice = await askGemini(data, key, model, request.signal);
      if (request.signal.aborted) return fail("Request interrupted.", 408);
      success = true;
      return Response.json({ data, enabled, advice }, { headers });
    } catch {
      return fail(
        "Gemini could not generate an insight. Try again shortly.",
        502,
      );
    } finally {
      await ticket.finish(success);
    }
  } catch (e) {
    if (e instanceof UsageError) return fail(e.message, e.status);
    if (e instanceof OversizedReport)
      return fail("More than 5,000 reviews. Choose a shorter date range.", 413);
    return fail(
      generate
        ? "Unable to generate an insight. Please try again."
        : "Could not load analytics for these filters. Try again or choose file reviews.",
      503,
    );
  } finally {
    if (running) active.delete(running);
  }
}
export function GET(request: Request) {
  return report(request, false);
}
export function POST(request: Request) {
  return report(request, true);
}
