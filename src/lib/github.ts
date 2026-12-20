import { languages, type Language, type Snippet } from "./models";

export type Repository = {
  name: string;
  branch: string;
  private: boolean;
  language: string | null;
};
export type RepoPage = { login: string; repos: Repository[]; more: boolean };
export type Entry = {
  name: string;
  folder: boolean;
  size: number;
  sha: string;
};
export type Directory = { entries: Entry[]; limited: boolean };
export type GitHubRequest =
  | { action: "repos"; page: number }
  | { action: "directory"; repo: string; path: string }
  | { action: "file"; repo: string; path: string; sha: string };

const extensions = new Map<string, Language>(
  Object.entries(languages).map(([language, extension]) => [
    extension,
    language as Language,
  ]),
);
for (const [ext, language] of Object.entries({
  tsx: "typescript",
  mts: "typescript",
  cts: "typescript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  cc: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  h: "c",
  pyi: "python",
} as const))
  extensions.set(ext, language);

export function languageFor(path: string) {
  const name = path.split("/").at(-1)!.toLowerCase();
  if (!name.includes(".") || /^\.env(?:\.|$)/.test(name)) return;
  return extensions.get(name.split(".").at(-1)!);
}

// A qualified filename fits Day 3's atomic save_review RPC without a migration.
export function storedName({ repo, file }: Pick<Snippet, "repo" | "file">) {
  return repo.includes("/") ? "github:" + repo + "/" + file : file;
}
export function readName(filename: string) {
  const match = /^github:([\w-]+\/[\w.-]+)\/(.+)$/.exec(filename);
  return match
    ? { repo: match[1], file: match[2] }
    : { repo: "Playground", file: filename };
}
export function unavailable(repo: string, file: string, size: number) {
  if (!languageFor(file)) return "Unsupported file";
  if (!size) return "Empty file";
  if (size > 200000) return "File too large";
  if (storedName({ repo, file }).length > 80)
    return "Path exceeds the 80-character history limit";
  return "";
}
