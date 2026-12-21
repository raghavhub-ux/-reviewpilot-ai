import "server-only";
import { admin } from "@/lib/supabase/admin";
export { admin };
import { retrieve, persist, buildQuery } from "../rag/retrieve";
import { defaultModel, reviewChanges, ReviewFailure } from "../gemini";
import type { ReviewError } from "@/lib/review-errors";
import { access, changes, getPull, Problem, type Installation } from "./github";
import { context, withheldNote, withNote } from "./patch";
import { reserveUsage, UsageError, type UsageTicket } from "../billing/usage";

const failures: Partial<Record<ReviewError, string>> = {
  limited: "Gemini quota or rate limit reached. Try again later.",
  timeout: "Gemini timed out. Split this change if it keeps happening.",
  malformed: "Gemini returned an incomplete or invalid review.",
  blocked: "Gemini declined to review this change.",
  credentials: "Gemini rejected the server credentials.",
  model: "Gemini rejected the request. Check the configured model.",
  upstream: "Gemini is temporarily unavailable.",
};
// Repeating these cannot succeed and would spend more requests.
const permanent: ReviewError[] = ["blocked", "credentials", "model"];

// One immediate retry for steps that follow a paid response.
const twice = <T>(step: () => PromiseLike<T>) =>
  Promise.resolve(step()).catch(() => step());

export async function processOne(target?: string, signal?: AbortSignal) {
  if (signal?.aborted) return false;
  const db = admin();
  const { data: job } = await db
    .rpc("claim_pr", target ? { target } : {})
    .maybeSingle<{
      id: string;
      lease: string;
      attempts: number;
      manual: boolean;
      user_id: string;
      repo_id: number;
      number: number;
      sha: string;
    }>()
    .throwOnError();
  if (!job) return false;
  const mark = async (status: string, message: string) => {
    await db
      .from("review_jobs")
      .update({
        status,
        message,
        lease: null,
        due: new Date(Date.now() + 30000 * job.attempts).toISOString(),
      })
      .eq("id", job.id)
      .eq("lease", job.lease)
      .throwOnError();
  };
  let ticket: UsageTicket | undefined;
  let completed = false;
  let generated = false;
  try {
    const { data: repo } = await db
      .from("github_repositories")
      .select()
      .eq("id", job.repo_id)
      .eq("user_id", job.user_id)
      .single<Installation>()
      .throwOnError();
    const { data, error } = await db.auth.admin.getUserById(job.user_id);
    if (error || !data.user) throw Error();
    if (
      !data.user.identities?.some(
        (i) => i.provider === "github" && Number(i.id) === repo.owner_id,
      ) ||
      (!job.manual && !repo.automatic)
    ) {
      await mark("skipped", "Automation disabled or identity disconnected.");
      return true;
    }
    const { git } = await access(repo);
    const p = await getPull(git, job.number);
    if (p.sha !== job.sha || p.draft || (!job.manual && p.state !== "open")) {
      await mark("skipped", "Outdated, closed or draft pull request.");
      return true;
    }
    const all = await changes(git, p);
    const files = context(all);
    const notice = withheldNote(all);
    if (!files.length)
      throw new Problem(
        ("No eligible additions to review. " + notice).trim(),
        422,
      );
    if (JSON.stringify(files).length > 120000)
      throw new Problem("Review context too large. Split this change.", 413);
    const key = process.env.GEMINI_API_KEY,
      model = process.env.GEMINI_MODEL?.trim() || defaultModel;
    if (!key) throw new Problem("Configure Gemini before retrying.", 400);
    signal?.throwIfAborted();
    ticket = await reserveUsage(job.user_id, "pr");
    const evidence = repo.rag_pr_enabled
      ? await retrieve(
          job.user_id,
          repo.id,
          buildQuery(
            files.map((f) =>
              [
                f.path,
                ...f.lines.filter((l) => l.added).map((l) => l.text.slice(1)),
              ].join("\n"),
            ),
          ),
          files.map((f) => f.path),
          p.base_sha,
          undefined,
          signal,
        )
      : undefined;
    signal?.throwIfAborted();
    const report = await reviewChanges(files, key, model, evidence, signal);
    // A finished response is saved even if the caller has since disconnected.
    generated = true;
    if (notice) report.summary = withNote(report.summary, notice);
    const current = await twice(() => getPull(git, job.number));
    if (
      current.sha !== job.sha ||
      current.base_sha !== p.base_sha ||
      current.draft ||
      (!job.manual && current.state !== "open")
    ) {
      await mark(
        "skipped",
        "Changes arrived during analysis. Refresh the pull request.",
      );
      return true;
    }
    const held = ticket;
    const { data: reviewId } = await twice(() =>
      db
        .rpc(held.id ? "finish_metered_pr" : "finish_pr", {
          ...(held.id ? { p_ticket: held.id } : {}),
          j: job.id,
          l: job.lease,
          p: {
            ...report,
            model,
            base_sha: p.base_sha,
            files: files.map((f) => f.path),
          },
        })
        .throwOnError(),
    );
    completed = Boolean(reviewId);
    if (reviewId && evidence)
      await persist(job.user_id, reviewId, evidence, true).catch(() => null);
  } catch (e) {
    if (signal?.aborted && !generated) {
      // The attempt still counts, which bounds repeated provider calls.
      await mark(
        job.attempts < 3 ? "queued" : "failed",
        "Review was interrupted before it finished.",
      );
      return true;
    }
    if (e instanceof UsageError) {
      await mark(
        e.status === 503 && job.attempts < 3 ? "queued" : "failed",
        e.message,
      );
      return true;
    }
    const code = e instanceof ReviewFailure ? e.code : undefined;
    // Never pay for a second generation automatically. Bad output gets one
    // retry; transient provider errors get two.
    const retry =
      !generated &&
      job.attempts < (code === "malformed" ? 2 : 3) &&
      !(code && permanent.includes(code)) &&
      (!(e instanceof Problem) || e.status >= 500 || e.status === 429);
    await mark(
      retry ? "queued" : "failed",
      generated
        ? "The review was generated but could not be saved. Run it again."
        : e instanceof Problem
          ? e.message
          : ((code && failures[code]) ??
            "Review failed. Check Gemini and database settings."),
    );
  } finally {
    if (ticket && !(completed && ticket.id))
      await ticket
        .finish(completed)
        .catch(() => console.error("PR review usage finalization failed"));
  }
  return true;
}
