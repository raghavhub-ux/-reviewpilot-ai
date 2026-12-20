import "server-only";
import ignore from "ignore";
import { access, type Client, type Installation } from "../pr/github";
import { sourcePath } from "./chunks";
import { RagError, retry, type Config, type Charge } from "./config";

export type FileEntry = { path: string; sha: string; size: number };
export async function authorized(repo: Installation, charge: Charge) {
  // Installation-token mint and current owner check.
  await charge();
  await charge();
  const { git } = await access(repo);
  const read: Client = async <T>(path: string) =>
    retry(async () => {
      await charge();
      return git<T>(path);
    });
  return read;
}
export async function head(git: Client) {
  const [commit] = await git<
    { sha: string; commit: { tree: { sha: string } } }[]
  >("/commits?per_page=1");
  if (!commit || !/^[a-f0-9]{40}$/.test(commit.sha))
    throw new RagError("No default branch commit available.");
  return commit;
}
export async function blob(git: Client, file: FileEntry) {
  const result = await git<{ sha: string; encoding: string; content: string }>(
    "/git/blobs/" + file.sha,
  );
  if (result.sha !== file.sha || result.encoding !== "base64") throw Error();
  const buffer = Buffer.from(result.content, "base64");
  if (buffer.length !== file.size) throw Error();
  return buffer.toString("utf8");
}
export async function manifest(git: Client, c: Config) {
  const commit = await head(git);
  const data = await git<{
    truncated: boolean;
    tree: (FileEntry & { type: string; mode: string })[];
  }>("/git/trees/" + commit.commit.tree.sha + "?recursive=1");
  if (data.truncated || data.tree.length > 50000)
    throw new RagError("GitHub tree exceeds the safe indexing limit.");
  const entries = data.tree.filter(
    (f) => f.type === "blob" && /^100(644|755)$/.test(f.mode),
  );
  const rules = entries.filter((f) =>
    /(^|\/)\.(gitignore|reviewpilotignore)$/.test(f.path),
  );
  if (rules.length > 24 || rules.some((f) => f.size > 32000))
    throw new RagError("Ignore files exceed the indexing limit.");
  const filters: { prefix: string; matcher: ReturnType<typeof ignore> }[] = [];
  for (const rule of rules) {
    const text = await blob(git, rule);
    if (/[\0\ufffd]/.test(text))
      throw new RagError("Invalid ignore file encoding.");
    filters.push({
      prefix: rule.path.slice(0, rule.path.lastIndexOf("/") + 1),
      matcher: ignore().add(text),
    });
  }
  const files = entries
    .filter(
      (f) =>
        sourcePath(f.path) &&
        f.size > 0 &&
        f.size <= c.RAG_MAX_FILE_BYTES &&
        !filters.some(
          ({ prefix, matcher }) =>
            f.path.startsWith(prefix) &&
            matcher.ignores(f.path.slice(prefix.length)),
        ),
    )
    .map(({ path, sha, size }) => ({ path, sha, size }));
  if (
    files.length > c.RAG_MAX_FILES ||
    files.reduce((n, f) => n + f.size, 0) > c.RAG_MAX_BYTES
  )
    throw new RagError(
      "Repository exceeds file or byte limits. Add .reviewpilotignore exclusions.",
    );
  return { sha: commit.sha, manifest: files };
}
