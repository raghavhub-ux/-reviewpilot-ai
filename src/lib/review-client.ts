import { storedName } from "./github";
import type { Snippet, ReviewResult } from "./models";
import { lineCount, responseSchema } from "./review-schema";
import { messages, type ReviewError } from "./review-errors";

export async function analyze(
  { code, language, file, repo }: Snippet,
  signal: AbortSignal,
  contextRepo?: number,
): Promise<
  | { result: ReviewResult & { id: string; created: number } }
  | { error: ReviewError }
> {
  try {
    const response = await fetch("/api/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        language,
        contextRepo,
        file: storedName({ repo, file }),
      }),
      signal,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      return {
        error:
          typeof payload?.error === "string" &&
          Object.hasOwn(messages, payload.error)
            ? payload.error
            : "upstream",
      };
    }
    const parsed = responseSchema(lineCount(code)).safeParse(payload);
    return parsed.success ? { result: parsed.data } : { error: "malformed" };
  } catch {
    return { error: signal.aborted ? "timeout" : "network" };
  }
}
