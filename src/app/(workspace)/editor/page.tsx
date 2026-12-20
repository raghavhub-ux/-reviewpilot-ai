"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useDemo, useSavedReport } from "@/demo/provider";
import { languages, type Snippet } from "@/lib/models";
import { examples, pulls, sample } from "@/demo/fixtures";
import { ReviewEditor } from "@/components/workspace/review-editor";
function Playground() {
  const { data, base } = useDemo();
  const params = useSearchParams();

  const repo = data.repositories.find((r) => r.name === params.get("repo"));
  const {
    report: previous,
    loading,
    failed,
  } = useSavedReport(params.get("review"));
  if (loading)
    return (
      <div className="panel animate-pulse p-6" role="status">
        Loading saved code…
      </div>
    );
  if (failed)
    return (
      <div className="panel p-6" role="alert">
        Could not load saved code.{" "}
        <button onClick={() => location.reload()}>Retry</button>
      </div>
    );
  if (params.has("review") && !previous)
    return (
      <p role="alert">Review unavailable. Open a saved review from History.</p>
    );
  const existing =
    previous ??
    (base
      ? pulls.find((p) => String(p.id) === params.get("pr"))?.source
      : undefined);
  const initial = repo?.language ?? data.language;
  const initialInput: Snippet = existing
    ? {
        language: existing.language,
        file: existing.file,
        code: existing.code,
        repo: existing.repo,
      }
    : {
        repo: repo?.name ?? "Playground",
        language: initial,
        code: examples[initial],
        file:
          initial === "typescript"
            ? sample.file
            : "example." + languages[initial],
      };
  return <ReviewEditor key={params.toString()} initialInput={initialInput} />;
}
export default function Page() {
  return (
    <Suspense>
      <Playground />
    </Suspense>
  );
}
