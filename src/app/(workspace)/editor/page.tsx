"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useDemo } from "@/demo/provider";
import { languages, type Snippet } from "@/lib/models";
import { examples, pulls, sample } from "@/demo/fixtures";
import { ReviewEditor } from "@/components/workspace/review-editor";
function Playground() {
  const { data, base } = useDemo();
  const params = useSearchParams();

  const repo = data.repositories.find((r) => r.name === params.get("repo"));
  const previous = data.reports.find((r) => r.id === params.get("review"));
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
