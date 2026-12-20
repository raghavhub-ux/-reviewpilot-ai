import { test } from "node:test";
import { strict as assert } from "node:assert";
import { createServer } from "node:http";
import { spawn } from "node:child_process";

test("RAG runner authenticates, fails closed on redirects and keeps secrets out of logs", async (t) => {
  const secret = crypto.randomUUID();
  const calls: string[] = [];
  const server = createServer((req, res) => {
    calls.push([req.method, req.url, req.headers.authorization].join(" "));
    if (calls.length === 1) res.writeHead(204).end();
    else res.writeHead(307, { location: "/unexpected" }).end(secret);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = "http://127.0.0.1:" + address.port;
  async function run(url: string, key = secret) {
    const child = spawn(
      process.execPath,
      ["scripts/rag-worker.mjs", "--once"],
      {
        env: { NODE_ENV: "test", REVIEWPILOT_URL: url, RAG_WORKER_SECRET: key },
        timeout: 10000,
      },
    );
    let output = "";
    for (const stream of [child.stdout, child.stderr])
      stream.on("data", (part) => {
        output += part;
      });
    const status = await new Promise<number | null>((resolve, reject) =>
      child.on("error", reject).on("close", resolve),
    );
    assert.ok(!output.includes(secret));
    return status;
  }
  assert.equal(await run(origin), 0);
  assert.equal(await run(origin), 1);
  assert.equal(await run(origin, ""), 1);
  assert.equal(await run("http://example.org"), 1);
  assert.equal(await run(origin + "/other"), 1);
  assert.deepEqual(
    calls,
    Array(2).fill("POST /api/rag/worker Bearer " + secret),
  );
});
