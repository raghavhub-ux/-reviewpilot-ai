import "server-only";
import { timingSafeEqual } from "node:crypto";

export function reply(payload: unknown, status = 200) {
  return Response.json(payload, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      ...(status === 429 ? { "Retry-After": "60" } : {}),
    },
  });
}

// Match the configured app origin exactly. Non-browser clients may omit
// both headers when an endpoint already requires JSON or a custom header.
export function localRequest(request: Request, requireOrigin = false) {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  if (site && site !== "same-origin" && site !== "none") return false;
  if (!origin) return !requireOrigin && (!site || site === "same-origin");
  try {
    return (
      origin ===
      new URL(process.env.REVIEWPILOT_URL?.trim() || request.url).origin
    );
  } catch {
    return false;
  }
}

export function workerAuthorized(request: Request, secret?: string) {
  if (!secret?.trim()) return false;
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + secret);
  return (
    supplied.length === expected.length && timingSafeEqual(supplied, expected)
  );
}

// No body is trusted based on Content-Length alone. A stalled upload is cancelled.
export async function rawBody(request: Request, max: number) {
  if (!request.body || Number(request.headers.get("content-length")) > max)
    return null;
  const reader = request.body.getReader();
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15000)]);
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) return signal.aborted ? null : Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > max) {
        cancel();
        return null;
      }
      chunks.push(value);
    }
    return null;
  } catch {
    return null;
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

// Process-local burst limits complement the shared Postgres credit budget.
export function rollingLimit(maxKeys = 10000) {
  const calls = new Map<string, number[]>();
  let cleanup = 0;
  return (key: string, limit: number) => {
    const now = Date.now(),
      cutoff = now - 60000;
    if (now >= cleanup) {
      for (const [k, t] of calls)
        if (t[t.length - 1] <= cutoff) calls.delete(k);
      cleanup = now + 10000;
    }
    if (!calls.has(key) && calls.size >= maxKeys) return false;
    const recent = (calls.get(key) ?? []).filter((t) => t > cutoff);
    if (recent.length >= limit) return false;
    recent.push(now);
    calls.set(key, recent);
    return true;
  };
}
