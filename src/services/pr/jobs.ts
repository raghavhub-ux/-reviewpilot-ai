import "server-only";
import { admin } from "@/lib/supabase/admin";
export { admin };
import { retrieve, persist } from "../rag/retrieve";
import { defaultModel, reviewChanges } from "../gemini";
import { access, changes, getPull, Problem, type Installation } from "./github";
import { context } from "./patch";
import { reserveUsage, UsageError, type UsageTicket } from "../billing/usage";

export async function processOne(target?: string) {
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
    const files = context(await changes(git, p));
    if (!files.length)
      throw new Problem("No eligible additions to review.", 422);
    if (JSON.stringify(files).length > 120000)
      throw new Problem("Review context too large. Split this change.", 413);
    const key = process.env.GEMINI_API_KEY,
      model = process.env.GEMINI_MODEL?.trim() || defaultModel;
    if (!key) throw new Problem("Configure Gemini before retrying.", 400);
    ticket = await reserveUsage(job.user_id, "pr");
    const evidence = repo.rag_pr_enabled
      ? await retrieve(
          job.user_id,
          repo.id,
          files
            .map(
              (f) =>
                f.path +
                " " +
                f.lines
                  .filter((l) => l.added)
                  .map((l) => l.text)
                  .join("\n")
                  .slice(0, 500),
            )
            .join("\n"),
          files.map((f) => f.path),
          p.base_sha,
        )
      : undefined;
    const report = await reviewChanges(files, key, model, evidence);
    const current = await getPull(git, job.number);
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
    const { data: reviewId } = await db
      .rpc(ticket.id ? "finish_metered_pr" : "finish_pr", {
        ...(ticket.id ? { p_ticket: ticket.id } : {}),
        j: job.id,
        l: job.lease,
        p: {
          ...report,
          model,
          base_sha: p.base_sha,
          files: files.map((f) => f.path),
        },
      })
      .throwOnError();
    completed = Boolean(reviewId);
    if (reviewId && evidence)
      await persist(job.user_id, reviewId, evidence, true).catch(() => null);
  } catch (e) {
    if (e instanceof UsageError) {
      await mark(
        e.status === 503 && job.attempts < 3 ? "queued" : "failed",
        e.message,
      );
      return true;
    }
    const retry =
      job.attempts < 3 &&
      (!(e instanceof Problem) || e.status >= 500 || e.status === 429);
    await mark(
      retry ? "queued" : "failed",
      e instanceof Problem
        ? e.message
        : "Review failed. Check Gemini and database settings.",
    );
  } finally {
    if (ticket && !(completed && ticket.id))
      await ticket
        .finish(completed)
        .catch(() => console.error("PR review usage finalization failed"));
  }
  return true;
}
