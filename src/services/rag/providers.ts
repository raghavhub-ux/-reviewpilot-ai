import "server-only";
import { Pinecone } from "@pinecone-database/pinecone";
import { GoogleGenAI } from "@google/genai";
import { hash, type Chunk } from "./chunks";
import { free, RagError, retry, type Charge, type Config } from "./config";

export type Scope = {
  user_id: string;
  repo_id: number;
  id: string;
  commit_sha: string;
  model_version: string;
};
export function namespace(scope: Pick<Scope, "user_id" | "repo_id" | "id">) {
  return "rp-" + hash(JSON.stringify([scope.user_id, scope.repo_id, scope.id]));
}
function tags(s: Scope) {
  return {
    tenant: hash(s.user_id),
    repo: String(s.repo_id),
    generation: s.id,
    commit: s.commit_sha,
    version: s.model_version,
  };
}
export function vector(values: number[] | undefined, dim: number) {
  if (
    !values ||
    values.length !== dim ||
    !values.every(Number.isFinite) ||
    !values.some((x) => x !== 0)
  )
    throw new RagError(
      "Invalid vector. Check the embedding model and dimension.",
    );
  return values;
}
export async function embed(
  c: Config,
  texts: string[],
  charge: Charge = free,
  signal?: AbortSignal,
) {
  const ai = new GoogleGenAI({
    apiKey: c.GEMINI_API_KEY,
    vertexai: false,
    httpOptions: { retryOptions: { attempts: 1 } },
  });
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += c.RAG_BATCH_SIZE) {
    const batch = texts.slice(i, i + c.RAG_BATCH_SIZE);
    // Independent Content objects avoid pooling several texts into one multimodal embedding.
    if (batch.some((t) => !t.trim() || Buffer.byteLength(t) > 6000))
      throw new RagError("Embedding input exceeds the safe byte limit.");
    const response = await retry(async () => {
      await charge(batch.length);
      return ai.models.embedContent({
        model: c.GEMINI_EMBEDDING_MODEL,
        contents: batch.map((text) => ({ role: "user", parts: [{ text }] })),
        config: {
          outputDimensionality: c.EMBEDDING_DIMENSION,
          abortSignal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(10000)])
            : AbortSignal.timeout(10000),
        },
      });
    });
    if (response.embeddings?.length !== batch.length)
      throw new RagError("Unexpected embedding count. Check the model.");
    out.push(
      ...response.embeddings.map((e) =>
        vector(e.values, c.EMBEDDING_DIMENSION),
      ),
    );
  }
  return out;
}

export function pinecone(
  c: Config,
  charge: Charge = free,
  signal?: AbortSignal,
) {
  const pc = new Pinecone({
    apiKey: c.PINECONE_API_KEY,
    maxRetries: 0,
    fetchApi: async (url, init) => {
      await charge();
      return fetch(url, {
        ...init,
        redirect: "error",
        cache: "no-store",
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(10000)])
          : AbortSignal.timeout(10000),
      });
    },
  });
  const describe = () => retry(() => pc.describeIndex(c.PINECONE_INDEX_NAME));
  return {
    async clear(scope: Pick<Scope, "user_id" | "repo_id" | "id">) {
      const index = await describe();
      const scoped = pc.index({ host: index.host }).namespace(namespace(scope));
      try {
        await retry(() => scoped.deleteAll());
      } catch (e) {
        if (!(e instanceof Error && e.name === "PineconeNotFoundError"))
          throw e;
      }
    },
    async open() {
      const model = await describe();
      const field = model.schema?.fields?._values;
      if (
        !model.status?.ready ||
        !field ||
        !("type" in field) ||
        field.type !== "dense_vector" ||
        field.dimension !== c.EMBEDDING_DIMENSION ||
        field.metric !== "cosine"
      )
        throw new RagError(
          "Use a ready dense cosine index with matching dimensions and external embeddings.",
        );
      const index = pc.index({ host: model.host });
      const at = (s: Scope) => index.namespace(namespace(s));
      return {
        async counts() {
          const stats = await retry(() => index.describeIndexStats());
          return stats.namespaces ?? {};
        },
        async write(s: Scope, chunks: Chunk[], values: number[][]) {
          if (!chunks.length || chunks.length !== values.length) throw Error();
          const records = chunks.map(
            ({ id, language, path, start, end, hash }, i) => ({
              id,
              values: vector(values[i], c.EMBEDDING_DIMENSION),
              metadata: { ...tags(s), language, path, start, end, hash },
            }),
          );
          // JSON-encoded vectors can be over 60 KB apiece at 3072 dimensions.
          for (let i = 0; i < records.length; i += 16)
            await retry(() =>
              at(s).upsert({ records: records.slice(i, i + 16) }),
            );
        },
        async read(s: Scope, ids: string[]) {
          const response = await retry(() => at(s).fetch({ ids }));
          return ids.map((id) =>
            vector(response.records[id]?.values, c.EMBEDDING_DIMENSION),
          );
        },
        async search(s: Scope, values: number[]) {
          const filter = Object.fromEntries(
            Object.entries(tags(s)).map(([key, v]) => [key, { $eq: v }]),
          );
          const result = await retry(() =>
            at(s).query({
              vector: vector(values, c.EMBEDDING_DIMENSION),
              topK: c.RAG_TOP_K * 4,
              filter,
              includeMetadata: true,
              includeValues: false,
            }),
          );
          return result.matches
            .filter((m) =>
              Object.entries(tags(s)).every(
                ([key, v]) => m.metadata?.[key] === v,
              ),
            )
            .map((m) => ({
              id: m.id,
              path: String(m.metadata?.path),
              score: m.score ?? -1,
            }));
        },
      };
    },
  };
}
