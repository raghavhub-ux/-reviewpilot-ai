"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import { Database, RefreshCw, Trash2 } from "lucide-react";
import { useIndexes } from "@/components/workspace/repository-context";
import { Heading } from "@/components/workspace/common";
import { Button } from "@/components/ui/button";
import type { IndexInfo } from "@/lib/rag";

function running(i: IndexInfo) {
  return ["queued", "indexing"].includes(i.latest?.status ?? "");
}
export default function Indexes() {
  const { data, error, refresh } = useIndexes();
  const [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const active = data?.indexes.some((i) => running(i) || i.pending);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(refresh, 8000);
    return () => clearInterval(timer);
  }, [active, refresh]);

  async function act(
    i: IndexInfo,
    action: "index" | "pr" | "cancel" | "delete",
  ) {
    if (
      action === "index" &&
      !confirm(
        "Index " +
          i.name +
          "? Google receives eligible source text, Pinecone stores vectors and file metadata, and Supabase stores indexed code and saved excerpts. Only continue with permission. Usage can incur charges.",
      )
    )
      return;
    if (
      action === "delete" &&
      !confirm(
        "Delete the index for " +
          i.name +
          "? This stops indexing and queues vector cleanup. Existing reviews retain their saved excerpts.",
      )
    )
      return;
    setBusy(true);
    setNotice("");
    try {
      const r = await fetch("/api/rag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repo: i.repo,
          action,
          confirm: true,
          enabled: !i.pr,
        }),
      });
      const result = await r.json();
      if (!r.ok) throw Error(result.error || "Check worker configuration.");
      setNotice(
        {
          index: "Index job queued.",
          cancel: "Indexing cancelled.",
          delete: "Index removed. Vector cleanup queued.",
          pr: "PR preference saved.",
        }[action],
      );
      refresh();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Please retry.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading
        title="Repository context"
        description="Index selected default branches for context-aware Gemini reviews."
      >
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={refresh}>
            <RefreshCw />
            Refresh status
          </Button>
          <Button asChild>
            <Link href="/repositories/automation">Connect repository</Link>
          </Button>
        </div>
      </Heading>
      <aside className="panel p-5 flex gap-4 text-sm">
        <Database className="text-primary shrink-0" size={21} />
        <div className="space-y-2">
          <strong>Choose what to share</strong>
          <p className="muted">
            Indexing sends source text to Google, vectors and file metadata to
            Pinecone, and source chunks to Supabase. Exclude private files with
            .reviewpilotignore before starting. Provider usage may incur
            charges.
          </p>
        </div>
      </aside>
      {notice && (
        <p role="status" className="text-sm bg-muted rounded-lg p-3">
          {notice}
        </p>
      )}
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <div className="panel h-28 animate-pulse p-5">Checking indexes…</div>
      ) : !data.enabled ? (
        <p className="panel p-6">
          Indexing is disabled or not configured. Follow DAY_6_SETUP.md to
          enable it. Standard reviews remain available.
        </p>
      ) : !data.indexes.length ? (
        <p className="panel p-6">
          Connect a personal repository with the GitHub App to begin.
        </p>
      ) : (
        data.indexes.map((i) => {
          const job = i.latest,
            ready = i.ready,
            working = running(i);
          return (
            <section className="panel p-5 space-y-4" key={i.repo}>
              <div className="flex gap-3 flex-wrap items-center justify-between">
                <h2 className="font-semibold break-all">{i.name}</h2>
                <span className="text-primary capitalize text-sm rounded-full bg-primary/10 py-1 px-3">
                  {i.outdated && !working && job?.status === "ready"
                    ? "Outdated"
                    : (job?.status ?? "Not indexed")}
                </span>
              </div>
              {ready && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-4 bg-muted rounded-xl">
                  {Object.entries({
                    "Active files": ready.files,
                    Chunks: ready.chunks,
                    Commit: ready.commit_sha?.slice(0, 7),
                    "Last indexed": new Date(ready.updated_at).toLocaleString(),
                  }).map(([k, v]) => (
                    <div key={k}>
                      <p className="muted">{k}</p>
                      <span className="font-semibold text-sm">{v}</span>
                    </div>
                  ))}
                </div>
              )}
              {ready && (
                <p className="muted">
                  {ready.reused} files reused.{" "}
                  {!i.access
                    ? "GitHub access or vector index unavailable."
                    : i.outdated
                      ? "Refresh to match the current default branch or model."
                      : !ready.chunks
                        ? "No eligible source found."
                        : "Ready for file reviews."}
                </p>
              )}
              {working && job && (
                <div>
                  <progress
                    className="w-full accent-primary"
                    value={job.total ? job.cursor : undefined}
                    max={job.total || 1}
                  />
                  <p className="muted">
                    {job.cursor} of {job.total} files checked · {job.chunks}{" "}
                    chunks staged. The scheduled worker continues this job.
                  </p>
                </div>
              )}
              {job?.message && (
                <p role="alert" className="text-sm">
                  {job.message}
                </p>
              )}
              {i.pending && (
                <p className="muted">Previous vectors are awaiting cleanup.</p>
              )}
              <div className="flex gap-2 flex-wrap">
                {working ? (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => act(i, "cancel")}
                  >
                    Cancel indexing
                  </Button>
                ) : (
                  <Button disabled={busy} onClick={() => act(i, "index")}>
                    {job?.status === "failed"
                      ? "Retry indexing"
                      : ready
                        ? "Refresh index"
                        : "Index repository"}
                  </Button>
                )}
                {job && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => act(i, "delete")}
                  >
                    <Trash2 />
                    Delete index
                  </Button>
                )}
                {i.usable && (
                  <Button asChild variant="ghost">
                    <Link href="/editor">Open editor →</Link>
                  </Button>
                )}
              </div>
              {(i.usable || i.pr) && (
                <label className="flex items-center text-sm gap-2">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={i.pr}
                    onChange={() => act(i, "pr")}
                  />
                  Use context for manual and automatic PR reviews when the base
                  commit matches
                </label>
              )}
            </section>
          );
        })
      )}
    </>
  );
}
