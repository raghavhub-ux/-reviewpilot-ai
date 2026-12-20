"use client";
import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  GitPullRequest,
  GitBranch,
  CheckCircle2,
  ScanLine,
} from "lucide-react";
import { CodeView, Findings } from "./review";
import { pulls, sample } from "@/demo/fixtures";
import { checkSnippet } from "@/demo/checks";

const repaired = {
  ...sample,
  code: sample.code
    .replace(
      "const secret = 'demo-secret'",
      'const secret = requireSecret("JWT_SECRET")',
    )
    .replace("user: any", "user: { id: string }")
    .replace("  console.log('Authenticated', account.id)\n", "")
    .replace(
      "import { db } from './database'",
      "import { db } from './database'\nimport { requireSecret } from './config'",
    ),
};
export function Walkthrough() {
  const [fixed, setFixed] = useState(false);
  const source = fixed ? repaired : sample;
  const { score, findings } = checkSnippet(source);
  return (
    <section className="preview" aria-label="Sample pull request review">
      <div className="preview-bar">
        <Link
          href="/demo/pull-requests"
          className="inline-flex items-center gap-2 hover:text-primary"
        >
          <GitPullRequest size={18} className="text-primary" />
          {sample.repo}{" "}
          <span className="text-muted-foreground">#{pulls[0].id}</span>
        </Link>
        <span className="hidden md:inline-flex items-center gap-2 text-muted-foreground font-mono text-xs">
          <GitBranch size={14} />
          {pulls[0].branch}
        </span>
        <span className="ml-auto hidden sm:flex items-center gap-2 text-primary text-xs">
          <CheckCircle2 size={15} /> Review complete
        </span>
        <Link
          href="/demo/editor?pr=248"
          aria-label="Open this pull request in the editor"
          className="max-sm:ml-auto p-2 hover:text-primary"
        >
          <ArrowUpRight size={18} />
        </Link>
      </div>
      <div className="grid lg:grid-cols-[55%_45%]">
        <div className="min-w-0 lg:border-r">
          <div className="flex items-center px-4 sm:px-6 gap-2 h-14 border-b">
            <span className="bg-blue-600 text-white rounded-xs text-[10px] font-bold px-1">
              TS
            </span>
            <span className="text-sm font-mono">{source.file}</span>
            <div
              role="group"
              aria-label="Compare code"
              className="ml-auto flex p-1 rounded-lg bg-muted text-xs"
            >
              {["Before", "After"].map((s, i) => (
                <button
                  key={s}
                  aria-pressed={fixed === !!i}
                  className="rounded-md px-3 py-1.5 font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm hover:text-primary"
                  onClick={() => setFixed(!!i)}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          <CodeView source={source} findings={findings} />
        </div>
        <div className="min-w-0 border-t lg:border-0 p-4 sm:p-6">
          <div className="flex gap-2 items-center mb-5">
            <ScanLine className="text-primary" size={21} />
            <h2 className="font-semibold text-lg tracking-tight">
              Review summary
            </h2>
            <div
              aria-live="polite"
              className="ml-auto flex gap-2 items-center font-mono font-medium"
            >
              <svg
                aria-hidden
                width="30"
                height="30"
                viewBox="0 0 36 36"
                className="-rotate-90"
              >
                <circle
                  cx="18"
                  cy="18"
                  r="15"
                  fill="none"
                  stroke="var(--line)"
                  strokeWidth="4"
                />
                <circle
                  cx="18"
                  cy="18"
                  r="15"
                  pathLength="100"
                  strokeDasharray={score + " 100"}
                  fill="none"
                  stroke="var(--brand)"
                  strokeLinecap="round"
                  strokeWidth="4"
                  className="transition-all duration-500"
                />
              </svg>
              <span>
                {score}
                <span className="text-xs text-muted-foreground">/100</span>
              </span>
            </div>
          </div>
          <div key={source.code} className="enter">
            <Findings items={findings} />
            {fixed && (
              <div className="text-sm leading-6 mt-5">
                <h3 className="font-semibold">What changed</h3>
                <p className="mt-1 text-muted-foreground">
                  The example now loads the signing key from a server
                  configuration helper, checks the ID type at compile time and
                  removes the debug log. It assumes the helper rejects missing
                  secrets. Rotate the old key separately.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="preview-bar border-t border-b-0 flex-wrap">
        <span className="text-muted-foreground text-xs">
          Demo · Local checks only
        </span>
        <Link
          href="/demo/editor"
          className="ml-auto inline-flex items-center gap-1 text-primary hover:underline"
        >
          Try the editor <ArrowUpRight size={16} />
        </Link>
      </div>
    </section>
  );
}
