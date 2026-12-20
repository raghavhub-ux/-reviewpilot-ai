"use client";
import Link from "next/link";
import { useState } from "react";
import { GitPullRequest, GitMerge, GitBranch } from "lucide-react";
import { useDemo } from "@/demo/provider";
import { pulls } from "@/demo/fixtures";
import { Heading } from "@/components/workspace/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
export default function PullRequests() {
  const { data } = useDemo();
  const [status, setStatus] = useState("All");
  const [query, setQuery] = useState("");
  const items = pulls.filter(
    (p) =>
      data.repositories.some((r) => r.name === p.repo && r.enabled) &&
      (status === "All" || status === p.status) &&
      [p.title, p.author, p.repo, "#" + p.id]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <Heading
        title="Pull requests"
        description="Open a sample change from a tracked repository."
      >
        <Button asChild variant="outline">
          <Link href="/demo/repositories">Manage repositories</Link>
        </Button>
      </Heading>
      <div className="flex gap-2 flex-wrap">
        <Input
          aria-label="Search pull requests"
          placeholder="Search by title, repository, or author"
          className="max-w-sm"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Status"
          className="control"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option>All</option>
          <option>Open</option>
          <option>Merged</option>
        </select>
      </div>
      <section className="panel divide-y">
        {items.map((p) => (
          <div key={p.id} className="flex flex-wrap gap-4 items-center p-5">
            {p.status === "Open" ? (
              <GitPullRequest className="text-primary" />
            ) : (
              <GitMerge className="text-purple-400" />
            )}
            <div className="flex-1 min-w-[180px]">
              <h2 className="font-semibold">
                {p.title} <span className="muted">#{p.id}</span>
              </h2>
              <p className="muted mt-1.5">
                {p.repo} · {p.author} · {p.status}
              </p>
              <span className="inline-flex gap-1 items-center mt-3 font-mono text-xs rounded bg-muted py-1 px-2">
                <GitBranch size={13} />
                {p.branch}
              </span>
            </div>
            {p.id === pulls[0].id && (
              <Link
                href="/demo/compare"
                className="text-primary hover:underline text-sm"
              >
                Compare fixes
              </Link>
            )}
            <Button asChild variant="outline">
              <Link href={"/demo/editor?pr=" + p.id}>Review change</Link>
            </Button>
          </div>
        ))}
        {!items.length && (
          <p className="p-6 muted">
            No matching changes. Check filters or enable tracking on a sample
            repository.
          </p>
        )}
      </section>
    </>
  );
}
