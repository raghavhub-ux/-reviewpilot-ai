import { localRequest, rollingLimit, rawBody } from "./http";
import "server-only";
import { z } from "zod";
import {
  languageFor,
  unavailable,
  type Directory,
  type RepoPage,
} from "@/lib/github";
import { requestSchema } from "@/lib/review-schema";
import type { Snippet } from "@/lib/models";

const repo = z
  .string()
  .max(140)
  .regex(/^[\w-]+\/(?!\.{1,2}$)[\w.-]+$/);
const path = z
  .string()
  .max(1024)
  .refine(
    (value) =>
      value.isWellFormed() &&
      (!value ||
        value
          .split("/")
          .every(
            (p) => p && p !== "." && p !== ".." && !/[\p{Cc}\\]/u.test(p),
          )),
  );
const query = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("repos"),
    page: z.number().int().min(1).max(1000),
  }),
  z.strictObject({ action: z.literal("directory"), repo, path }),
  z.strictObject({
    action: z.literal("file"),
    repo,
    path: path.min(1),
    sha: z.string().regex(/^[0-9a-f]{40}$/),
  }),
]);

export type Connection =
  { token: string; githubId: string } | "signed-out" | "connect";
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
function respond(body: unknown, status = 200) {
  return Response.json(body, { status, headers });
}
function fail(error: string, status = 400) {
  return respond({ error }, status);
}
const repository = z.object({
  full_name: repo,
  default_branch: z.string(),
  private: z.boolean(),
  language: z.string().nullable(),
});
const item = z.object({
  name: z.string(),
  type: z.string(),
  sha: z.string(),
  size: z.number(),
  submodule_git_url: z.string().nullish(),
});

const allow = rollingLimit();
export function githubHandler(
  connection: () => Promise<Connection>,
  transport: typeof fetch = fetch,
) {
  return async function POST(request: Request) {
    if (!localRequest(request)) return fail("Request blocked.", 403);
    if (
      request.headers.get("content-type")?.split(";")[0] !==
        "application/json" ||
      Number(request.headers.get("content-length")) > 8192
    )
      return fail("Invalid request.", 400);
    const bytes = await rawBody(request, 8192);
    if (!bytes) return fail("Missing or oversized request.", 413);
    let data;
    try {
      data = JSON.parse(bytes.toString("utf8"));
    } catch {
      return fail("Invalid JSON.");
    }
    const parsed = query.safeParse(data);
    if (!parsed.success) return fail("Invalid repository, path or page.");
    const input = parsed.data;
    try {
      const session = await connection();
      if (session === "signed-out")
        return fail("Sign in to ReviewPilot again.", 401);
      if (session === "connect") return fail("connect", 409);
      if (!allow(session.githubId, 60))
        return fail("GitHub request limit reached. Retry in a minute.", 429);
      const { token } = session;
      const signal = AbortSignal.any([
        request.signal,
        AbortSignal.timeout(15000),
      ]);
      async function get(endpoint: string) {
        const response = await transport("https://api.github.com" + endpoint, {
          headers: {
            Authorization: "Bearer " + token,
            Accept: "application/vnd.github+json",
            "User-Agent": "ReviewPilot-AI",
          },
          cache: "no-store",
          redirect: "error",
          signal,
        });
        if (response.status === 401) throw fail("connect", 409);
        if (
          response.status === 429 ||
          (response.status === 403 &&
            (response.headers.get("x-ratelimit-remaining") === "0" ||
              response.headers.has("retry-after")))
        )
          throw fail("GitHub rate limit reached. Try again later.", 429);
        if (response.status === 403 || response.status === 404)
          throw fail(
            "Check repository access and read permission for Contents. The path may also have moved.",
            response.status,
          );
        if (response.status === 409)
          throw fail("This repository has no commits yet.", 422);
        if (!response.ok)
          throw fail("GitHub could not complete the request. Try again.", 502);
        return {
          value: await response.json(),
          more: response.headers.get("link")?.includes('rel="next"') ?? false,
        };
      }
      // Supabase verifies the account. Also verify that the provider credential belongs to its GitHub identity.
      const { value: user } = await get("/user");
      if (String(user.id) !== session.githubId) return fail("connect", 409);
      if (input.action === "repos") {
        const { value, more } = await get(
          "/user/repos?sort=updated&per_page=50&page=" + input.page,
        );
        const repos = repository
          .array()
          .parse(value)
          .map((r) => ({
            name: r.full_name,
            branch: r.default_branch,
            private: r.private,
            language: r.language,
          }));
        return respond({ login: user.login, repos, more } satisfies RepoPage);
      }
      if (input.action === "file") {
        const reason = unavailable(input.repo, input.path, 1);
        if (reason) return fail(reason, 422);
      }
      const endpoint =
        "/repos/" +
        input.repo +
        "/contents" +
        (input.path
          ? "/" + input.path.split("/").map(encodeURIComponent).join("/")
          : "");
      const { value } = await get(endpoint);
      if (input.action === "directory") {
        if (!Array.isArray(value))
          return fail("This path is no longer a folder.", 422);
        const entries = item
          .array()
          .parse(value)
          .filter(
            (e) =>
              (e.type === "dir" || e.type === "file") && !e.submodule_git_url,
          )
          .map((e) => ({
            name: e.name,
            folder: e.type === "dir",
            size: e.size,
            sha: e.sha,
          }))
          .sort(
            (a, b) =>
              Number(b.folder) - Number(a.folder) ||
              a.name.localeCompare(b.name),
          );
        return respond({
          entries,
          limited: value.length >= 1000,
        } satisfies Directory);
      }
      if (
        value.type !== "file" ||
        value.sha !== input.sha ||
        value.path !== input.path ||
        value.submodule_git_url
      )
        return fail(
          "This file changed. Refresh the folder and choose it again.",
          409,
        );
      if (
        value.encoding !== "base64" ||
        typeof value.content !== "string" ||
        value.size > 200000
      )
        return fail("Select a smaller text file.", 422);
      let code: string;
      try {
        code = new TextDecoder("utf-8", { fatal: true }).decode(
          Buffer.from(value.content, "base64"),
        );
      } catch {
        return fail("Choose a UTF-8 text file.", 422);
      }
      const source = requestSchema.safeParse({
        language: languageFor(input.path),
        file: input.path,
        code,
      });
      if (
        !source.success ||
        source.data.file !== input.path ||
        code.startsWith("version https://git-lfs.github.com/spec/")
      )
        return fail(
          "Choose a non-empty UTF-8 source file up to 50,000 characters and 2,000 lines. Git LFS pointers are unsupported.",
          422,
        );
      return respond({ ...source.data, repo: input.repo } satisfies Snippet);
    } catch (error) {
      if (error instanceof Response) return error;
      return fail("Could not reach GitHub. Refresh and try again.", 502);
    }
  };
}
