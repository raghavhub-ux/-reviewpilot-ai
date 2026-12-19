"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CodeXml, Download } from "lucide-react";
import { useDemo } from "@/demo/provider";
import { Heading } from "@/components/workspace/common";
import { CodeView, Findings } from "@/components/review";
import { Button } from "@/components/ui/button";
export default function Result() {
  const { data } = useDemo();
  const { id } = useParams();
  const report = data.reports.find((r) => r.id === id);
  if (!report)
    return (
      <Heading
        title="Review unavailable"
        description="This result is no longer in this browser session."
      >
        <Button asChild>
          <Link href="/history">Review history</Link>
        </Button>
      </Heading>
    );
  const { findings, score } = report;
  const summary = [
    "ReviewPilot AI · Demo review",
    report.repo + " / " + report.file,
    "Sample score " + score + "/100",
    ...findings.map((f) =>
      [
        f.severity + " · Line " + f.line + " · " + f.title,
        f.detail,
        f.fix,
      ].join("\n"),
    ),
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
              download="reviewpilot-demo.txt"
              href={
                "data:text/plain;charset=utf-8," + encodeURIComponent(summary)
              }
            >
              <Download />
              Export
            </a>
          </Button>
          <Button asChild>
            <Link href={"/editor?review=" + report.id}>
              <CodeXml />
              Edit code
            </Link>
          </Button>
        </div>
      </Heading>
      <div className="panel p-5 flex flex-wrap gap-5 items-center">
        <div className="flex items-baseline">
          <span className="font-semibold text-4xl text-primary">{score}</span>
          <span className="muted">/100</span>
        </div>
        <div>
          <h2 className="font-semibold">Demo quality score</h2>
          <p className="muted">
            Illustrative local checks only. Verify each suggestion manually.
          </p>
        </div>
      </div>
      <div className="grid xl:grid-cols-[55%_1fr] gap-5 items-start">
        <section className="panel overflow-hidden min-w-0">
          <h2 className="p-4 font-mono text-sm border-b truncate">
            {report.file}
          </h2>
          <CodeView source={report} findings={findings} />
        </section>
        <section className="panel p-4 sm:p-5">
          <h2 className="font-semibold mb-4">Findings ({findings.length})</h2>
          <Findings items={findings} />
        </section>
      </div>
    </>
  );
}
