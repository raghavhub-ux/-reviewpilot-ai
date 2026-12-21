import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import type { start } from "./stack";

// Stateful provider fixtures. Supabase Auth, storage and RPCs use real HTTP.
export function providers(stack: Awaited<ReturnType<typeof start>>) {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  Object.assign(process.env, {
    RAG_ENABLED: "true",
    GEMINI_API_KEY: "fixture",
    PINECONE_API_KEY: "fixture",
    PINECONE_INDEX_NAME: "example",
    EMBEDDING_DIMENSION: "128",
    GITHUB_APP_ID: "4",
    GITHUB_APP_PRIVATE_KEY: privateKey
      .export({ type: "pkcs8", format: "pem" })
      .toString(),
  });
  const values = Array.from({ length: 128 }, (_, i) => i / 128);
  type Vector = {
    id: string;
    metadata: Record<string, string>;
    values: number[];
  };
  const namespaces = new Map<string, Vector[]>();
  const files = new Map([
    ["src/add.ts", "export function add(a:number,b:number){ return a+b }"],
    ["src/old.ts", "export const oldName = 1;"],
  ]);
  const state = { sha: "a".repeat(40), namespaces, files, embeddings: 0 };
  async function transport(input: RequestInfo | URL, init?: RequestInit) {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin === stack.rest) return stack.localFetch(input, init);
    const path = url.pathname;
    const json = Response.json;
    if (path.endsWith("/access_tokens")) return json({ token: "local" });
    if (path.endsWith("/test/project"))
      return json({ id: 1, owner: { id: 22 } });
    if (path.endsWith("/commits"))
      return json([{ sha: state.sha, commit: { tree: { sha: state.sha } } }]);
    const tree = Array.from(files, ([path, text], i) => ({
      type: "blob",
      mode: "100644",
      path,
      sha: String(i + 1).repeat(40),
      size: Buffer.byteLength(text),
    }));
    if (path.includes("/git/trees/")) return json({ tree, truncated: false });
    if (path.includes("/git/blobs/")) {
      const item = tree.find((entry) => path.endsWith(entry.sha))!;
      return json({
        sha: item.sha,
        encoding: "base64",
        content: Buffer.from(files.get(item.path)!).toString("base64"),
      });
    }
    if (path.endsWith("/indexes/example"))
      return json({
        name: "example",
        host: "test.svc.pinecone.io",
        schema: {
          fields: {
            _values: { type: "dense_vector", dimension: 128, metric: "cosine" },
          },
        },
        status: { ready: true, state: "Ready" },
        spec: { serverless: { cloud: "aws", region: "us-east-1" } },
      });
    if (path.endsWith(":batchEmbedContents")) {
      state.embeddings++;
      return json({ embeddings: [{ values }] });
    }
    if (path.endsWith("/describe_index_stats")) {
      return json({
        namespaces: Object.fromEntries(
          Array.from(namespaces, ([name, v]) => [
            name,
            { vectorCount: v.length },
          ]),
        ),
      });
    }
    if (path.endsWith("/fetch")) {
      const namespace = url.searchParams.get("namespace")!;
      return json({
        namespace,
        vectors: Object.fromEntries(
          namespaces.get(namespace)!.map((v) => [v.id, v]),
        ),
      });
    }
    const body = await new Request(input, init).json();
    if (path.endsWith(":generateContent")) {
      assert.doesNotMatch(
        JSON.stringify(body),
        /test\/project|main.py|Incorrect operator/,
      );
      const text = JSON.stringify({
        observation: "Two reviews.",
        action: "Check operators.",
        measure: "Count repeated findings.",
      });
      return json({
        candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }],
      });
    }
    const namespace = body.namespace;
    if (path.endsWith("/upsert")) {
      namespaces.set(namespace, [
        ...(namespaces.get(namespace) ?? []),
        ...body.vectors,
      ]);
      return json({ upsertedCount: body.vectors.length });
    }
    if (path.endsWith("/query"))
      return json({
        namespace,
        matches: namespaces
          .get(namespace)!
          .map(({ id, metadata }) => ({ id, metadata, score: 0.9 })),
      });
    if (path.endsWith("/delete") && body.deleteAll) {
      namespaces.delete(namespace);
      return json({});
    }
    throw Error("Unexpected provider endpoint: " + path);
  }
  return { state, transport };
}
