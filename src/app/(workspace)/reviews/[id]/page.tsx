"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CodeXml, Download } from "lucide-react";
import { useDemo, useSavedReport } from "@/demo/provider";
import { Heading } from "@/components/workspace/common";
import { ReviewDetail } from "@/components/workspace/review-detail";
import { Button } from "@/components/ui/button";
export default function Result() {
  const { base } = useDemo();
  const { id } = useParams();
  const { report, loading, failed } = useSavedReport(
    typeof id === "string" ? id : null,
  );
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

  if (!report)
    return (
      <Heading
        title="Review unavailable"
        description="This review was deleted or is unavailable in this workspace."
      >
        <Button asChild>
          <Link href={base + "/history"}>Review history</Link>
        </Button>
      </Heading>
    );
  const { findings, score } = report;
  const summary = [
    report.source === "gemini"
      ? "ReviewPilot AI · Gemini · " + report.model
      : "ReviewPilot AI · Demo review",
    report.repo + " / " + report.file,
    "Quality score " + score + "/100",
    ...(report.source === "gemini"
      ? [
          report.summary,
          "Time " + (report.timeComplexity ?? "N/A"),
          "Space " + (report.spaceComplexity ?? "N/A"),
        ]
      : []),
    ...findings.map((f) =>
      [
        f.severity +
          (f.line === null ? " · File-wide" : " · Line " + f.line) +
          " · " +
          f.title,
        f.detail,
        f.fix,
      ].join("\n"),
    ),
    ...(report.source === "gemini"
      ? ["Improved code", report.improvedCode]
      : []),
  ].join("\n\n");
  return (
    <>
      <Heading
        title="Review results"
        description={
          report.repo +
          " / " +
          report.file +
          " · " +
          new Date(report.created).toLocaleString()
        }
      >
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <a
              download={"reviewpilot-" + report.source + ".txt"}
              href={
                "data:text/plain;charset=utf-8," +
                encodeURIComponent(summary.toWellFormed())
              }
            >
              <Download />
              Export
            </a>
          </Button>
          <Button asChild>
            <Link href={base + "/editor?review=" + report.id}>
              <CodeXml />
              Edit code
            </Link>
          </Button>
        </div>
      </Heading>
      <ReviewDetail key={report.id} report={report} />
    </>
  );
}
