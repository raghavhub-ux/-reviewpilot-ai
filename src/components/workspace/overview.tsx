"use client";
import { PullStats } from "./pr-stats";
import { useState } from "react";
import Link from "next/link";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  Cell,
  PieChart,
  Pie,
} from "recharts";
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
import { type Report, severities as levels } from "@/lib/models";

const colors = ["#e11d48", "var(--danger)", "var(--warning)", "var(--info)"];
const tooltip = {
  background: "var(--panel)",
  border: "1px solid var(--line)",
  borderRadius: 8,
  fontSize: 12,
  color: "var(--fg)",
};
function average(items: Report[]) {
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
  const items = reports.filter(
    (r) =>
      (!repo || repo === r.repo) &&
      calendar.some((d) => d.date === new Date(r.created).toDateString()),
  );
  const series = calendar.map(({ label, date }) => {
    const group = items.filter(
      (r) => new Date(r.created).toDateString() === date,
    );
    return {
      label,
      Reviews: group.length,
      Issues: group.reduce((n, r) => n + r.findings.length, 0),
    };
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
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={series}
                margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="activity" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor="var(--brand)"
                      stopOpacity=".3"
                    />
                    <stop
                      offset="100%"
                      stopColor="var(--brand)"
                      stopOpacity="0"
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  vertical={false}
                  stroke="var(--line)"
                  strokeDasharray="4 4"
                />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tickMargin={10}
                  minTickGap={18}
                  stroke="var(--muted)"
                />
                <YAxis
                  width={26}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                  stroke="var(--muted)"
                />
                <Tooltip contentStyle={tooltip} />
                <Area
                  dataKey={metric}
                  type="monotone"
                  stroke="var(--brand)"
                  strokeWidth={2.5}
                  dot={{ fill: "var(--panel)", r: 3 }}
                  fill="url(#activity)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="panel p-5 sm:p-6 min-w-0">
          <h2 className="font-semibold">Issue severity</h2>
          <div className="relative h-40 my-2">
            {issues.length > 0 && (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={breakdown}
                    dataKey="value"
                    innerRadius={55}
                    outerRadius={70}
                    paddingAngle={3}
                    stroke="none"
                    isAnimationActive={false}
                  >
                    {breakdown.map((b) => (
                      <Cell key={b.name} fill={b.fill} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            )}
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
