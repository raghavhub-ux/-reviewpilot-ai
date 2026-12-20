import { after } from "next/server";
import { z } from "zod";
import { account } from "@/lib/supabase/server";
import { admin, processOne } from "@/services/pr/jobs";
import {
  access,
  browse,
  connect,
  changes,
  denied,
  getPull,
  listPulls,
  Problem,
  tooLarge,
  type Installation,
} from "@/services/pr/github";
import { readBytes } from "@/services/pr/events";
import { context } from "@/services/pr/patch";
import { preview } from "@/services/pr/publish";
import type { Pull, Review } from "@/lib/pulls";
export const maxDuration = 120;
const id = z.int().positive();
const input = z
  .object({
    action: z.enum([
      "repositories",
      "connect",
      "automation",
      "browse",
      "list",
      "detail",
      "analyze",
      "preview",
      "publish",
      "progress",
    ]),
    name: z.string().max(160).optional(),
    repo: id.optional(),
    number: id.optional(),
    enabled: z.boolean().optional(),
    path: z
      .string()
      .max(1024)
      .refine(
        (p) =>
          !p ||
          p.split("/").every((part) => part && part !== "." && part !== ".."),
      )
      .default(""),
    q: z
      .string()
      .max(100)
      .regex(/^[^:\r\n]*$/)
      .default(""),
    state: z.enum(["open", "closed", "merged", "all"]).default("all"),
    page: id.max(125).default(1),
    review: z.uuid().optional(),
    sha: z
      .string()
      .regex(/^[a-f0-9]{40}$/)
      .optional(),
  })
  .strict();
const calls = new Map<string, number[]>();
function limit(user: string) {
  const cutoff = Date.now() - 60000;
  for (const [k, times] of calls)
    if (times[times.length - 1] < cutoff) calls.delete(k);
  const times = (calls.get(user) ?? []).filter((t) => t > cutoff);
  if (times.length >= 60) throw new Problem("Try again in a minute.", 429);
  calls.set(user, [...times, Date.now()]);
}
async function handle(req: Request) {
  if (
    req.headers.get("origin") !==
      new URL(process.env.REVIEWPILOT_URL || req.url).origin ||
    req.headers.get("content-type")?.split(";")[0] !== "application/json"
  )
    throw new Problem("Same-origin JSON required.", 403);
  const session = await account();
  if (!session) throw new Problem("Sign in to continue.", 401);
  const uid = session.user.id;
  limit(uid);
  const body = input.parse(JSON.parse((await readBytes(req, 4096)).toString()));
  const { action, repo, number: n } = body;
  const db = admin();
  const owner = Number(
    session.user.identities?.find((i) => i.provider === "github")?.id,
  );
  if (action === "repositories") {
    const { data } = await db
      .from("github_repositories")
      .select("id,full_name,automatic")
      .eq("user_id", uid)
      .order("full_name")
      .throwOnError();
    return { repos: data, linked: !!owner, slug: process.env.GITHUB_APP_SLUG };
  }
  if (!owner) throw denied();
  if (action === "connect") {
    const record = await connect(body.name ?? "", owner);
    const { data: existing } = await db
      .from("github_repositories")
      .select("user_id")
      .eq("id", record.id)
      .maybeSingle()
      .throwOnError();
    if (existing && existing.user_id !== uid) throw denied();
    if (existing)
      await db
        .from("github_repositories")
        .update(record)
        .eq("id", record.id)
        .eq("user_id", uid)
        .throwOnError();
    else
      await db
        .from("github_repositories")
        .insert({ ...record, user_id: uid })
        .throwOnError();
    return { id: record.id };
  }
  if (!repo) throw denied();
  const { data: record } = await db
    .from("github_repositories")
    .select()
    .eq("user_id", uid)
    .eq("id", repo)
    .maybeSingle<Installation>()
    .throwOnError();
  if (!record || record.owner_id !== owner) throw denied();
  if (action === "automation" && body.enabled === false) {
    await db
      .from("github_repositories")
      .update({ automatic: false })
      .eq("id", repo)
      .eq("user_id", uid)
      .throwOnError();
    return {};
  }
  const jobs = () =>
    db
      .from("review_jobs")
      .select("number,sha,status,message")
      .eq("user_id", uid)
      .eq("repo_id", repo);
  if (action === "progress" && n && body.sha) {
    const { data } = await jobs()
      .eq("number", n)
      .eq("sha", body.sha)
      .maybeSingle()
      .throwOnError();
    return data ?? { status: "unknown" };
  }
  const { api, git } = await access(record, action === "publish");
  if (action === "automation" && body.enabled) {
    await db
      .from("github_repositories")
      .update({ automatic: true })
      .eq("id", repo)
      .eq("user_id", uid)
      .throwOnError();
    return {};
  }
  if (action === "browse") return browse(git, body.path);
  const reviews = () =>
    db
      .from("pr_reviews")
      .select("number,sha,score,base_sha")
      .eq("user_id", uid)
      .eq("repo_id", repo);
  async function annotate(pulls: Pull[]) {
    if (!pulls.length) return;
    const shas = pulls.map((p) => p.sha);
    const [{ data: states }, { data: scores }] = await Promise.all([
      jobs().in("sha", shas).throwOnError(),
      reviews()
        .in("sha", shas)
        .order("created_at", { ascending: false })
        .throwOnError(),
    ]);
    for (const p of pulls) {
      const job = states.find((j) => j.sha === p.sha && j.number === p.number);
      const saved = scores.find(
        (j) =>
          j.sha === p.sha && j.number === p.number && j.base_sha === p.base_sha,
      );
      p.score = saved?.score;
      p.status =
        job?.status === "done" && !saved
          ? "outdated"
          : (job?.status ?? "unreviewed");
      p.message = job?.message;
    }
  }
  if (action === "list") {
    const result = await listPulls(
      api,
      git,
      record.full_name,
      body.q,
      body.state,
      body.page,
    );
    await annotate(result.pulls);
    return result;
  }
  if (!n) throw new Problem("Select a pull request.");
  const pull = await getPull(git, n);
  if (action === "analyze") {
    if (pull.draft || pull.sha !== body.sha || tooLarge(pull))
      throw new Problem("Check PR size, draft state and latest commit.", 409);
    const { data } = await db
      .rpc("enqueue_pr", { r: repo, n, s: pull.sha, t: pull.title })
      .throwOnError();
    if (data)
      after(async () => {
        await processOne(data);
      });
    return { status: "queued" };
  }
  if (action === "detail" && tooLarge(pull))
    return {
      pull,
      changes: [],
      name: record.full_name,
      review: null,
      warning:
        "Limit exceeded. Split the PR into at most 80 files and 4,000 changed lines.",
    };
  const files = await changes(git, pull);
  const { data: review } = await db
    .from("pr_reviews")
    .select(
      "id,score,summary,recommendation,improvements,files,publication,created_at,findings:pr_findings(path,line,title,severity,explanation,suggestion,snippet)",
    )
    .eq("user_id", uid)
    .eq("repo_id", repo)
    .eq("number", n)
    .eq("sha", pull.sha)
    .eq("base_sha", pull.base_sha)
    .order("created_at", { ascending: false })
    .order("position", { referencedTable: "findings" })
    .limit(1)
    .maybeSingle<Review>()
    .throwOnError();
  if (action === "detail") {
    await annotate([pull]);
    return { name: record.full_name, pull, changes: files, review };
  }
  if (
    !review ||
    review.id !== body.review ||
    pull.draft ||
    pull.state !== "open" ||
    review.publication !== "private"
  )
    throw new Problem("Review changed or unavailable. Refresh first.", 409);
  const payload = preview(repo, n, review, context(files));
  if (action === "preview") return payload;
  if (action !== "publish") throw new Problem("Invalid action.");
  const publication = (value: string) =>
    db
      .from("pr_reviews")
      .update({ publication: value })
      .eq("id", review.id)
      .eq("user_id", uid);
  const { data: reserved } = await publication("sending")
    .eq("publication", "private")
    .select("id")
    .maybeSingle()
    .throwOnError();
  if (!reserved) throw new Problem("Already submitted.", 409);
  try {
    await git("/pulls/" + n + "/reviews", {
      ...payload,
      commit_id: pull.sha,
      event: "COMMENT",
    });
  } catch (e) {
    if (e instanceof Problem && e.status < 500)
      await publication("private").throwOnError();
    throw new Problem(
      "Check GitHub before retrying. Publication could not be confirmed.",
      502,
    );
  }
  await publication("published").throwOnError();
  return { published: true };
}
export async function POST(req: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    return Response.json(await handle(req), { headers });
  } catch (e) {
    const error =
      e instanceof Problem
        ? e
        : e instanceof z.ZodError || e instanceof SyntaxError
          ? new Problem("Check your input. Search by title without qualifiers.")
          : new Problem(
              "Request failed. Check GitHub access, server configuration and migration 002.",
              503,
            );
    return Response.json(
      { error: error.message },
      { status: error.status, headers },
    );
  }
}
