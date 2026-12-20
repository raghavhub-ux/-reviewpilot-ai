import "server-only";
import { z } from "zod";
const integer = (fallback: number, min: number, max: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback);
const config = z.object({
  RAG_ENABLED: z.literal("true"),
  GEMINI_API_KEY: z.string().trim().min(1),
  PINECONE_API_KEY: z.string().trim().min(1),
  PINECONE_INDEX_NAME: z.string().regex(/^[a-z0-9][a-z0-9-]{0,44}$/),
  GEMINI_EMBEDDING_MODEL: z
    .literal("gemini-embedding-2")
    .default("gemini-embedding-2"),
  EMBEDDING_DIMENSION: integer(768, 128, 3072),
  RAG_BATCH_SIZE: integer(8, 1, 16),
  RAG_MAX_FILES: integer(100, 1, 500),
  RAG_MAX_BYTES: integer(1000000, 1000, 5000000),
  RAG_MAX_FILE_BYTES: integer(32000, 256, 64000),
  RAG_MAX_CALLS: integer(1200, 5, 10000),
  RAG_MAX_EMBEDDINGS: integer(500, 1, 3000),
  RAG_OVERLAP: integer(4, 0, 10),
  RAG_TOP_K: integer(5, 1, 10),
  RAG_THRESHOLD: z.coerce.number().min(0).max(1).default(0.55),
  RAG_CONTEXT_BYTES: integer(12000, 512, 30000),
});
export function settings(env: NodeJS.ProcessEnv = process.env) {
  const result = config.safeParse(env);
  if (!result.success) return null;
  const c = result.data;
  return {
    ...c,
    version: [
      c.GEMINI_EMBEDDING_MODEL,
      c.EMBEDDING_DIMENSION,
      "code-v1",
      c.RAG_OVERLAP,
    ].join(":"),
  };
}
export type Config = NonNullable<ReturnType<typeof settings>>;
export class RagError extends Error {}
export type Charge = (units?: number) => Promise<void>;
export const free: Charge = async () => {};
export async function retry<T>(
  fn: () => Promise<T>,
  wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const status = Number((e as { status?: number })?.status);
      if (
        i >= 2 ||
        !(
          status === 429 ||
          status >= 500 ||
          status === 408 ||
          e instanceof TypeError ||
          (e instanceof Error &&
            /RateLimit|TooManyRequests|Connection|Timeout|InternalServer|ServiceUnavailable/.test(
              e.name,
            ))
        )
      )
        throw e;
      await wait(250 * 2 ** i + Math.random() * 100);
    }
  }
}
