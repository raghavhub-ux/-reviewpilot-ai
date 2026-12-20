"use client";
import { Suspense, useState, useRef, useEffect } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Play,
  RotateCcw,
  LoaderCircle,
  Sparkles,
  FlaskConical,
} from "lucide-react";
import { Heading } from "@/components/workspace/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDemo } from "@/demo/provider";
import { CopyCode } from "@/components/workspace/copy-code";
import { exceedsLimit, lineCount } from "@/lib/review-schema";
import { messages, type ReviewError } from "@/lib/review-errors";
import { analyze } from "@/lib/review-client";
import {
  languages,
  languageNames,
  type ReviewResult,
  type Report,
  type Language,
  type Snippet,
} from "@/lib/models";
import { examples, pulls, sample } from "@/demo/fixtures";
import { checkSnippet } from "@/demo/checks";
const Monaco = dynamic(() => import("@/components/workspace/monaco"), {
  ssr: false,
  loading: () => <p className="p-8 muted">Loading editor…</p>,
});
import { useGithub } from "@/components/workspace/github-client";
function Source() {
  const { base } = useDemo();
  const params = useSearchParams();
  const repo = params.get("github"),
    path = params.get("path");
  return !base && repo && path ? (
    <ImportFile key={repo + ":" + path} repo={Number(repo)} path={path} />
  ) : (
    <Playground />
  );
}
function ImportFile({ repo, path }: { repo: number; path: string }) {
  const { data, placeholder } = useGithub<Snippet>({
    action: "browse",
    repo,
    path,
  });
  return data ? (
    data.code ? (
      <>
        <p className="muted break-all">
          Imported {path} · Check for secrets before review.
        </p>
        <Playground imported={{ ...data, repo: String(repo) }} />
      </>
    ) : (
      <p>Choose a nonempty source file.</p>
    )
  ) : (
    placeholder
  );
}
function Playground({ imported }: { imported?: Snippet }) {
  const { data, update, base } = useDemo();
  const params = useSearchParams();
  const router = useRouter();
  const repo = data.repositories.find((r) => r.name === params.get("repo"));
  const previous = data.reports.find((r) => r.id === params.get("review"));
  const existing =
    imported ??
    previous ??
    (base
      ? pulls.find((p) => String(p.id) === params.get("pr"))?.source
      : undefined);
  const initial = repo?.language ?? data.language;
  const [input, setInput] = useState<Snippet>(
    existing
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
        },
  );
  const [busy, setBusy] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(
    base ? false : null,
  );

  const [error, setError] = useState<ReviewError | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    if (base) return;
    const controller = new AbortController();
    fetch("/api/review", {
      cache: "no-store",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((config) => setAvailable(config.available === true))
      .catch(() => {
        if (!controller.signal.aborted) {
          setAvailable(false);
          setError("network");
        }
      });
    return () => {
      controller.abort();
      active.current?.abort();
    };
  }, [base]);
  const live = available === true && !base;
  const invalid = exceedsLimit(input.code);
  async function run() {
    if (
      busy ||
      active.current ||
      (!base && !live) ||
      invalid ||
      !input.code.trim() ||
      !input.file.trim()
    )
      return;
    setError(null);
    setBusy(true);
    let result: ReviewResult;
    let id = crypto.randomUUID() as string,
      created = Date.now();
    if (live) {
      const request = new AbortController();
      active.current = request;
      const response = await analyze(
        input,
        AbortSignal.any([request.signal, AbortSignal.timeout(70000)]),
      );
      if (request.signal.aborted) return;
      active.current = null;
      if ("error" in response) {
        setError(response.error);
        setBusy(false);
        return;
      }
      result = response.result;
      id = response.result.id;
      created = response.result.created;
    } else {
      result = { ...checkSnippet(input), source: "demo" };
    }

    const report: Report = {
      ...input,
      ...result,
      file: input.file.trim(),
      id,
      created,
    };
    update({
      reports: [report, ...data.reports].filter(
        (r, i) => !base || i < 20 || r.id.startsWith("demo-"),
      ),
    });
    router.push(base + "/reviews/" + id);
  }
  return (
    <>
      <Heading
        title="Code editor"
        description="Paste code or explore an example. Remove secrets before reviewing."
      >
        <Button
          disabled={
            busy ||
            (!base && !live) ||
            invalid ||
            !input.file.trim() ||
            !input.code.trim()
          }
          onClick={run}
        >
          {busy ? (
            <LoaderCircle className="animate-spin" />
          ) : live ? (
            <Sparkles />
          ) : (
            <Play />
          )}
          {busy
            ? live
              ? "Analyzing…"
              : "Opening results…"
            : live
              ? "Analyze Code"
              : base
                ? "Run review"
                : "Analyze Code"}
        </Button>
      </Heading>
      <div className="flex flex-wrap gap-3 items-center">
        {base ? (
          <>
            <FlaskConical />
            <span className="muted">Demo mode · Local checks only.</span>
            <a className="text-primary" href="/editor">
              Sign in for Gemini
            </a>
          </>
        ) : (
          <>
            <Sparkles />
            <span className="muted">
              {available === null
                ? "Checking Gemini availability…"
                : live
                  ? "Analyze Code sends code and language to Google Gemini. Both code versions, filename and findings are saved in your account until deleted."
                  : "Gemini unavailable. Check your session and server configuration."}
            </span>
            <a href="/demo/editor" className="text-primary">
              Open local demo
            </a>
          </>
        )}
      </div>
      {busy && live && (
        <div
          className="panel flex flex-wrap gap-3 items-center p-4 border-primary/40"
          role="status"
        >
          <LoaderCircle className="text-primary animate-spin" size={18} />
          <span className="text-sm">Gemini is reviewing your code…</span>
          <Button
            size="sm"
            variant="outline"
            className="ml-auto"
            onClick={() => {
              active.current?.abort();
              active.current = null;
              setBusy(false);
            }}
          >
            Cancel
          </Button>
        </div>
      )}
      {error && (
        <p
          className="panel p-4 text-sm text-destructive border-destructive/40"
          role="alert"
        >
          {messages[error]}
        </p>
      )}
      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <Input
            disabled={busy}
            aria-label="Filename"
            value={input.file}
            maxLength={80}
            className="w-40 flex-auto sm:flex-none font-mono"
            onChange={(e) => setInput({ ...input, file: e.target.value })}
          />
          <select
            disabled={busy}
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
              <option key={l} value={l}>
                {languageNames[l as Language]}
              </option>
            ))}
          </select>
          <Button
            disabled={busy}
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
          <CopyCode code={input.code} />
          <Button
            disabled={busy}
            variant="ghost"
            onClick={() => setInput({ ...input, code: "" })}
          >
            Clear
          </Button>
        </div>
        <Monaco
          language={input.language}
          wrap={data.wrap}
          readOnly={busy}
          value={input.code}
          onChange={(code) => setInput((prev) => ({ ...prev, code }))}
        />
        <div className="flex gap-4 items-center p-4 muted text-xs">
          <span className="truncate">{input.repo}</span>
          <span className="ml-auto shrink-0">
            {lineCount(input.code)} lines · {input.code.length} characters
          </span>
        </div>
      </div>
      {invalid && (
        <p className="text-destructive" role="alert">
          {messages.too_large}
        </p>
      )}
      {!input.code.trim() && (
        <p className="muted" role="status">
          Enter code or load an example to start a review.
        </p>
      )}
      {!input.file.trim() && (
        <p className="muted" role="status">
          Enter a filename to continue.
        </p>
      )}
      <p className="muted">
        {base
          ? "This tab keeps up to 20 local reviews. Clear them in Settings."
          : "Delete stored reviews from History."}{" "}
        ReviewPilot never runs your code.
      </p>
    </>
  );
}
export default function Page() {
  return (
    <Suspense>
      <Source />
    </Suspense>
  );
}
