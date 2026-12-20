import { test } from "node:test";
import assert from "node:assert/strict";
import { githubHandler, type Connection } from "../../src/services/github";
import { readName, storedName, unavailable } from "../../src/lib/github";
const repo = "a-user/-reviewpilot-ai";
const sha = "a".repeat(40);
const path = "src/test #1.tsx";
const creds = { githubId: "23", token: "fixture-only" };
const file = { action: "file", repo, sha, path };
const body = {
  type: "file",
  path,
  sha,
  encoding: "base64",
  content: Buffer.from("const x = 1").toString("base64"),
};
function send(
  input: unknown,
  reply: Response,
  session: Connection = creds,
  origin = "https://work.test",
) {
  const calls: string[] = [];
  const handler = githubHandler(
    async () => session,
    async (url, options) => {
      assert.equal(options?.redirect, "error");
      assert.equal(
        new Headers(options?.headers).get("authorization"),
        "Bearer fixture-only",
      );
      calls.push(String(url));
      if (String(url).endsWith("/user"))
        return Response.json({ login: "a-user", id: 23 });
      return reply;
    },
  );
  return {
    calls,
    result: handler(
      new Request("https://work.test/api/github", {
        method: "POST",
        headers: { "Content-Type": "application/json", origin },
        body: JSON.stringify(input),
      }),
    ),
  };
}
test("GitHub requires a session, matching identity and safe paths", async () => {
  for (const [user, code] of [
    ["signed-out", 401],
    ["connect", 409],
    [{ ...creds, githubId: "42" }, 409],
  ] as const) {
    const { result, calls } = send(file, Response.json(body), user);
    assert.equal((await result).status, code);
    assert.ok(calls.length <= 1);
  }
  for (const change of [
    { path: "../file.ts" },
    { repo: "user/.." },
    { path: "a//file.ts" },
    { url: "https://other.test" },
    { repo: "a/b?extra" },
  ]) {
    const { calls, result } = send({ ...file, ...change }, Response.json(body));
    assert.equal((await result).status, 400);
    assert.deepEqual(calls, []);
  }
  assert.equal(
    (await send(file, Response.json(body), creds, "https://other.test").result)
      .status,
    403,
  );
});
test("GitHub maps repository pagination and directories without returning tokens or upstream URLs", async () => {
  const { result, calls } = send(
    { action: "repos", page: 2 },
    Response.json(
      [
        {
          full_name: repo,
          private: true,
          default_branch: "main",
          language: null,
          owner: { email: "omit" },
        },
      ],
      { headers: { link: '<next>; rel="next"' } },
    ),
  );
  const response = await result;
  assert.match(response.headers.get("cache-control")!, /no-store/);
  assert.deepEqual(await response.json(), {
    login: "a-user",
    more: true,
    repos: [{ name: repo, private: true, branch: "main", language: null }],
  });
  assert.match(calls[1], /user\/repos.*page=2$/);
  const entries = [
    { name: "a.ts", size: 2, sha, type: "file", download_url: "omit" },
    { name: "src", type: "dir", sha, size: 0 },
    { name: "sub", type: "submodule", sha, size: 0 },
  ];
  const dir = await send(
    { action: "directory", repo, path: "" },
    Response.json(entries),
  ).result;
  assert.deepEqual(await dir.json(), {
    limited: false,
    entries: [
      { name: "src", folder: true, size: 0, sha },
      { name: "a.ts", folder: false, size: 2, sha },
    ],
  });
});
test("GitHub imports a matching UTF-8 file, rejects changed, oversized and binary files, and redacts errors", async () => {
  const { result, calls } = send(file, Response.json(body));
  assert.deepEqual(await (await result).json(), {
    repo,
    file: path,
    code: "const x = 1",
    language: "typescript",
  });
  assert.equal(
    calls[1],
    "https://api.github.com/repos/" + repo + "/contents/src/test%20%231.tsx",
  );
  for (const extra of [
    { sha: "new" },
    { content: "AA==" },
    { content: "/w==" },
    { size: 300000 },
    { content: Buffer.from("a".repeat(50001)).toString("base64") },
  ]) {
    const response = await send(file, Response.json({ ...body, ...extra }))
      .result;
    assert.ok([409, 422].includes(response.status));
  }
  const response = await send(
    file,
    new Response("private", {
      status: 403,
      headers: { "x-ratelimit-remaining": "0" },
    }),
  ).result;
  assert.equal(response.status, 429);
  assert.doesNotMatch(await response.text(), /private|fixture-only/);
  assert.equal(
    (await send(file, new Response("", { status: 401 })).result).status,
    409,
  );
});
test("GitHub and Playground filenames round trip through the existing history format", () => {
  for (const scope of [repo, "Playground"]) {
    const name = { repo: scope, file: path };
    assert.deepEqual(readName(storedName(name)), name);
  }
  assert.ok(unavailable(repo, ".env.js", 1));
  assert.ok(unavailable(repo, "a".repeat(80) + ".py", 10));
});
