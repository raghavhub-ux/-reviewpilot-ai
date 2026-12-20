"use client";
import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { BookOpen, ExternalLink } from "lucide-react";
import type { Evidence, IndexList } from "@/lib/rag";

export function useIndexes() {
  const [data, setData] = useState<IndexList>();
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);
  const refresh = useCallback(() => setNonce((v) => v + 1), []);
  useEffect(() => {
    const c = new AbortController();
    fetch("/api/rag", { cache: "no-store", signal: c.signal })
      .then(async (r) => {
        const result = await r.json();
        if (!r.ok) throw Error(result.error);
        if (!c.signal.aborted) {
          setData(result);
          setError("");
        }
      })
      .catch(() => {
        if (!c.signal.aborted)
          setError(
            "Unable to check repository indexes. Check access and migrations through 005.",
          );
      });
    return () => c.abort();
  }, [nonce]);
  return { data, error, refresh };
}

export function ContextPicker({
  repo,
  value,
  onChange,
  busy,
}: {
  repo: string;
  value?: number;
  onChange: (id?: number) => void;
  busy: boolean;
}) {
  const { data, error } = useIndexes();
  const [preferred, set] = useState(0);
  const indexes =
    data?.indexes.filter(
      (i) => i.usable && (!repo.includes("/") || i.name === repo),
    ) ?? [];
  const choice =
    indexes.find((i) => i.repo === (value ?? preferred)) ?? indexes[0];
  return (
    <div className="panel p-4 text-sm flex gap-3 items-center flex-wrap">
      <label className="flex gap-2 items-center font-medium">
        <input
          type="checkbox"
          className="accent-primary"
          disabled={!choice || busy}
          checked={!!choice && choice.repo === value}
          onChange={(e) =>
            onChange(e.target.checked ? choice?.repo : undefined)
          }
        />
        Use repository context
      </label>
      {choice ? (
        <select
          aria-label="Context repository"
          disabled={busy}
          value={choice.repo}
          className="control"
          onChange={(e) => {
            const n = +e.target.value;
            set(n);
            if (value) onChange(n);
          }}
        >
          {indexes.map((i) => (
            <option key={i.repo} value={i.repo}>
              {i.name} · {i.ready?.commit_sha?.slice(0, 7)}
            </option>
          ))}
        </select>
      ) : (
        <span className="muted">
          {error ||
            (!data
              ? "Checking indexes…"
              : data.enabled
                ? "No current index available."
                : "Repository indexing is disabled.")}
        </span>
      )}
      <Link href="/repositories/context" className="text-primary ml-auto">
        Manage indexes →
      </Link>
      {value && (
        <p className="muted w-full">
          Gemini receives the review input and selected excerpts. Pinecone
          receives a search vector. References and previews are saved with the
          review.
        </p>
      )}
    </div>
  );
}

export function ReviewSources({
  id,
  pr = false,
  status,
}: {
  id: string;
  pr?: boolean;
  status?: Evidence["status"];
}) {
  const [result, set] = useState<{ id: string; e: Evidence | null }>();
  useEffect(() => {
    const c = new AbortController();
    fetch("/api/rag?review=" + encodeURIComponent(id) + (pr ? "&pr=1" : ""), {
      cache: "no-store",
      signal: c.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((e) => set({ id, e }))
      .catch(() => {
        if (!c.signal.aborted) set({ id, e: null });
      });
    return () => c.abort();
  }, [id, pr]);
  const e = result?.id === id ? result.e : undefined;
  const state = e?.status ?? status;
  return (
    <section className="panel p-5 space-y-3 text-sm">
      <h3 className="flex items-center gap-2 font-semibold">
        <BookOpen size={17} className="text-primary" />
        Repository context
      </h3>
      {e === undefined ? (
        <p className="muted">Loading references…</p>
      ) : state === "used" ? (
        <>
          <p className="muted">
            {e
              ? e.sources.length +
                " selected excerpts used. Only the retrieved portions were supplied."
              : "Context used. Saved references unavailable."}
          </p>
          {e?.sources.map((s) => (
            <details key={s.id} className="border-t pt-3">
              <summary className="cursor-pointer font-mono break-all">
                {s.id} · {s.path} · L{s.start}–{s.end}
              </summary>
              <div className="mt-3 space-y-2">
                <p className="muted break-words">
                  {s.findings.length
                    ? "Referenced by " + s.findings.join(" · ")
                    : "Retrieved for context"}
                </p>
                <pre className="bg-muted p-3 rounded-lg text-xs overflow-auto">
                  {s.text}
                </pre>
                <a
                  className="text-primary inline-flex items-center gap-2"
                  target="_blank"
                  rel="noreferrer"
                  href={
                    "https://github.com/" +
                    s.repo +
                    "/blob/" +
                    s.sha +
                    "/" +
                    s.path.split("/").map(encodeURIComponent).join("/") +
                    "#L" +
                    s.start +
                    "-L" +
                    s.end
                  }
                >
                  Open {s.sha.slice(0, 7)} on GitHub <ExternalLink size={14} />
                </a>
              </div>
            </details>
          ))}
        </>
      ) : (
        <p className="muted">
          {state === "outdated"
            ? "The index did not match this revision. Reviewed without context."
            : state === "empty"
              ? "No relevant excerpts met the threshold. Reviewed without context."
              : state === "unavailable"
                ? "Repository context was unavailable. Standard review completed."
                : "No repository context recorded."}
        </p>
      )}
    </section>
  );
}
