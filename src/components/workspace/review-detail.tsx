"use client";
import { ReviewSources } from "./repository-context";
import { useState } from "react";
import dynamic from "next/dynamic";
import { GitCompareArrows } from "lucide-react";
import { CodeView, Findings } from "@/components/review";
import { severities, type Report } from "@/lib/models";
import { Button } from "../ui/button";
import { CopyCode } from "./copy-code";

const Comparison = dynamic(
  () => import("./monaco").then((module) => module.Comparison),
  {
    ssr: false,
    loading: () => <p role="status" className="p-6 muted">Loading comparison…</p>,
  },
);
export function ReviewDetail({ report }: { report: Report }) {
  const [filter, setFilter] = useState("");
  const [compare, setCompare] = useState(false);
  const ai = report.source === "gemini";
  const findings = report.findings.filter(
    (f) => !filter || f.severity === filter,
  );
  return (
    <>
      <section className="panel p-5 sm:p-6 flex flex-wrap gap-5 items-start [overflow-wrap:anywhere]">
        <div className="min-w-24">
          <div className="flex items-baseline">
            <span className="font-semibold text-4xl text-primary">
              {report.score}
            </span>
            <span className="muted">/100</span>
          </div>
          <p className="muted mt-1 text-xs">Quality score</p>
        </div>
        <div className="flex-1 min-w-[190px]">
          <h2 className="font-semibold">
            {ai ? "Gemini AI · " + report.model : "Demo review · Local checks"}
          </h2>
          <p className="muted mt-1.5 whitespace-pre-wrap leading-relaxed">
            {ai
              ? report.summary
              : "Illustrative local checks only. No AI analysis was performed."}
          </p>
          {ai && (
            <div className="flex flex-wrap gap-x-6 gap-y-2 mt-4 text-sm">
              <p>
                Time{" "}
                <span className="ml-1 font-mono text-primary">
                  {report.timeComplexity ?? "N/A"}
                </span>
              </p>
              <p>
                Space{" "}
                <span className="ml-1 font-mono text-primary">
                  {report.spaceComplexity ?? "N/A"}
                </span>
              </p>
            </div>
          )}
        </div>
      </section>
      {ai && <ReviewSources id={report.id} status={report.contextStatus} />}
      <div className="grid xl:grid-cols-[minmax(0,55%)_minmax(0,1fr)] gap-5 items-start">
        <section className="panel min-w-0 overflow-hidden">
          <div className="flex items-center p-3 gap-2 border-b justify-between">
            <h2 className="font-mono truncate text-sm pl-1">{report.file}</h2>
            <CopyCode label="original code" code={report.code} />
          </div>
          <CodeView source={report} findings={findings} />
        </section>
        <section className="panel min-w-0 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-4 flex-wrap">
            <h2 className="font-semibold">Findings ({findings.length})</h2>
            <select
              aria-label="Issue severity"
              className="control text-xs"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="">All severities</option>
              {severities.map((level) => (
                <option key={level}>{level}</option>
              ))}
            </select>
          </div>
          {findings.length ? (
            <Findings key={filter} items={findings} />
          ) : filter ? (
            <p className="muted">No {filter.toLowerCase()} severity issues.</p>
          ) : ai ? (
            <p className="muted">
              Gemini reported no findings. Verify the code independently.
            </p>
          ) : (
            <Findings items={[]} />
          )}
        </section>
      </div>
      {ai && (
        <section className="panel overflow-hidden min-w-0">
          <div className="p-4 border-b flex flex-wrap gap-3 items-center">
            <h2 className="font-semibold mr-auto">
              {compare ? "Original vs improved" : "Improved code"}
            </h2>
            <Button
              size="sm"
              variant="outline"
              aria-pressed={compare}
              onClick={() => setCompare(!compare)}
            >
              <GitCompareArrows />
              {compare ? "Show improved" : "Compare changes"}
            </Button>
            <CopyCode code={report.improvedCode} label="improved code" />
          </div>
          {compare ? (
            <Comparison
              original={report.code}
              improved={report.improvedCode}
              language={report.language}
            />
          ) : (
            <CodeView
              source={{ ...report, code: report.improvedCode }}
              findings={[]}
            />
          )}
          <p className="muted border-t px-4 py-3 text-xs">
            AI suggestions can be incorrect. Check the changes and run your own
            tests before using them.
          </p>
        </section>
      )}
    </>
  );
}
