"use client";
import { PullStats } from "./pr-stats";
import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
const ActivityChart = dynamic(
  () => import("./overview-charts").then((m) => m.ActivityChart),
  {
    ssr: false,
    loading: () => (
      <div
        className="h-full animate-pulse bg-muted rounded"
        role="status"
        aria-label="Loading chart"
      />
    ),
  },
);
const SeverityChart = dynamic(
  () => import("./overview-charts").then((m) => m.SeverityChart),
  { ssr: false },
);
import {
  ArrowRight,
  FileCheck2,
  ShieldAlert,
  Gauge,
  FolderGit2,
} from "lucide-react";
import { Heading, NewReview, ReviewList } from "./common";
import { useDemo } from "@/demo/provider";
import { Button } from "@/components/ui/button";
import { severityStyle } from "../review";
import { type HistoryItem, severities as levels } from "@/lib/models";

const colors = ["#e11d48", "var(--danger)", "var(--warning)", "var(--info)"];
function average(items: HistoryItem[]) {
  return items.length
    ? Math.round(items.reduce((a, r) => a + r.score, 0) / items.length)
    : "—";
}
export function Overview({ analytics = false }: { analytics?: boolean }) {
  const { data, base } = useDemo();
  const [source, setSource] = useState(
    !base || data.reports.some((r) => r.source === "gemini")
      ? "gemini"
      : "demo",
  );
  const reports = data.reports.filter((r) => r.source === source);
  const [days, setDays] = useState(7);
  const [metric, setMetric] = useState("Reviews");
  const [repo, setRepo] = useState("");
  const calendar = Array.from({ length: days }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - days + 1 + i);
    return {
      date: date.toDateString(),
      label: date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      }),
    };
  });
  const series = calendar.map(({ label }) => ({
    label,
    Reviews: 0,
    Issues: 0,
  }));
  const byDate = new Map(calendar.map(({ date }, i) => [date, series[i]]));
  const items = reports.filter((r) => {
    if (repo && repo !== r.repo) return false;
    const bucket = byDate.get(new Date(r.created).toDateString());
    if (!bucket) return false;
    bucket.Reviews++;
    bucket.Issues += r.findings.length;
    return true;
  });
  const issues = items.flatMap((r) => r.findings);
  const breakdown = levels.map((level, i) => ({
    name: level,
    value: issues.filter((f) => f.severity === level).length,
    fill: colors[i],
  }));
  const stats = [
    { name: "Reviews", value: items.length, icon: FileCheck2 },
    { name: "Issues found", value: issues.length, icon: ShieldAlert },
    { name: "Avg. score", value: average(items), icon: Gauge },
    {
      name: base ? "Repos reviewed" : "Languages",
      value: !base
        ? new Set(items.map((r) => r.language)).size
        : new Set(items.map((r) => r.repo).filter((r) => r !== "Playground"))
            .size,
      icon: FolderGit2,
    },
  ];
  return (
    <>
      {base && !analytics && (
        <Link
          href="/demo/compare"
          className="flex flex-wrap items-center gap-2 bg-primary/5 border border-primary/20 rounded-xl p-4 text-sm hover:border-primary"
        >
          <FileCheck2 className="text-primary" size={18} />
          Sample PR #248 · Authentication{" "}
          <span className="ml-auto text-primary flex gap-2 items-center">
            Compare fixes <ArrowRight size={15} />
          </span>
        </Link>
      )}
      <Heading
        title={analytics ? "Analytics" : "Dashboard"}
        description={
          analytics
            ? "Explore issue patterns and review activity."
            : "Your code quality at a glance."
        }
      >
        <div className="flex flex-wrap gap-2">
          {base && data.reports.some((r) => r.source === "gemini") && (
            <select
              aria-label="Review source"
              className="control"
              value={source}
              onChange={(e) => {
                setSource(e.target.value);
                setRepo("");
              }}
            >
              <option value="demo">Demo data</option>
              <option value="gemini">Gemini AI</option>
            </select>
          )}
          {analytics && (
            <select
              aria-label="Repository"
              className="control"
              value={repo}
              onChange={(e) => setRepo(e.target.value)}
            >
              <option value="">All repositories</option>
              {Array.from(new Set(reports.map((r) => r.repo))).map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          )}
          <select
            aria-label="Date range"
            className="control"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {[7, 14, 30].map((v) => (
              <option key={v} value={v}>
                Last {v} days
              </option>
            ))}
          </select>
          {!analytics && <NewReview />}
        </div>
      </Heading>
      {!base && <PullStats />}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {stats.map(({ name, value, icon: Icon }) => (
          <section key={name} className="panel p-4 sm:p-5">
            <div className="flex items-center justify-between gap-1">
              <h2 className="muted max-sm:text-xs">{name}</h2>
              <Icon size={17} className="text-primary" />
            </div>
            <p className="text-3xl font-semibold mt-3 tracking-tight">
              {value}
            </p>
          </section>
        ))}
      </div>
      <div className="grid xl:grid-cols-[1.8fr_1fr] gap-5">
        <section className="panel p-4 sm:p-6 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-6">
            <h2 className="font-semibold">Review activity</h2>
            <select
              aria-label="Chart metric"
              className="control text-xs h-8"
              value={metric}
              onChange={(e) => setMetric(e.target.value)}
            >
              <option>Reviews</option>
              <option>Issues</option>
            </select>
          </div>
          <div className="h-[220px] text-xs">
            <ActivityChart metric={metric} series={series} />
          </div>
        </section>
        <section className="panel p-5 sm:p-6 min-w-0">
          <h2 className="font-semibold">Issue severity</h2>
          <div className="relative h-40 my-2">
            {issues.length > 0 && <SeverityChart breakdown={breakdown} />}
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <strong className="text-3xl font-semibold">
                {issues.length}
              </strong>
              <span className="muted text-xs">Issues</span>
            </div>
          </div>
          <div className="flex justify-around">
            {breakdown.map(({ name, value }) => (
              <div key={name} className="text-center text-sm">
                <p className={severityStyle[name].color}>{name}</p>
                <span className="font-semibold">{value}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
      {analytics ? (
        <section className="panel overflow-hidden">
          <h2 className="p-5 font-semibold border-b">Quality by repository</h2>
          {items.length === 0 && (
            <p className="p-5 muted">No reviews in this period.</p>
          )}
          {Array.from(new Set(items.map((r) => r.repo))).map((name) => {
            const reviews = items.filter((r) => r.repo === name);
            return (
              <div
                className="flex items-center p-5 gap-4 text-sm border-b last:border-0"
                key={name}
              >
                <span className="flex-1 truncate">{name}</span>
                <span className="muted">
                  {reviews.length} {reviews.length === 1 ? "review" : "reviews"}
                </span>
                <span className="font-mono text-primary">
                  {average(reviews)}/100
                </span>
              </div>
            );
          })}
        </section>
      ) : (
        <section className="panel overflow-hidden">
          <div className="px-5 py-4 flex items-center justify-between border-b">
            <h2 className="font-semibold">Recent reviews</h2>
            <Button asChild variant="ghost" size="sm">
              <Link href={base + "/history"}>
                View all <ArrowRight />
              </Link>
            </Button>
          </div>
          <ReviewList items={items.slice(0, 5)} />
        </section>
      )}
    </>
  );
}
