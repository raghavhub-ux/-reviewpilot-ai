"use client";
import { Suspense, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Play, RotateCcw } from "lucide-react";
import { Heading } from "@/components/workspace/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDemo } from "@/demo/provider";
import { languages, type Language, type Snippet } from "@/lib/models";
import { examples, pulls, sample } from "@/demo/fixtures";
import { checkSnippet } from "@/demo/checks";
const Monaco = dynamic(() => import("@/components/workspace/monaco"), {
  ssr: false,
  loading: () => <p className="p-8 muted">Loading editor…</p>,
});
function Playground() {
  const { data, update } = useDemo();
  const params = useSearchParams();
  const router = useRouter();
  const repo = data.repositories.find((r) => r.name === params.get("repo"));
  const existing =
    data.reports.find((r) => r.id === params.get("review")) ??
    pulls.find((p) => String(p.id) === params.get("pr"))?.source;
  const initial = repo?.language ?? data.language;
  const [input, setInput] = useState<Snippet>(
    existing ?? {
      repo: repo?.name ?? "Playground",
      language: initial,
      code: examples[initial],
      file:
        initial === "typescript"
          ? sample.file
          : "example." + languages[initial],
    },
  );
  const [busy, setBusy] = useState(false);
  const invalid =
    input.code.length > 50000 || input.code.split("\n").length > 2000;
  function run() {
    const id = crypto.getRandomValues(new Uint32Array(4)).join("-");
    const report = {
      ...input,
      file: input.file.trim(),
      id,
      created: Date.now(),
      ...checkSnippet(input),
      source: "demo" as const,
    };
    setBusy(true);
    update({
      reports: [report, ...data.reports].filter(
        (r, i) => i < 20 || r.id.startsWith("demo-"),
      ),
    });
    router.push("/reviews/" + id);
  }
  return (
    <>
      <Heading
        title="Code editor"
        description="Edit an example or paste a snippet. Use sample code only."
      >
        <Button
          disabled={busy || invalid || !input.file.trim() || !input.code.trim()}
          onClick={run}
        >
          <Play />
          {busy ? "Opening results…" : "Run review"}
        </Button>
      </Heading>
      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <Input
            aria-label="Filename"
            value={input.file}
            maxLength={80}
            className="w-40 flex-auto sm:flex-none font-mono"
            onChange={(e) => setInput({ ...input, file: e.target.value })}
          />
          <select
            className="control"
            aria-label="Language"
            value={input.language}
            onChange={(e) => {
              const language = e.target.value as Language;
              setInput({
                ...input,
                language,
                file:
                  (input.file.replace(/\.[^.]*$/, "") || "example") +
                  "." +
                  languages[language],
                code:
                  input.code === examples[input.language]
                    ? examples[language]
                    : input.code,
              });
            }}
          >
            {Object.keys(languages).map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
          <Button
            variant="outline"
            className="sm:ml-auto"
            onClick={() => {
              if (
                input.code !== examples[input.language] &&
                input.code.trim() &&
                !confirm("Replace the current code with the example?")
              )
                return;
              setInput({ ...input, code: examples[input.language] });
            }}
          >
            <RotateCcw />
            Load example
          </Button>
          <Button
            variant="ghost"
            onClick={() => setInput({ ...input, code: "" })}
          >
            Clear
          </Button>
        </div>
        <Monaco
          language={input.language}
          wrap={data.wrap}
          value={input.code}
          onChange={(code) => setInput((prev) => ({ ...prev, code }))}
        />
        <div className="flex gap-4 items-center p-4 muted text-xs">
          <span className="truncate">{input.repo}</span>
          <span className="ml-auto shrink-0">
            {input.code.split("\n").length} lines · {input.code.length}{" "}
            characters
          </span>
        </div>
      </div>
      {invalid && (
        <p className="text-destructive" role="alert">
          Use at most 50,000 characters and 2,000 lines.
        </p>
      )}
      <p className="muted">
        Demo reviews use local pattern checks. The last 20 submitted snippets
        are saved in this tab until you close it or reset the demo.
      </p>
    </>
  );
}
export default function Page() {
  return (
    <Suspense>
      <Playground />
    </Suspense>
  );
}
