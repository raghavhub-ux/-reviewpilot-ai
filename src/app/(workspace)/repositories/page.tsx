"use client";
import Link from "next/link";
import { useEffect, useEffectEvent, useState, useRef } from "react";
import {
  ArrowLeft,
  ChevronRight,
  FileCode2,
  Folder,
  FolderGit2,
  GitBranch,
  LockKeyhole,
  RefreshCw,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Heading } from "@/components/workspace/common";
import { ReviewEditor } from "@/components/workspace/review-editor";
import { browser } from "@/lib/supabase/browser";
import {
  unavailable,
  type Directory,
  type GitHubRequest,
  type RepoPage,
  type Repository,
} from "@/lib/github";
import type { Snippet } from "@/lib/models";

async function load<T>(input: GitHubRequest, signal: AbortSignal): Promise<T> {
  const response = await fetch("/api/github", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    cache: "no-store",
    signal,
  });
  const result = await response.json();
  if (!response.ok)
    throw Error(result.error || "Unable to read GitHub. Try again.");
  return result;
}
function Connect() {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  async function connect() {
    setState("busy");
    try {
      document.cookie = "rp-open-repos=1; Path=/; SameSite=Lax; Max-Age=600";
      const { error } = await browser().auth.signInWithOAuth({
        provider: "github",
        options: { redirectTo: location.origin + "/auth/callback" },
      });
      if (error) throw error;
    } catch {
      setState("failed");
    }
  }
  return (
    <section className="panel px-6 py-12 md:py-16 text-center">
      <div className="mx-auto max-w-md space-y-4">
        <div className="inline-grid place-items-center size-14 bg-primary/10 rounded-2xl text-primary">
          <FolderGit2 size={28} />
        </div>
        <h2 className="text-xl font-semibold">Connect your GitHub account</h2>
        <p className="muted">
          Sign in with GitHub to browse repositories you can access. Use the
          same verified email to keep your current workspace. A different
          account may open a different workspace.
        </p>
        <Button disabled={state === "busy"} onClick={connect}>
          {state === "busy" ? "Opening GitHub…" : "Continue with GitHub"}
        </Button>
        {state === "failed" && (
          <p role="alert" className="text-destructive">
            Could not start sign-in. Please retry.
          </p>
        )}
        <p className="muted text-xs">
          ReviewPilot reads files and never pushes changes. Reconnect here if
          GitHub access expires.
        </p>
      </div>
    </section>
  );
}
export default function Repositories() {
  const [page, setPage] = useState<RepoPage>();
  const [number, setNumber] = useState(1);
  const [repo, setRepo] = useState<Repository>();
  const [folder, setFolder] = useState("");
  const [directory, setDirectory] = useState<Directory>();
  const [source, setSource] = useState<Snippet>();
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const current = useRef<AbortController | null>(null);
  async function run(work: (signal: AbortSignal) => Promise<void>) {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    setError("");
    setBusy(true);
    try {
      await work(controller.signal);
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof Error ? e.message : "Connection failed. Try again.",
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function browse(n: number) {
    void run(async (signal) => {
      const result = await load<RepoPage>({ action: "repos", page: n }, signal);
      if (signal.aborted) return;
      setPage(result);
      setNumber(n);
      setRepo(undefined);
      setQuery("");
    });
  }
  function open(r: Repository, path: string) {
    void run(async (signal) => {
      const result = await load<Directory>(
        { action: "directory", repo: r.name, path },
        signal,
      );
      if (signal.aborted) return;
      setRepo(r);
      setDirectory(result);
      setFolder(path);
      setQuery("");
    });
  }
  const openFirstPage = useEffectEvent(() => browse(1));
  useEffect(() => {
    // Defer the initial request so Strict Mode can cancel its first mount.
    const timer = setTimeout(() => openFirstPage(), 0);
    return () => {
      clearTimeout(timer);
      current.current?.abort();
    };
  }, []);
  if (source)
    return (
      <>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            if (confirm("Leave the editor and discard unsaved edits?"))
              setSource(undefined);
          }}
        >
          <ArrowLeft />
          Back to files
        </Button>
        <ReviewEditor initialInput={source} />
      </>
    );
  const matches = (name: string) =>
    name.toLowerCase().includes(query.trim().toLowerCase());
  const repos = page?.repos.filter((r) => matches(r.name)) ?? [];
  const files = directory?.entries.filter((e) => matches(e.name)) ?? [];
  const segments = folder ? folder.split("/") : [];
  return (
    <>
      <Heading
        title="Repositories"
        description="Choose a GitHub file to open in the code editor. Review individual files or manage repository context."
      >
        {page && error !== "connect" && (
          <div className="flex items-center gap-2 text-sm">
            <span className="muted">@{page.login}</span>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => (repo ? open(repo, folder) : browse(number))}
            >
              <RefreshCw className={busy ? "animate-spin" : ""} />
              Refresh
            </Button>
          </div>
        )}
        <Button asChild>
          <Link href="/repositories/context">Repository context</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/repositories/automation">PR automation</Link>
        </Button>
      </Heading>
      {error === "connect" ? (
        <Connect />
      ) : (
        <>
          {error && (
            <div role="alert" className="panel p-4 text-sm space-y-2">
              <p className="text-destructive">{error}</p>
              {!page && <Button onClick={() => browse(1)}>Retry</Button>}
            </div>
          )}
          {page && (
            <>
              {repo && (
                <nav
                  aria-label="Repository path"
                  className="flex flex-wrap gap-2 items-center text-sm [overflow-wrap:anywhere]"
                >
                  <button
                    className="text-primary hover:underline"
                    disabled={busy}
                    onClick={() => {
                      setRepo(undefined);
                      setQuery("");
                      setError("");
                    }}
                  >
                    Repositories
                  </button>
                  <ChevronRight size={14} />
                  <button
                    className="font-semibold hover:underline"
                    disabled={busy}
                    onClick={() => open(repo, "")}
                  >
                    {repo.name}
                  </button>
                  {segments.map((part, i) => (
                    <span className="flex gap-2 items-center min-w-0" key={i}>
                      <ChevronRight size={14} />
                      <button
                        disabled={busy}
                        className="hover:underline"
                        onClick={() =>
                          open(repo, segments.slice(0, i + 1).join("/"))
                        }
                      >
                        {part}
                      </button>
                    </span>
                  ))}
                </nav>
              )}
              <section className="panel overflow-hidden">
                <div className="flex flex-wrap items-center gap-4 p-4 border-b bg-muted/25">
                  <span className="flex gap-2 items-center font-medium text-sm min-w-0">
                    {repo ? (
                      <>
                        <GitBranch size={16} />
                        <span className="truncate">{repo.branch}</span>
                      </>
                    ) : (
                      <>
                        <FolderGit2 size={18} />
                        Your repositories
                      </>
                    )}
                  </span>
                  <div className="relative sm:ml-auto w-full sm:w-72">
                    <Search
                      size={16}
                      className="absolute top-2.5 left-3 text-muted-foreground"
                    />
                    <Input
                      type="search"
                      aria-label="Search visible entries"
                      placeholder={
                        repo ? "Search this folder" : "Search this page"
                      }
                      className="pl-9"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                </div>
                <div className="divide-y">
                  {repo
                    ? files.map((entry) => {
                        const path = folder
                          ? folder + "/" + entry.name
                          : entry.name;
                        const reason = entry.folder
                          ? ""
                          : unavailable(repo.name, path, entry.size);
                        return (
                          <button
                            key={entry.name}
                            disabled={busy || !!reason}
                            className="flex px-4 py-3.5 sm:px-6 items-center gap-3 w-full text-left text-sm enabled:hover:bg-muted/60 disabled:opacity-60"
                            onClick={() => {
                              if (entry.folder) return open(repo, path);
                              void run(async (signal) => {
                                const selected = await load<Snippet>(
                                  {
                                    action: "file",
                                    repo: repo.name,
                                    path,
                                    sha: entry.sha,
                                  },
                                  signal,
                                );
                                if (!signal.aborted) setSource(selected);
                              });
                            }}
                          >
                            {entry.folder ? (
                              <Folder
                                size={18}
                                className="text-primary shrink-0 fill-primary/15"
                              />
                            ) : (
                              <FileCode2 size={18} className="shrink-0 muted" />
                            )}
                            <span className="flex-1 break-all font-mono">
                              {entry.name}
                            </span>
                            <span className="muted text-xs max-w-[44%]">
                              {reason ||
                                (!entry.folder
                                  ? Math.ceil(entry.size / 1024) + " KB"
                                  : "")}
                            </span>
                            {!reason && (
                              <ChevronRight
                                size={16}
                                className="muted shrink-0"
                              />
                            )}
                          </button>
                        );
                      })
                    : repos.map((r) => (
                        <button
                          key={r.name}
                          disabled={busy}
                          className="flex items-center gap-4 w-full text-left hover:bg-muted/60 px-4 py-4 sm:px-6"
                          onClick={() => open(r, "")}
                        >
                          <span className="text-primary bg-primary/10 size-10 rounded-lg shrink-0 grid place-items-center">
                            <FolderGit2 size={20} />
                          </span>
                          <span className="flex-1 min-w-0">
                            <span className="text-sm font-semibold break-all">
                              {r.name}
                            </span>
                            <span className="flex items-center gap-2 mt-1 muted text-xs">
                              <GitBranch size={13} />
                              <span className="truncate">{r.branch}</span>
                              {r.language && <span>· {r.language}</span>}
                            </span>
                          </span>
                          {r.private && (
                            <LockKeyhole
                              size={15}
                              aria-label="Private"
                              className="muted"
                            />
                          )}
                          <ChevronRight size={17} className="muted" />
                        </button>
                      ))}
                  {!(repo ? files : repos).length && (
                    <p className="p-8 text-center muted">
                      {query
                        ? "No matches. Try a different search."
                        : repo
                          ? "No files or folders here."
                          : "No repositories found. Check GitHub access for this account."}
                    </p>
                  )}
                </div>
                {!repo && (page.more || number > 1) && (
                  <div className="flex items-center justify-between p-4 border-t">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy || number === 1}
                      onClick={() => browse(number - 1)}
                    >
                      Previous
                    </Button>
                    <span className="muted text-xs">Page {number}</span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy || !page.more}
                      onClick={() => browse(number + 1)}
                    >
                      Next
                    </Button>
                  </div>
                )}
              </section>
              {repo && (
                <p className="muted text-sm">
                  {directory?.limited &&
                    "GitHub lists up to 1,000 entries per folder. "}
                  Only open code you have permission to share. Check for
                  credentials before submitting a review.
                </p>
              )}
            </>
          )}
          {busy && (
            <p role="status" className="muted animate-pulse">
              Reading from GitHub…
            </p>
          )}
        </>
      )}
    </>
  );
}
