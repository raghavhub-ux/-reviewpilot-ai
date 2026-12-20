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
  if (Number(request.headers.get("content-length")) > maxBytes)
    throw new ReviewFailure("too_large", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new ReviewFailure("invalid", 400);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0,
    body = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new ReviewFailure("too_large", 413);
      }
      body += decoder.decode(value, { stream: true });
    }
    const json = JSON.parse(body + decoder.decode());
    if (typeof json?.code === "string" && exceedsLimit(json.code))
      throw new ReviewFailure("too_large", 413);
    return requestSchema
      .extend({ contextRepo: z.int().positive().optional() })
      .parse(json);
  } catch (error) {
    if (error instanceof ReviewFailure) throw error;
    throw new ReviewFailure("invalid", 400);
  } finally {
    reader.releaseLock();
  }
}

// Shared process budget until a distributed limiter is available.
const starts: number[] = [];
function reserve() {
  const now = Date.now();
  while (starts.length && starts[0] <= now - 60000) starts.shift();
  if (starts.length >= 12) return false;
  starts.push(now);
  return true;
}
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
    if (!(await authorize())) return fail("unauthorized", 401);
    return Response.json(
      { available: Boolean(process.env.GEMINI_API_KEY?.trim()) },
      { headers },
    );
  }
  async function POST(request: Request) {
    let ticket: UsageTicket | undefined;
    let completed = false;
    try {
      const origin = request.headers.get("origin");
      const host = request.headers.get("host") ?? new URL(request.url).host;
      if (
        request.headers.get("sec-fetch-site") === "cross-site" ||
        (origin && origin !== "https://" + host && origin !== "http://" + host)
      )
        return fail("forbidden", 403);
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
      if (!reserve()) return fail("limited", 429);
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
            )
          : undefined;
      const result = await geminiEngine(key, model, evidence).review(
        input,
        request.signal,
      );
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
      // Metered persistence consumes the ticket in the same transaction.
      if (ticket && !(completed && ticket.id))
        await ticket
          .finish(completed)
          .catch(() => console.error("File review usage finalization failed"));
    }
  }

  return { GET, POST };
}
