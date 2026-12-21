import "server-only";
import { createSign } from "node:crypto";
import type { Repository, Pull, Change } from "@/lib/pulls";
import { safePath, sensitive } from "./patch";
export class Problem extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
export type Installation = Repository & {
  rag_pr_enabled?: boolean;
  owner_id: number;
  installation_id: number;
  user_id: string;
};
export type Client = <T>(path: string, body?: unknown) => Promise<T>;
export const denied = () =>
  new Problem(
    "Check GitHub sign-in, personal repository ownership and App installation.",
    403,
  );

function jwt() {
  const key = process.env.GITHUB_APP_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    iss = process.env.GITHUB_APP_ID;
  if (!key || !iss) throw new Problem("Configure the GitHub App first.", 503);
  const encode = (v: unknown) =>
    Buffer.from(JSON.stringify(v)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const payload =
    encode({ alg: "RS256", typ: "JWT" }) +
    "." +
    encode({ iat: now - 60, exp: now + 540, iss });
  return (
    payload +
    "." +
    createSign("RSA-SHA256").update(payload).sign(key, "base64url")
  );
}
function client(token: string, prefix = ""): Client {
  return async (path, body) => {
    const res = await fetch("https://api.github.com" + prefix + path, {
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "User-Agent": "ReviewPilot-AI",
      },
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    if (
      res.status === 429 ||
      (res.headers.get("x-ratelimit-remaining") === "0" && !res.ok)
    )
      throw new Problem("GitHub rate limit reached. Retry later.", 429);
    if ([401, 403, 404].includes(res.status)) throw denied();
    if (!res.ok)
      throw new Problem(
        "GitHub could not complete this request.",
        res.status === 422 ? 422 : 502,
      );
    return res.json();
  };
}
export async function connect(
  full_name: string,
  owner: number,
  app: Client = client(jwt()),
) {
  if (!/^[\w-]+\/[\w.-]+$/.test(full_name) || /\/\.{1,2}$/.test(full_name))
    throw denied();
  const installation = await app<{
    id: number;
    target_type: string;
    target_id: number;
    suspended_at: string | null;
  }>("/repos/" + full_name + "/installation");
  if (
    !owner ||
    installation.target_type !== "User" ||
    installation.target_id !== owner ||
    installation.suspended_at
  )
    throw denied();
  const { token } = await app<{ token: string }>(
    "/app/installations/" + installation.id + "/access_tokens",
    {
      repositories: [full_name.split("/")[1]],
      permissions: { contents: "read", pull_requests: "read" },
    },
  );
  const repo = await client(token)<{
    id: number;
    full_name: string;
    owner: { id: number };
  }>("/repos/" + full_name);
  if (repo.owner.id !== owner) throw denied();
  return {
    id: repo.id,
    full_name: repo.full_name,
    owner_id: owner,
    installation_id: installation.id,
  };
}
// A repository transfer or a new installation must not silently grant access.
export async function access(repo: Installation, write = false) {
  const app = client(jwt());
  const { token } = await app<{ token: string }>(
    "/app/installations/" + repo.installation_id + "/access_tokens",
    {
      repository_ids: [repo.id],
      permissions: {
        contents: "read",
        pull_requests: write ? "write" : "read",
      },
    },
  );
  const api = client(token);
  const current = await api<{ id: number; owner: { id: number } }>(
    "/repos/" + repo.full_name,
  );
  if (current.id !== repo.id || current.owner.id !== repo.owner_id)
    throw denied();
  return { api, git: client(token, "/repos/" + repo.full_name) };
}

type GitPull = {
  number: number;
  title: string;
  body: string | null;
  state: string;
  merged: boolean;
  draft: boolean;
  user: { login: string; avatar_url: string } | null;
  head: { ref: string; sha: string };
  base: { ref: string; sha: string };
  created_at: string;
  updated_at: string;
  changed_files: number;
  additions: number;
  deletions: number;
};
export async function getPull(git: Client, n: number): Promise<Pull> {
  const p = await git<GitPull>("/pulls/" + n);
  return {
    number: p.number,
    title: p.title,
    body: p.body ?? "",
    state: p.merged ? "merged" : p.state,
    draft: p.draft,
    author: p.user?.login ?? "Deleted user",
    avatar: p.user?.avatar_url ?? "",
    head: p.head.ref,
    base: p.base.ref,
    sha: p.head.sha,
    base_sha: p.base.sha,
    created: p.created_at,
    updated: p.updated_at,
    files: p.changed_files,
    additions: p.additions,
    deletions: p.deletions,
  };
}
export async function listPulls(
  api: Client,
  git: Client,
  name: string,
  q: string,
  state: string,
  page: number,
) {
  const query = [
    "repo:" + name,
    "is:pr",
    state === "closed"
      ? "is:closed is:unmerged"
      : state === "all"
        ? ""
        : "is:" + state,
    q ? "in:title " + q : "",
  ].join(" ");
  const search = await api<{
    total_count: number;
    items: { number: number }[];
  }>(
    "/search/issues?" +
      new URLSearchParams({
        q: query,
        sort: "updated",
        order: "desc",
        page: String(page),
        per_page: "8",
      }),
  );
  const pulls = await Promise.all(
    search.items.map(async (item) => ({
      ...(await getPull(git, item.number)),
      body: "",
    })),
  );
  return { pulls, total: Math.min(1000, search.total_count) };
}
export function tooLarge(p: Pull) {
  return p.files > 80 || p.additions + p.deletions > 4000;
}
export async function changes(git: Client, p: Pull): Promise<Change[]> {
  if (tooLarge(p))
    throw new Problem(
      "Split this PR into at most 80 files and 4,000 changed lines.",
      413,
    );
  const files = await git<
    {
      filename: string;
      previous_filename?: string;
      patch?: string;
      additions: number;
      deletions: number;
    }[]
  >("/pulls/" + p.number + "/files?per_page=100");
  const now = await getPull(git, p.number);
  if (
    files.length !== p.files ||
    now.sha !== p.sha ||
    now.base_sha !== p.base_sha ||
    now.draft !== p.draft ||
    now.state !== p.state
  )
    throw new Problem("Pull request changed. Refresh before continuing.", 409);
  return files.map((f) => {
    const allowed =
      safePath(f.filename) &&
      (!f.previous_filename || safePath(f.previous_filename));
    const secret =
      sensitive(f.filename) || (!!f.patch && sensitive(f.patch, f.filename));
    const large = f.patch ? f.patch.length > 50000 : f.additions > 0;
    const withheld = !allowed
      ? "path"
      : secret
        ? "sensitive"
        : large
          ? "size"
          : undefined;
    return {
      path: f.filename,
      additions: f.additions,
      deletions: f.deletions,
      // A secret-looking name alone keeps the diff visible to its owner.
      patch:
        allowed && f.patch && !large && !sensitive(f.patch, f.filename)
          ? f.patch
          : "",
      ...(withheld ? { withheld } : {}),
    } satisfies Change;
  });
}
