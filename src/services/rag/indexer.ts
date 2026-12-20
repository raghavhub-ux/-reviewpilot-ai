import "server-only";
import { admin } from "@/lib/supabase/admin";
import { Problem, type Installation } from "../pr/github";
import { settings, RagError, type Charge, type Config } from "./config";
import { authorized, blob, manifest, type FileEntry } from "./github";
import { embed, pinecone, namespace, type Scope } from "./providers";
import { chunkCode, hash, type Chunk } from "./chunks";
type Job = Scope & {
  manifest: FileEntry[] | null;
  index_name: string;
  lease: string;
  cursor: number;
  failures: number;
  chunks: number;
};
type Stored = { blob_sha: string; content_hash: string; chunks: Chunk[] };
type Store = Pick<
  Awaited<ReturnType<ReturnType<typeof pinecone>["open"]>>,
  "read" | "write"
>;

export async function prepareFile(
  c: Config,
  job: Scope,
  file: FileEntry,
  previous: Scope | null,
  stored: Stored | null,
  load: () => Promise<string>,
  store: Store,
  charge: Charge,
) {
  const reuse =
    previous &&
    stored &&
    stored.blob_sha === file.sha &&
    previous.model_version === c.version;
  const source = reuse ? "" : await load();
  const chunks = reuse
    ? stored.chunks
    : chunkCode(file.path, source, c.version, c.RAG_OVERLAP);
  if (chunks.length) {
    const values = reuse
      ? await store.read(
          previous,
          chunks.map((x) => x.id),
        )
      : await embed(
          c,
          chunks.map((x) => "title: " + file.path + " | text: " + x.text),
          charge,
        );
    await store.write(job, chunks, values);
  }
  return {
    path: file.path,
    blob: file.sha,
    hash: reuse ? stored.content_hash : hash(source),
    chunks,
    reused: reuse ? 1 : 0,
  };
}

export async function cleanup(c: Config) {
  const db = admin();
  const { data } = await db
    .from("rag_cleanup")
    .select()
    .eq("index_name", c.PINECONE_INDEX_NAME)
    .lte("due", new Date().toISOString())
    .order("due")
    .limit(4)
    .throwOnError();
  for (const row of data) {
    const { data: claimed } = await db
      .from("rag_cleanup")
      .update({
        attempts: row.attempts + 1,
        due: new Date(Date.now() + 300000).toISOString(),
      })
      .eq("job_id", row.job_id)
      .eq("attempts", row.attempts)
      .select("job_id")
      .maybeSingle()
      .throwOnError();
    if (!claimed) continue;
    try {
      await pinecone(c).clear({
        user_id: row.user_id,
        repo_id: row.repo_id,
        id: row.job_id,
      });
      await db
        .from("rag_files")
        .delete()
        .eq("job_id", row.job_id)
        .throwOnError();
      await db
        .from("rag_cleanup")
        .delete()
        .eq("job_id", row.job_id)
        .throwOnError();
    } catch {
      /* Retain the outbox row for a later worker. */
    }
  }
}

async function step(c: Config, target?: string) {
  const db = admin();
  const { data: job } = await db
    .rpc("rag_claim", target ? { target } : {})
    .maybeSingle<Job>()
    .throwOnError();
  if (!job) return;
  const claim = { j: job.id, l: job.lease };
  const charge: Charge = async (units = 0) => {
    const { data } = await db
      .rpc("rag_charge", {
        ...claim,
        units,
        max_calls: c.RAG_MAX_CALLS,
        max_units: c.RAG_MAX_EMBEDDINGS,
      })
      .throwOnError();
    if (!data)
      throw new RagError("Job stopped or external request budget exhausted.");
  };
  const checkpoint = async (p: object) => {
    await db.rpc("rag_checkpoint", { ...claim, p }).throwOnError();
  };
  try {
    if (
      job.index_name !== c.PINECONE_INDEX_NAME ||
      job.model_version !== c.version
    )
      throw new RagError("Embedding configuration changed. Start a refresh.");
    const { data: repo } = await db
      .from("github_repositories")
      .select()
      .eq("user_id", job.user_id)
      .eq("id", job.repo_id)
      .single<Installation>()
      .throwOnError();
    const { data, error } = await db.auth.admin.getUserById(job.user_id);
    if (
      error ||
      !data.user?.identities?.some(
        (i) => i.provider === "github" && Number(i.id) === repo.owner_id,
      )
    )
      throw new RagError("Reconnect the GitHub owner account.");
    const git = await authorized(repo, charge);
    const store = await pinecone(c, charge).open();
    if (!job.manifest) await checkpoint(await manifest(git, c));
    else if (job.cursor === job.manifest.length) {
      // The namespace is unique to this job. Wait for acknowledged writes to be visible.
      const counts = await store.counts();
      if ((counts[namespace(job)]?.recordCount ?? 0) !== job.chunks)
        throw Error("Vectors still syncing");
      await checkpoint({ finish: true });
      return;
    } else {
      const file = job.manifest[job.cursor];
      const { data: previous } = await db
        .from("rag_jobs")
        .select("user_id,repo_id,id,commit_sha,model_version")
        .eq("user_id", job.user_id)
        .eq("repo_id", job.repo_id)
        .eq("status", "ready")
        .eq("index_name", c.PINECONE_INDEX_NAME)
        .eq("model_version", c.version)
        .maybeSingle<Scope>()
        .throwOnError();
      const stored = previous
        ? (
            await db
              .from("rag_files")
              .select("blob_sha,content_hash,chunks")
              .eq("job_id", previous.id)
              .eq("path", file.path)
              .maybeSingle<Stored>()
              .throwOnError()
          ).data
        : null;
      await checkpoint(
        await prepareFile(
          c,
          job,
          file,
          previous,
          stored,
          () => blob(git, file),
          store,
          charge,
        ),
      );
    }
    return job.id;
  } catch (error) {
    const stop =
      error instanceof RagError ||
      (error instanceof Problem && error.status === 403) ||
      job.failures >= 2;
    const message =
      error instanceof RagError || error instanceof Problem
        ? error.message
        : "Provider or storage unavailable. Check credentials, limits and worker.";
    await db
      .from("rag_jobs")
      .update({
        lease: null,
        status: stop ? "failed" : "queued",
        message,
        failures: job.failures + 1,
        due: new Date(Date.now() + 30000 * 2 ** job.failures).toISOString(),
      })
      .eq("id", job.id)
      .eq("lease", job.lease)
      .throwOnError();
  }
}

export async function work(target?: string) {
  const c = settings();
  if (!c) return;
  const start = Date.now();
  for (let i = 0; i < 6 && Date.now() - start < 45000; i++) {
    target = await step(c, target);
    if (!target) break;
  }
  if (Date.now() - start < 50000) await cleanup(c);
}
