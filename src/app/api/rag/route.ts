import { after } from "next/server";
import { z } from "zod";
import { account } from "@/lib/supabase/server";
import { admin } from "@/lib/supabase/admin";
import { readBytes } from "@/services/pr/events";
import { Problem, type Installation } from "@/services/pr/github";
import { authorized, head } from "@/services/rag/github";
import { settings, free } from "@/services/rag/config";
import { pinecone, namespace } from "@/services/rag/providers";
import { work, cleanup } from "@/services/rag/indexer";
import type { IndexState } from "@/lib/rag";

export const maxDuration = 120;
type Repo = Installation & { rag_pr_enabled: boolean };
const headers = { "Cache-Control": "private, no-store" };
const send = (body: unknown, status = 200) =>
  Response.json(body, { status, headers });
const calls = new Map<string, number[]>();
function reserve(key: string, limit: number) {
  const cutoff = Date.now() - 60000;
  for (const [k, t] of calls) if (t[t.length - 1] < cutoff) calls.delete(k);
  const t = (calls.get(key) ?? []).filter((v) => v > cutoff);
  if (t.length >= limit)
    throw new Problem("Too many requests. Retry in a minute.", 429);
  calls.set(key, [...t, Date.now()]);
}
function fail(e: unknown) {
  if (e instanceof SyntaxError) return send({ error: "Invalid JSON." }, 400);
  if (e instanceof Problem) return send({ error: e.message }, e.status);
  return send(
    {
      error:
        "Check the RAG configuration, GitHub installation and migrations through 005.",
    },
    503,
  );
}
export async function GET(request: Request) {
  try {
    const session = await account();
    if (!session) return send({ error: "Sign in." }, 401);
    const user = session.user.id;
    reserve(user, 45);
    const params = new URL(request.url).searchParams;
    const review = params.get("review");
    if (review) {
      if (!z.uuid().safeParse(review).success) return send(null, 400);
      const { data } = await session.db
        .from("review_context")
        .select("status,sources")
        .eq("user_id", user)
        .eq(params.has("pr") ? "pr_review_id" : "review_id", review)
        .maybeSingle();
      return send(data);
    }
    const c = settings();
    if (!c) return send({ enabled: false, indexes: [] });
    const db = admin();
    type Status = Repo & {
      latest: IndexState | null;
      ready:
        | (IndexState & {
            id: string;
            index_name: string;
            model_version: string;
          })
        | null;
      pending: boolean;
    };
    const { data: repos } = await db
      .rpc("rag_status", { p_owner: user })
      .returns<Status[]>()
      .throwOnError();
    const indexes = [];
    let counts: Record<string, { recordCount: number }> | undefined;
    for (const r of repos) {
      const { latest, ready, pending } = r;
      let access = false,
        outdated = false;
      if (
        ready &&
        session.user.identities?.some(
          (i) => i.provider === "github" && Number(i.id) === r.owner_id,
        )
      ) {
        try {
          const current = await head(await authorized(r, free));
          counts ??= await pinecone(c)
            .open()
            .then((store) => store.counts())
            .catch(() => ({}));
          access =
            ready.chunks === 0 ||
            counts[namespace({ id: ready.id, user_id: user, repo_id: r.id })]
              ?.recordCount === ready.chunks;
          outdated =
            ready.model_version !== c.version ||
            ready.index_name !== c.PINECONE_INDEX_NAME ||
            current.sha !== ready.commit_sha;
        } catch {
          access = false;
        }
      }
      indexes.push({
        repo: r.id,
        name: r.full_name,
        latest,
        ready: ready && {
          id: ready.id,
          status: ready.status,
          commit_sha: ready.commit_sha,
          updated_at: ready.updated_at,
          cursor: ready.cursor,
          total: ready.total,
          chunks: ready.chunks,
          files: ready.files,
          reused: ready.reused,
          message: ready.message,
        },
        access,
        outdated,
        usable: access && !outdated && !!ready?.chunks,
        pr: r.rag_pr_enabled,
        pending,
      });
    }
    return send({ enabled: true, indexes });
  } catch (e) {
    return fail(e);
  }
}
const input = z.strictObject({
  action: z.enum(["index", "cancel", "delete", "pr"]),
  repo: z.int().positive(),
  enabled: z.boolean().optional(),
  confirm: z.boolean().optional(),
});
export async function POST(req: Request) {
  try {
    if (
      req.headers.get("origin") !==
        new URL(process.env.REVIEWPILOT_URL || req.url).origin ||
      req.headers.get("content-type")?.split(";")[0] !== "application/json"
    )
      return send({ error: "Same-origin JSON required." }, 403);
    const session = await account();
    if (!session) return send({ error: "Sign in." }, 401);
    const u = session.user.id;
    reserve(u + ":write", 12);
    const parsed = input.safeParse(
      JSON.parse((await readBytes(req, 1024)).toString()),
    );
    if (!parsed.success) return send({ error: "Invalid request." }, 400);
    const { action, repo: r, enabled, confirm } = parsed.data;
    const db = admin(),
      c = settings();
    const { data: repo } = await db
      .from("github_repositories")
      .select()
      .eq("id", r)
      .eq("user_id", u)
      .maybeSingle<Repo>()
      .throwOnError();
    if (!repo) return send({ error: "Repository unavailable." }, 403);
    if (action === "cancel" || action === "delete") {
      if (action === "delete" && !confirm)
        return send({ error: "Confirm deletion." }, 400);
      await db
        .rpc("rag_stop", { u, r, remove_all: action === "delete" })
        .throwOnError();
      if (c) after(() => cleanup(c));
      return send({ ok: true });
    }
    if (action === "pr" && !enabled) {
      await db
        .from("github_repositories")
        .update({ rag_pr_enabled: false })
        .eq("user_id", u)
        .eq("id", r)
        .throwOnError();
      return send({ ok: true });
    }
    if (!c) return send({ error: "RAG is disabled or misconfigured." }, 503);
    if (
      !session.user.identities?.some(
        (i) => i.provider === "github" && Number(i.id) === repo.owner_id,
      )
    )
      return send({ error: "Reconnect GitHub." }, 403);
    await authorized(repo, free);
    if (action === "pr") {
      await db
        .from("github_repositories")
        .update({ rag_pr_enabled: true })
        .eq("user_id", u)
        .eq("id", r)
        .throwOnError();
      return send({ ok: true });
    }
    if (!confirm)
      return send({ error: "Confirm source sharing before indexing." }, 400);
    reserve(u + ":index", 3);
    const { data, error } = await db
      .from("rag_jobs")
      .insert({
        user_id: u,
        repo_id: r,
        index_name: c.PINECONE_INDEX_NAME,
        model_version: c.version,
      })
      .select("id")
      .single();
    if (error?.code === "23505")
      return send({ error: "Indexing is already in progress." }, 409);
    if (!data) throw Error();
    after(() => work(data.id));
    return send({ ok: true }, 202);
  } catch (e) {
    return fail(e);
  }
}
