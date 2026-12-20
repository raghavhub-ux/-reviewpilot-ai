"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { RefreshCw, GitPullRequest } from "lucide-react";
import { reviewPath, type Pull, type Repository } from "@/lib/pulls";
import { useGithub } from "@/components/workspace/github-client";
import { Heading } from "@/components/workspace/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
export default function Page() {
  return (
    <Suspense>
      <Dashboard />
    </Suspense>
  );
}
function Dashboard() {
  const params = useSearchParams();
  const [id, set] = useState(Number(params.get("repo")));
  const { data, placeholder } = useGithub<{ repos: Repository[] }>({
    action: "repositories",
  });
  const repo = data?.repos.find((r) => r.id === id) ?? data?.repos[0];
  return (
    <>
      <Heading
        title="Pull requests"
        description="Latest changes and AI reviews by repository."
      >
        <Button asChild variant="outline">
          <Link href="/repositories/automation">Manage repositories</Link>
        </Button>
      </Heading>
      {!data ? (
        placeholder
      ) : !repo ? (
        <p className="panel p-6">
          Connect your first repository to see pull requests.
        </p>
      ) : (
        <>
          <select
            aria-label="Repository"
            className="control"
            value={repo.id}
            onChange={(e) => set(+e.target.value)}
          >
            {data.repos.map((r) => (
              <option key={r.id} value={r.id}>
                {r.full_name}
              </option>
            ))}
          </select>
          <Results key={repo.id} repo={repo} />
        </>
      )}
    </>
  );
}
function Results({ repo }: { repo: Repository }) {
  const [q, search] = useState(""),
    [state, filter] = useState("all"),
    [page, move] = useState(1);
  const { data, refresh, placeholder } = useGithub<{
    pulls: Pull[];
    total: number;
  }>({ action: "list", repo: repo.id, q, state, page });
  return (
    <>
      <form
        className="flex items-center flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          search(String(new FormData(e.currentTarget).get("q")).trim());
          move(1);
        }}
      >
        <Input
          name="q"
          className="max-w-sm"
          aria-label="Search title"
          placeholder="Search titles…"
          maxLength={100}
        />
        <Button>Search</Button>
        <select
          className="control capitalize"
          aria-label="Filter status"
          value={state}
          onChange={(e) => {
            filter(e.target.value);
            move(1);
          }}
        >
          {["all", "open", "merged", "closed"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <Button
          type="button"
          className="ml-auto"
          variant="outline"
          onClick={refresh}
        >
          <RefreshCw />
          Refresh
        </Button>
      </form>
      {!data ? (
        placeholder
      ) : (
        <>
          <div className="panel divide-y">
            {!data.pulls.length && (
              <p className="muted p-6">No matching pull requests.</p>
            )}
            {data.pulls.map((p) => (
              <Link
                href={reviewPath(repo.id, p.number)}
                key={p.number}
                className="p-5 flex gap-4 hover:bg-muted flex-wrap items-center"
              >
                <div className="flex-1 min-w-48 space-y-2 break-words">
                  <p className="muted flex flex-wrap items-center gap-2">
                    <GitPullRequest size={16} />
                    {repo.full_name} #{p.number} · {p.draft ? "draft" : p.state}
                  </p>
                  <h2 className="font-semibold">{p.title}</h2>
                  <p className="muted">
                    {p.head} → {p.base} · {p.files} files{" "}
                    <span className="text-emerald-600 dark:text-emerald-400">
                      +{p.additions}
                    </span>{" "}
                    <span className="text-destructive">−{p.deletions}</span>
                  </p>
                  <p className="muted flex items-center gap-2 flex-wrap">
                    {p.avatar && (
                      <Image
                        unoptimized
                        alt=""
                        src={p.avatar}
                        width={22}
                        height={22}
                        className="rounded-full"
                      />
                    )}
                    {p.author} · Created {p.created.slice(0, 10)} · Updated{" "}
                    {p.updated.slice(0, 10)}
                  </p>
                </div>
                <span className="text-sm font-medium bg-primary/10 rounded-lg text-primary px-3 py-2">
                  AI · {p.status} {p.score != null && " · " + p.score + "/100"}
                </span>
              </Link>
            ))}
          </div>
          <div className="flex items-center justify-end gap-3">
            <Button
              variant="outline"
              disabled={page === 1}
              onClick={() => move(page - 1)}
            >
              Previous
            </Button>
            <span className="muted">
              {page} / {Math.max(1, Math.ceil(data.total / 8))}
            </span>
            <Button
              variant="outline"
              disabled={page * 8 >= data.total}
              onClick={() => move(page + 1)}
            >
              Next
            </Button>
          </div>
        </>
      )}
    </>
  );
}
