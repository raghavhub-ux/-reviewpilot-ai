import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import {
  context,
  safePath,
  sensitive,
  validate,
  withheldNote,
} from "../../src/services/pr/patch";
import { safeText, sourcePath } from "../../src/services/rag/chunks";
import { processOne } from "../../src/services/pr/jobs";

// Synthetic values, assembled so secret scanners ignore this file.
const hex = "0f1e2d3c".repeat(8);

test("unlabelled hex is withheld and labelled digests are kept", () => {
  for (const text of [
    hex,
    'const x = "' + hex + '"',
    "+  seed: 0x" + hex.toUpperCase(),
    'const apiKeyHash = "' + hex + '"',
  ]) {
    assert.equal(sensitive(text), true, text);
    assert.equal(safeText(text, "a.ts"), false, text);
  }
  for (const text of [
    'const sha256 = "' + hex + '"',
    "digest: sha256:" + hex,
    "commit " + "a1".repeat(20),
  ])
    assert.equal(sensitive(text), false, text);
});

test("source expressions are allowed while literals are caught", () => {
  for (const text of [
    "apiKey: key,",
    '{ token: string; id: string } | "signed-out"',
    "const token = await githubGrant(session.user.id);",
    'password = String(form.get("password") ?? ""),',
    "autoRefreshToken: false,",
    'headers: { Authorization: "Bearer " + secret },',
    'const secret = requireSecret("JWT_SECRET")',
    "const secret = process.env.STRIPE_SECRET_KEY?.trim();",
  ])
    assert.equal(sensitive(text, "src/a.ts"), false, text);
  for (const text of [
    'const password = "hunter2hunter2"',
    'token = process.env.T || "fallback-value"',
    'secret: ok ? value : "fallback-value"',
    'password =\n  "hunter2hunter2"',
    "// password: hunter2",
    "# token = abcd1234",
    'const dsn = "host=db password=hunter2"',
  ])
    assert.equal(sensitive(text, "src/a.ts"), true, text);
  // Outside source files an unquoted value stays a secret.
  for (const path of [undefined, "config.yaml", "README.md"])
    assert.equal(sensitive("password: hunter2", path), true);
});

test("path filtering keeps source and excludes secret stores", () => {
  for (const path of [
    "src/app/reset-password/page.tsx",
    "src/lib/password.ts",
    "src/auth/secret-rotation.py",
    "src/generatedReport.ts",
    "src/block.json",
  ]) {
    assert.equal(safePath(path), true, path);
    assert.equal(sourcePath(path), path.endsWith(".json") ? false : true, path);
  }
  for (const path of [
    "secrets.ts",
    "config/prod-secrets.ts",
    "credentials/aws.ts",
    "src/generated/client.ts",
    "a.generated.ts",
    "reset_password.sql",
    "password.txt",
    "package-lock.json",
    "pnpm-lock.yaml",
  ])
    assert.equal(safePath(path), false, path);
});

const change = (path: string, patch: string) => ({
  path,
  patch,
  additions: 1,
  deletions: 0,
});
const finding = {
  path: "src/a.ts",
  line: 1,
  severity: "Low" as const,
  title: "t",
  explanation: "e",
  suggestion: "s",
  snippet: null,
};
const report = {
  score: 60,
  summary: "x".repeat(2000),
  recommendation: "r",
  improvements: [],
  findings: [finding, { ...finding, line: 7 }],
};

test("dropped findings and withheld files are reported within limits", () => {
  const files = context([change("src/a.ts", "@@ -0,0 +1 @@\n+a")]);
  const result = validate(report, files);
  assert.match(result.summary, /^1 finding was omitted/);
  assert.equal(result.summary.length, 2000);
  assert.equal(result.findings.length, 1);
  const note = withheldNote([
    { ...change("@everyone.env", ""), withheld: "path" },
    { ...change("b.ts", ""), withheld: "sensitive" },
  ]);
  assert.match(note, /1 file with possible secrets, 1 file excluded/);
  assert.doesNotMatch(note, /everyone|b\.ts/);
  assert.equal(withheldNote([change("a.ts", "+a")]), "");
});

const sha = "a".repeat(40);
type Options = {
  attempts?: number;
  gemini?: (signal: AbortSignal) => Response;
  save?: () => Response;
  files?: { filename: string; patch: string }[];
  signal?: AbortSignal;
};
// Every service is faked at fetch. Nothing leaves the process.
async function run(t: TestContext, options: Options = {}) {
  const uid = crypto.randomUUID();
  const before = { ...process.env };
  t.after(() => {
    process.env = before;
  });
  Object.assign(process.env, {
    GITHUB_APP_ID: "42",
    GITHUB_APP_PRIVATE_KEY: generateKeyPairSync("rsa", { modulusLength: 2048 })
      .privateKey.export({ type: "pkcs8", format: "pem" })
      .toString(),
    SUPABASE_SERVICE_ROLE_KEY: "test-only",
    NEXT_PUBLIC_SUPABASE_URL: "https://db.example.org",
    GEMINI_API_KEY: "test-only",
    BILLING_ENABLED: "false",
  });
  const files = options.files ?? [
    { filename: "src/a.ts", patch: "@@ -0,0 +1 @@\n+a" },
  ];
  const seen = {
    claims: 0,
    gemini: 0,
    saves: 0,
    saved: undefined as { p: { summary: string } } | undefined,
    marked: undefined as { status: string; message: string } | undefined,
  };
  t.mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init);
      const path = new URL(req.url).pathname;
      const json = (value: unknown) => Response.json(value);
      if (path.endsWith("/rpc/claim_pr")) {
        seen.claims++;
        return json([
          {
            id: crypto.randomUUID(),
            lease: crypto.randomUUID(),
            repo_id: 5,
            user_id: uid,
            attempts: options.attempts ?? 1,
            manual: false,
            sha,
            number: 7,
          },
        ]);
      }
      if (path.endsWith("/github_repositories"))
        return json({
          id: 5,
          owner_id: 8,
          installation_id: 3,
          automatic: true,
          full_name: "demo/project",
        });
      if (path.includes("/admin/users/"))
        return json({ id: uid, identities: [{ provider: "github", id: "8" }] });
      if (path.endsWith("/access_tokens")) return json({ token: "fixture" });
      if (path === "/repos/demo/project")
        return json({ id: 5, owner: { id: 8 } });
      if (path.endsWith("/pulls/7"))
        return json({
          number: 7,
          state: "open",
          draft: false,
          head: { sha },
          base: { sha },
          changed_files: files.length,
          additions: files.length,
          deletions: 0,
        });
      if (path.endsWith("/pulls/7/files"))
        return json(files.map((f) => ({ ...f, additions: 1, deletions: 0 })));
      if (path.includes("generateContent")) {
        seen.gemini++;
        if (options.gemini) return options.gemini(req.signal);
        const text = JSON.stringify({ ...report, findings: [finding] });
        return json({
          candidates: [
            { finishReason: "STOP", content: { parts: [{ text }] } },
          ],
        });
      }
      if (path.endsWith("/rpc/finish_pr")) {
        seen.saves++;
        seen.saved = await req.json();
        return options.save?.() ?? json("review-id");
      }
      if (path.endsWith("/review_jobs")) {
        seen.marked = await req.json();
        return json([]);
      }
      throw Error("Unexpected service request");
    },
  );
  await processOne("job", options.signal);
  return seen;
}

test("an already cancelled worker claims nothing", async (t) => {
  const seen = await run(t, { signal: AbortSignal.abort() });
  assert.equal(seen.claims, 0);
});

for (const [attempts, status] of [
  [1, "queued"],
  [3, "failed"],
] as const)
  test("cancel during generation, attempt " + attempts, async (t) => {
    const controller = new AbortController();
    const seen = await run(t, {
      attempts,
      signal: controller.signal,
      gemini: () => {
        controller.abort();
        throw new DOMException("Aborted", "AbortError");
      },
    });
    assert.equal(seen.gemini, 1);
    assert.equal(seen.saves, 0);
    assert.equal(seen.marked?.status, status);
    assert.match(seen.marked!.message, /interrupted/);
  });

for (const [name, attempts, gemini, status] of [
  ["first bad output", 1, () => new Response("<html>"), "queued"],
  ["second bad output", 2, () => new Response("<html>"), "failed"],
  ["second outage", 2, () => new Response("{}", { status: 500 }), "queued"],
  ["third outage", 3, () => new Response("{}", { status: 500 }), "failed"],
] as const)
  test("retry limit: " + name, async (t) => {
    t.mock.method(console, "warn", () => {});
    const seen = await run(t, { attempts, gemini });
    assert.equal(seen.marked?.status, status);
    assert.equal(seen.gemini, 1);
  });

test("a failed save is retried without generating again", async (t) => {
  let calls = 0;
  const seen = await run(t, {
    save: () =>
      ++calls === 1
        ? Response.json({ message: "down" }, { status: 400 })
        : Response.json("review-id"),
  });
  assert.deepEqual([seen.gemini, seen.saves, seen.marked], [1, 2, undefined]);
});

test("a save that keeps failing does not buy a second review", async (t) => {
  const seen = await run(t, {
    save: () => Response.json({ message: "down" }, { status: 400 }),
  });
  assert.deepEqual([seen.gemini, seen.saves], [1, 2]);
  assert.equal(seen.marked?.status, "failed");
  assert.match(seen.marked!.message, /could not be saved/);
});

const secretFile = {
  filename: "src/b.ts",
  patch: '@@ -0,0 +1 @@\n+const password = "synthetic-value"',
};

test("the saved summary names withheld files by count", async (t) => {
  const seen = await run(t, {
    files: [{ filename: "src/a.ts", patch: "@@ -0,0 +1 @@\n+a" }, secretFile],
  });
  assert.match(seen.saved!.p.summary, /1 file with possible secrets/);
});

test("a fully withheld PR explains why and calls no model", async (t) => {
  const seen = await run(t, { files: [secretFile] });
  assert.equal(seen.gemini, 0);
  assert.equal(seen.marked?.status, "failed");
  assert.match(seen.marked!.message, /possible secrets/);
});
