import "server-only";
import { admin } from "@/lib/supabase/admin";
import type { Installation } from "../pr/github";
import type { Evidence, Source } from "@/lib/rag";
import { readName } from "@/lib/github";
import { type Config, settings } from "./config";
import { authorized, head } from "./github";
import { safeText, sourcePath, hash, type Chunk } from "./chunks";
import { isSource } from "../pr/patch";
import { embed, pinecone, type Scope } from "./providers";

type Match = { id: string; path: string; score: number };

const queryLimit = 1800;
const declared =
  /\b(?:function|class|def|interface|type|struct|trait|enum|fn|func|const|let)\s+(?:\([^)]*\)\s*)?([A-Za-z_$][\w$]*)/g;
const called = /\b([A-Za-z_$][\w$]{3,})\s*\(/g;
// Give each part a share of the embedding budget. Declared and called names from
// the whole part come first, so large files are not represented only by imports.
export function buildQuery(parts: string[]) {
  const joined = parts.join("\n");
  if (joined.length <= queryLimit) return joined;
  const share = Math.max(100, Math.floor(queryLimit / parts.length));
  return parts
    .map((part) => {
      const [head, ...lines] = part.split("\n");
      const body = lines.join("\n");
      const names = new Set(
        [...body.matchAll(declared), ...body.matchAll(called)].map((m) => m[1]),
      );
      return [head, [...names].join(" "), ...lines.filter((l) => l.trim())]
        .join("\n")
        .slice(0, share);
    })
    .join("\n")
    .slice(0, queryLimit);
}
export const unavailable = (): Evidence => ({
  status: "unavailable",
  sources: [],
});
export const promptSources = (e: Evidence) =>
  e.sources.map(({ id, path, start, end, text }) => ({
    id,
    path,
    start,
    end,
    text,
  }));

export function select(
  c: Config,
  repo: string,
  sha: string,
  matches: Match[],
  chunks: Chunk[],
  query: string,
  excluded: string[],
): Evidence {
  const sources: Source[] = [];
  const seen = new Set<string>();
  const names = new Set(query.match(/[A-Za-z_$][\w$]{2,}/g) ?? []);
  const ranked = matches
    .filter(
      (m) =>
        Number.isFinite(m.score) &&
        m.score >= c.RAG_THRESHOLD &&
        !excluded.includes(m.path),
    )
    .flatMap((m) => {
      const chunk = chunks.find((x) => x.id === m.id && x.path === m.path);
      if (
        !chunk ||
        !sourcePath(chunk.path) ||
        !safeText(chunk.text, chunk.path) ||
        hash(chunk.text) !== chunk.hash ||
        chunk.end - chunk.start + 1 !== chunk.text.split("\n").length ||
        chunk.start < 1
      )
        return [];
      const stem = chunk.path.split("/").pop()!.split(".")[0];
      const related = [...chunk.text.matchAll(declared)].some((d) =>
        names.has(d[1]),
      );
      // Whole-word match: "api" must not match inside "apiKey".
      const named = new RegExp(
        `(?<![\\w-])${stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`,
      ).test(query);
      return [
        {
          ...chunk,
          weight:
            m.score +
            (stem.length > 2 && named ? 0.08 : 0) +
            (related ? 0.05 : 0),
        },
      ];
    })
    .sort((a, b) => b.weight - a.weight);
  for (const x of ranked) {
    if (sources.length >= c.RAG_TOP_K) break;
    if (
      seen.has(x.hash) ||
      sources.some(
        (s) => s.path === x.path && s.start <= x.end && x.start <= s.end,
      )
    )
      continue;
    const s = {
      id: "S" + (sources.length + 1),
      repo,
      sha,
      path: x.path,
      start: x.start,
      end: x.end,
      text: x.text,
      findings: [],
    };
    if (
      Buffer.byteLength(
        JSON.stringify(
          promptSources({ status: "used", sources: [...sources, s] }),
        ),
      ) > c.RAG_CONTEXT_BYTES
    )
      continue;
    sources.push(s);
    seen.add(x.hash);
  }
  return { status: sources.length ? "used" : "empty", sources };
}
// Bound the optional phase for both review engines, even during provider retries.
export async function retrieve(
  user: string,
  id: number,
  query: string,
  excluded: string[],
  baseSha?: string,
  filename?: string,
  caller?: AbortSignal,
): Promise<Evidence> {
  const timeout = AbortSignal.timeout(12000);
  const signal = caller ? AbortSignal.any([timeout, caller]) : timeout;
  if (signal.aborted) return unavailable();
  const stopped = Promise.withResolvers<Evidence>();
  const stop = () => stopped.resolve(unavailable());
  signal.addEventListener("abort", stop, { once: true });
  try {
    return await Promise.race([
      lookup(signal, user, id, query, excluded, baseSha, filename),
      stopped.promise,
    ]);
  } finally {
    signal.removeEventListener("abort", stop);
  }
}
async function lookup(
  signal: AbortSignal,
  user: string,
  id: number,
  query: string,
  excluded: string[],
  baseSha?: string,
  filename?: string,
): Promise<Evidence> {
  try {
    const c = settings();
    // A file review names its file; a PR query is built from the changed paths,
    // whose patches were already screened one by one.
    const path = filename
      ? readName(filename).file
      : excluded.find((p) => isSource(p));
    if (!c || !safeText(query, path)) return unavailable();
    const db = admin();
    const { data: repo } = await db
      .from("github_repositories")
      .select()
      .eq("user_id", user)
      .eq("id", id)
      .single<Installation>()
      .throwOnError();
    const { data: auth } = await db.auth.admin.getUserById(user);
    if (
      !auth.user?.identities?.some(
        (i) => i.provider === "github" && Number(i.id) === repo.owner_id,
      )
    )
      return unavailable();
    if (filename) {
      const source = readName(filename);
      if (source.repo !== "Playground" && source.repo !== repo.full_name)
        return unavailable();
      if (!sourcePath(source.file)) return unavailable();
      excluded = [source.file];
    }
    if (baseSha && !repo.rag_pr_enabled) return unavailable();
    const { data: scope } = await db
      .from("rag_jobs")
      .select("id,repo_id,user_id,commit_sha,model_version")
      .eq("repo_id", id)
      .eq("user_id", user)
      .eq("status", "ready")
      .eq("index_name", c.PINECONE_INDEX_NAME)
      .eq("model_version", c.version)
      .gt("chunks", 0)
      .single<Scope>()
      .throwOnError();
    const check = async () => signal.throwIfAborted();
    const git = await authorized(repo, check);
    if ((baseSha ?? (await head(git)).sha) !== scope.commit_sha)
      return { status: "outdated", sources: [] };
    const store = await pinecone(c, check, signal).open();
    const [vector] = await embed(
      c,
      ["task: code retrieval | query: " + buildQuery([query])],
      check,
      signal,
    );
    const matches = await store.search(scope, vector);
    const paths = [
      ...new Set(
        matches
          .filter(
            (m) =>
              Number.isFinite(m.score) &&
              m.score >= c.RAG_THRESHOLD &&
              !excluded.includes(m.path),
          )
          .map((m) => m.path)
          .filter(sourcePath),
      ),
    ];
    if (!paths.length) return { status: "empty", sources: [] };
    const { data: files } = await db
      .from("rag_files")
      .select("chunks")
      .eq("user_id", user)
      .eq("repo_id", id)
      .eq("job_id", scope.id)
      .in("path", paths)
      .abortSignal(signal)
      .throwOnError();
    const { data: ready } = await db
      .from("rag_jobs")
      .select("id")
      .eq("id", scope.id)
      .eq("user_id", user)
      .eq("repo_id", id)
      .eq("status", "ready")
      .abortSignal(signal)
      .maybeSingle()
      .throwOnError();
    if (!ready) return unavailable();
    return select(
      c,
      repo.full_name,
      scope.commit_sha,
      matches,
      files.flatMap((f) => f.chunks),
      query,
      excluded,
    );
  } catch {
    return unavailable();
  }
}
export async function persist(
  user: string,
  id: string,
  e: Evidence,
  pr = false,
) {
  const sources = e.sources.map((s) => ({ ...s, text: s.text.slice(0, 800) }));
  await admin()
    .from("review_context")
    .insert({
      user_id: user,
      [pr ? "pr_review_id" : "review_id"]: id,
      status: e.status,
      sources,
    })
    .throwOnError();
}
