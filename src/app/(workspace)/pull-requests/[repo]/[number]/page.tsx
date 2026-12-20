"use client";
import { ReviewSources } from "@/components/workspace/repository-context";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useState, useEffect } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { Heading } from "@/components/workspace/common";
import { Button } from "@/components/ui/button";
import {
  github,
  useGithub,
  useAction,
} from "@/components/workspace/github-client";
import { breakdown, type Detail, type Change } from "@/lib/pulls";
import { parsePatch } from "@/services/pr/patch";

export default function Page() {
  const params = useParams();
  const repo = Number(params.repo),
    number = Number(params.number);
  const args = { repo, number };
  const { data, refresh, placeholder } = useGithub<Detail & { name: string }>({
    action: "detail",
    ...args,
  });
  const { run, busy, feedback } = useAction();
  const [file, select] = useState(0);
  const [preview, setPreview] = useState<Detail["preview"]>();
  const sha = data?.pull.sha,
    status = data?.pull.status;
  const waiting = status === "queued" || status === "running";
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      github<{ status: string }>({ action: "progress", repo, number, sha })
        .then((result) => {
          if (result.status !== status) refresh();
        })
        .catch(() => refresh());
    }, 5000);
    return () => clearInterval(timer);
  }, [waiting, repo, number, sha, status, refresh]);
  if (!data) return placeholder;
  const { pull: p, changes, review: r } = data;
  const change = changes[file] ?? changes[0];
  function reload() {
    setPreview(undefined);
    refresh();
  }
  return (
    <>
      <Link
        className="text-primary text-sm"
        href={"/pull-requests?repo=" + repo}
      >
        ← {data.name}
      </Link>
      <Heading
        title={p.title + " #" + number}
        description={
          p.author +
          " · " +
          p.state +
          " · " +
          p.head +
          " → " +
          p.base +
          " · " +
          p.sha.slice(0, 7)
        }
      >
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" onClick={reload}>
            <RefreshCw />
            Refresh
          </Button>
          <Button asChild variant="outline">
            <a
              target="_blank"
              rel="noreferrer"
              href={"https://github.com/" + data.name + "/pull/" + number}
            >
              GitHub ↗
            </a>
          </Button>
          <Button
            disabled={busy || waiting || p.draft || !!data.warning}
            onClick={() =>
              run(async () => {
                await github({ action: "analyze", ...args, sha });
                reload();
                return "Review queued.";
              })
            }
          >
            <Sparkles />
            {p.draft
              ? "Draft"
              : waiting
                ? "Reviewing…"
                : status === "failed"
                  ? "Retry"
                  : r
                    ? "Re-analyze"
                    : "Analyze"}
          </Button>
        </div>
      </Heading>
      <div className="panel p-5 space-y-3">
        <p className="text-sm whitespace-pre-wrap max-h-52 overflow-auto break-words">
          {p.body || "No description provided."}
        </p>
        <p className="muted">
          {p.files} files · +{p.additions} −{p.deletions} · Created{" "}
          {p.created.slice(0, 10)} · Updated {p.updated.slice(0, 10)}
        </p>
      </div>
      {feedback}
      {waiting && (
        <div role="status" className="animate-pulse text-primary">
          Review {status} · Checking for updates…
        </div>
      )}
      {(p.message || data.warning) && (
        <p role="alert">{p.message || data.warning}</p>
      )}
      {r && (
        <section className="panel p-5 space-y-4 break-words">
          <div className="flex flex-wrap gap-3 items-center">
            <h2 className="text-lg font-semibold mr-auto">
              AI review · {r.score}/100
            </h2>
            {p.state === "open" && !p.draft && r.publication === "private" ? (
              <Button
                variant="outline"
                disabled={busy || waiting}
                onClick={() =>
                  run(async () => {
                    setPreview(
                      await github({
                        action: "preview",
                        ...args,
                        review: r.id,
                      }),
                    );
                    return "Check every comment before publishing.";
                  })
                }
              >
                Preview on GitHub
              </Button>
            ) : (
              <span className="muted">{r.publication}</span>
            )}
          </div>
          <p>{r.summary}</p>
          <ReviewSources id={r.id} pr />
          <p className="muted">
            {r.findings.length} findings · {breakdown(r.findings)}
          </p>
          <details className="text-sm">
            <summary>{r.files.length} files analyzed</summary>
            {r.files.map((path) => (
              <p key={path}>{path}</p>
            ))}
          </details>
          <strong>{r.recommendation}</strong>
          <ul className="list-disc pl-5 text-sm">
            {r.improvements.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
          {r.findings.map((f, i) => (
            <div key={i} className="border-t pt-4 text-sm space-y-2">
              <p className="font-semibold">
                {f.severity} · {f.title}
              </p>
              <a
                href="#patch"
                className="text-primary"
                onClick={() =>
                  select(changes.findIndex((c) => c.path === f.path))
                }
              >
                {f.path}:{f.line}
              </a>
              <p>{f.explanation}</p>
              <p>{f.suggestion}</p>
              {f.snippet && (
                <pre className="bg-muted p-3 overflow-auto rounded">
                  {f.snippet}
                </pre>
              )}
            </div>
          ))}
          {preview && (
            <div className="border rounded-lg p-4 space-y-4">
              <h3 className="font-semibold">GitHub comment preview</h3>
              <pre className="whitespace-pre-wrap text-sm">{preview.body}</pre>
              {preview.comments.map((c, i) => (
                <div key={i}>
                  <strong>
                    {c.path}:{c.line}
                  </strong>
                  <pre className="whitespace-pre-wrap text-sm">{c.body}</pre>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setPreview(undefined)}>
                  Cancel
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await github({
                        action: "publish",
                        ...args,
                        review: r.id,
                      });
                      reload();
                      return "Published to GitHub.";
                    })
                  }
                >
                  Publish comments
                </Button>
              </div>
            </div>
          )}
        </section>
      )}
      {change && (
        <section
          id="patch"
          className="grid lg:grid-cols-[240px_minmax(0,1fr)] panel overflow-hidden"
        >
          <nav
            aria-label="Changed files"
            className="p-3 overflow-auto max-h-96 space-y-1"
          >
            {changes.map((c, i) => (
              <button
                key={c.path}
                onClick={() => select(i)}
                className={
                  "text-left text-sm p-2 block w-full rounded break-all " +
                  (change === c
                    ? "text-primary bg-primary/10"
                    : "hover:bg-muted")
                }
              >
                {c.path}
              </button>
            ))}
          </nav>
          <Patch change={change} />
        </section>
      )}
    </>
  );
}
function Patch({ change: c }: { change: Change }) {
  return (
    <div className="min-w-0 border-l">
      <div className="p-3 bg-muted text-sm font-medium break-all">
        {c.path} · +{c.additions} −{c.deletions}
      </div>
      {!c.patch ? (
        <p className="muted p-5">
          Patch unavailable or excluded for size, generated content or privacy.
        </p>
      ) : (
        <pre className="overflow-auto text-xs leading-6 max-h-[65vh]">
          {parsePatch(c.patch).map(({ text, right, added }, i) => (
            <span
              key={i}
              className={
                "block w-max min-w-full pr-4 " +
                (added
                  ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                  : text.startsWith("-")
                    ? "bg-red-500/15 text-red-800 dark:text-red-300"
                    : text.startsWith("@@")
                      ? "bg-primary/10 text-primary"
                      : "")
              }
            >
              <span className="select-none text-right inline-block w-14 mr-4 opacity-70">
                {right}
              </span>
              {text}
            </span>
          ))}
        </pre>
      )}
    </div>
  );
}
