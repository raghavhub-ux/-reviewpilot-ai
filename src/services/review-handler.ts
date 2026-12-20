import { createHash } from "node:crypto";
import { localRequest, rollingLimit, rawBody } from "./http";
import { z } from "zod";
import type { Evidence } from "@/lib/rag";
import { retrieve } from "./rag/retrieve";
import type { ReviewInput, Analysis } from "@/lib/models";
import { defaultModel, geminiEngine, ReviewFailure } from "@/services/gemini";
import { exceedsLimit, requestSchema } from "@/lib/review-schema";
import type { ReviewError } from "@/lib/review-errors";
import {
  reserveUsage,
  UsageError,
  type UsageTicket,
} from "@/services/billing/usage";

const headers = { "Cache-Control": "no-store" };
const maxBytes = 310000; // Includes JSON escaping for 50,000 UTF-16 code units.
function fail(error: ReviewError, status: number) {
  return Response.json(
    { error },
    {
      status,
      headers:
        error === "limited" ? { ...headers, "Retry-After": "60" } : headers,
    },
  );
}
async function readInput(request: Request) {
  if (!request.body) throw new ReviewFailure("invalid", 400);
  const bytes = await rawBody(request, maxBytes);
  if (!bytes)
    throw new ReviewFailure(
      request.signal.aborted ? "timeout" : "too_large",
      request.signal.aborted ? 408 : 413,
    );
  try {
    const json = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
    if (typeof json?.code === "string" && exceedsLimit(json.code))
      throw new ReviewFailure("too_large", 413);
    return requestSchema
      .extend({ contextRepo: z.int().positive().optional() })
      .parse(json);
  } catch (error) {
    if (error instanceof ReviewFailure) throw error;
    throw new ReviewFailure("invalid", 400);
  }
}

const allow = rollingLimit();
const inflight = new Set<string>();
export type Save = (
  payload: ReviewInput & Analysis & { file: string; model: string },
  evidence?: Evidence,
  ticketId?: string,
) => Promise<{ id: string; created_at: string } | null>;
export function reviewHandlers(
  authorize: () => Promise<{ userId: string; save: Save } | null>,
  meter = reserveUsage,
) {
  async function GET() {
    try {
      if (!(await authorize())) return fail("unauthorized", 401);
    } catch {
      return fail("unavailable", 503);
    }
    return Response.json(
      { available: Boolean(process.env.GEMINI_API_KEY?.trim()) },
      { headers },
    );
  }
  async function POST(request: Request) {
    let ticket: UsageTicket | undefined;
    let completed = false;
    let active: string | undefined;
    try {
      if (!localRequest(request)) return fail("forbidden", 403);
      if (
        request.headers
          .get("content-type")
          ?.split(";")[0]
          .trim()
          .toLowerCase() !== "application/json"
      )
        return fail("unsupported", 415);
      const session = await authorize();
      if (!session) return fail("unauthorized", 401);
      const { file, contextRepo, ...input } = await readInput(request);
      const key = process.env.GEMINI_API_KEY?.trim();
      if (!key) return fail("unavailable", 503);
      const model = process.env.GEMINI_MODEL?.trim() || defaultModel;
      if (!/^gemini-[a-z0-9.-]{1,90}$/.test(model)) return fail("model", 503);
      const fingerprint = createHash("sha256")
        .update(
          JSON.stringify([
            session.userId,
            file,
            contextRepo,
            input.language,
            input.code,
          ]),
        )
        .digest("hex");
      if (inflight.has(fingerprint)) return fail("duplicate", 409);
      if (!allow(session.userId, 12) || !allow("global", 60))
        return fail("limited", 429);
      active = fingerprint;
      inflight.add(active);
      if (request.signal.aborted) return fail("timeout", 408);
      ticket = await meter(session.userId, "file");
      const evidence =
        contextRepo && session.userId
          ? await retrieve(
              session.userId,
              contextRepo,
              file + "\n" + input.code,
              [],
              undefined,
              file,
              request.signal,
            )
          : undefined;
      if (request.signal.aborted) return fail("timeout", 408);
      const result = await geminiEngine(key, model, evidence).review(
        input,
        request.signal,
      );
      if (request.signal.aborted) return fail("timeout", 408);
      const saved = await session
        .save({ ...input, file, model, ...result }, evidence, ticket?.id)
        .catch(() => null);
      if (!saved) return fail("storage", 503);
      completed = true;
      return Response.json(
        {
          ...result,
          ...(evidence ? { contextStatus: evidence.status } : {}),
          source: "gemini",
          model,
          id: saved.id,
          created: Date.parse(saved.created_at),
        },
        { headers },
      );
    } catch (error) {
      if (error instanceof UsageError)
        return fail(
          error.status === 429 ? "monthly_quota" : "metering",
          error.status,
        );
      if (error instanceof ReviewFailure) return fail(error.code, error.status);
      return fail("upstream", 502);
    } finally {
      if (active) inflight.delete(active);
      // Metered persistence consumes the ticket in the same transaction.
      if (ticket && !(completed && ticket.id))
        await ticket
          .finish(completed)
          .catch(() => console.error("File review usage finalization failed"));
    }
  }

  return { GET, POST };
}
