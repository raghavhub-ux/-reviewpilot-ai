"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  RefreshCw,
  Sparkles,
  Printer,
  ArrowUpRight,
  ChartNoAxesCombined,
} from "lucide-react";
import {
  ComposedChart,
  Line,
  Bar,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import { levels } from "@/lib/pulls";
import type { Advice, Analytics, Filters } from "@/lib/analytics";
import { Button } from "@/components/ui/button";
import { Heading, NewReview } from "./common";
import "./analytics.css";

const severityColor = [
  "#ec4966",
  "var(--danger)",
  "var(--warning)",
  "var(--info)",
  "var(--muted)",
];
type Report = { data: Analytics; enabled: boolean; advice?: Advice };
const sourceName = {
  all: "All reviews",
  file: "File reviews",
  pr: "Pull request reviews",
};

function Metrics({ report }: { report: Analytics }) {
  const { current, prior } = report;
  const stats = [
    ["Avg. score", "score"],
    ["Reviews", "reviews"],
    ["Active days", "activeDays"],
    ["High + critical", "urgent"],
  ] as const;
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 tabular-nums">
      {stats.map(([label, key]) => {
        const value = current[key],
          old = prior[key];
        const delta =
          value !== null && old !== null && prior.reviews ? value - old : null;
        return (
          <div className="panel p-4 md:p-5" key={key}>
            <div className="muted">{label}</div>
            <div className="font-semibold text-3xl my-2 tracking-tight">
              {value}
              {key === "score" && (
                <span className="text-sm text-muted-foreground font-normal">
                  {" "}
                  / 100
                </span>
              )}
            </div>
            <div className="text-xs text-muted-foreground">
              {delta === null ? (
                "No prior reviews"
              ) : (
                <>
                  <span
                    className={
                      delta !== 0 && (key === "score" || key === "urgent")
                        ? (key === "score" ? delta > 0 : delta < 0)
                          ? "text-primary"
                          : "text-destructive"
                        : ""
                    }
                  >
                    {delta === 0 ? "No change" : (delta > 0 ? "+" : "") + delta}
                  </span>{" "}
                  vs prior {report.days} days
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
function Trend({ report }: { report: Analytics }) {
  return (
    <section className="panel min-w-0 p-5">
      <h2 className="font-semibold">Quality over time</h2>
      <div className="flex flex-wrap gap-4 mt-2 mb-5 text-xs text-muted-foreground">
        <span>
          <span className="inline-block rounded-full bg-primary size-2 mr-1" />
          Daily score · left
        </span>
        <span>
          <span className="inline-block rounded-sm bg-info size-2 mr-1" />
          Reviews · right
        </span>
      </div>
      <div className="h-52 text-xs">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart
            data={report.history}
            margin={{ top: 5, right: 0, left: 0, bottom: 0 }}
          >
            <CartesianGrid
              vertical={false}
              strokeDasharray="4 4"
              stroke="var(--line)"
            />
            <XAxis
              dataKey="day"
              tickFormatter={(s: string) => s.slice(5)}
              axisLine={false}
              tickLine={false}
              minTickGap={16}
              stroke="var(--muted)"
            />
            <YAxis
              yAxisId="score"
              domain={[0, 100]}
              axisLine={false}
              tickLine={false}
              width={32}
              stroke="var(--muted)"
            />
            <YAxis
              yAxisId="count"
              orientation="right"
              allowDecimals={false}
              axisLine={false}
              tickLine={false}
              width={28}
              stroke="var(--muted)"
            />
            <Tooltip
              contentStyle={{
                background: "var(--panel)",
                border: "1px solid var(--line)",
                borderRadius: 8,
              }}
              cursor={{ fill: "var(--surface)" }}
            />
            <Bar
              yAxisId="count"
              dataKey="reviews"
              name="Reviews"
              fill="var(--info)"
              fillOpacity={0.38}
              maxBarSize={30}
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
            />
            <Line
              yAxisId="score"
              dataKey="score"
              name="Score"
              stroke="var(--brand)"
              strokeWidth={2.5}
              dot={{ r: 3, fill: "var(--panel)" }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <details className="text-xs text-muted-foreground print:hidden">
        <summary>Daily data (UTC)</summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <thead>
            <tr>
              <th>Date</th>
              <th>Score</th>
              <th>Reviews</th>
              <th>Findings</th>
            </tr>
          </thead>
          <tbody>
            {report.history.map((row) => (
              <tr key={row.day}>
                <td>{row.day}</td>
                <td>{row.score ?? "—"}</td>
                <td>{row.reviews}</td>
                <td>{row.findings}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
function Findings({ report }: { report: Analytics }) {
  const { current } = report;
  return (
    <section className="panel p-5 min-w-0">
      <h2 className="font-semibold">Findings by severity</h2>
      <p className="mt-1 muted">
        {current.findings} total ·{" "}
        {(current.findings / current.reviews).toFixed(1)} per review
      </p>
      <div className="mt-5 grid gap-3">
        {levels.map((name, i) => {
          const count = current.severity[name];
          return (
            <div key={name}>
              <div className="flex items-center justify-between text-sm">
                <span>{name}</span>
                <strong className="tabular-nums font-medium">{count}</strong>
              </div>
              <div className="mt-1 rounded-full h-1.5 bg-muted">
                <div
                  className="rounded-full h-full"
                  style={{
                    background: severityColor[i],
                    width: (count * 100) / Math.max(1, current.findings) + "%",
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Health({ report }: { report: Analytics }) {
  return (
    <section className="panel">
      <div className="p-5">
        <h2 className="font-semibold">Repository health</h2>
        <p className="muted mt-1">
          Mean score for reviewed files and pull requests in the selection. Each
          review counts once.
        </p>
      </div>
      <div className="divide-y border-t">
        {report.health.map((row) => (
          <div
            key={row.name}
            className="health-entry px-5 py-4 flex items-center gap-4"
          >
            <div className="min-w-0 flex-1">
              <h3 className="font-medium text-sm break-all">{row.name}</h3>
              <p className="text-xs text-muted-foreground mt-1">
                {row.reviews - row.pullReviews} file reviews · {row.pullReviews}{" "}
                PR reviews · {row.urgent} high or critical
              </p>
            </div>
            <div className="w-24 sm:w-40 text-right">
              <span className="font-semibold tabular-nums">
                {row.score}
                <span className="text-muted-foreground text-xs"> / 100</span>
              </span>
              <div className="h-1.5 mt-1.5 bg-muted rounded-full">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: row.score + "%" }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
function Recurring({ report }: { report: Analytics }) {
  return (
    <section className="panel p-5 space-y-3">
      <h2 className="font-semibold">Recurring findings</h2>
      {!report.repeatCount ? (
        <p className="muted">
          No finding title appears in two separate reviews in this selection.
        </p>
      ) : (
        <>
          <p className="muted">
            Showing {report.repeated.length} of {report.repeatCount} repeated
            titles. Open a review to check whether the issue still applies.
          </p>
          {report.repeated.map((row) => (
            <Link
              href={row.href}
              key={row.title}
              className="health-entry flex gap-3 items-center border-t pt-3 text-sm hover:text-primary"
            >
              <span className="flex-1 [overflow-wrap:anywhere]">
                {row.title}
                <span className="block text-muted-foreground text-xs mt-1">
                  {row.severity} · {row.reviews} reviews
                </span>
              </span>
              <ArrowUpRight className="text-primary shrink-0" size={16} />
            </Link>
          ))}
        </>
      )}
    </section>
  );
}

function ReportView({
  filters,
  change,
}: {
  filters: Filters;
  change: (f: Filters) => void;
}) {
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const active = useRef<AbortController | null>(null);
  const url =
    "/api/analytics?" +
    new URLSearchParams({ ...filters, days: String(filters.days) });
  useEffect(() => {
    const request = new AbortController();
    fetch(url, { cache: "no-store", signal: request.signal })
      .then(async (r) => {
        const data = await r.json();
        if (!request.signal.aborted) {
          if (r.ok) setReport(data);
          else setError(data.error);
        }
      })
      .catch(() => {
        if (!request.signal.aborted)
          setError("Analytics unavailable. Check your connection.");
      })
      .finally(() => {
        if (!request.signal.aborted) setBusy(false);
      });
    return () => {
      request.abort();
      active.current?.abort();
    };
  }, [url]);
  async function generate() {
    if (busy || active.current) return;
    const request = new AbortController();
    active.current = request;
    setBusy(true);
    setError("");
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "X-ReviewPilot-Action": "insight" },
        signal: request.signal,
      });
      const data = await r.json();
      if (!request.signal.aborted) {
        if (r.ok) setReport(data);
        else setError(data.error);
      }
    } catch {
      if (!request.signal.aborted)
        setError("Unable to reach Gemini. Check your connection.");
    } finally {
      active.current = null;
      if (!request.signal.aborted) setBusy(false);
    }
  }
  const data = report?.data;
  const advice = report?.advice;
  return (
    <div className="analytics-report space-y-5">
      <Heading
        title="Analytics"
        description="Review activity, quality scores and recurring issues."
      >
        <Button
          className="print:hidden"
          variant="outline"
          onClick={() => window.print()}
          disabled={!data?.current.reviews || busy}
        >
          <Printer />
          Print / Save PDF
        </Button>
      </Heading>
      <div className="flex gap-2 flex-wrap print:hidden">
        <select
          className="control min-w-0"
          aria-label="Review source"
          value={filters.source}
          onChange={(e) =>
            change({
              ...filters,
              repo: "",
              source: e.target.value as Filters["source"],
            })
          }
        >
          {Object.entries(sourceName).map(([k, name]) => (
            <option key={k} value={k}>
              {name}
            </option>
          ))}
        </select>
        <select
          className="control min-w-0 sm:max-w-xs"
          aria-label="Repository"
          value={filters.repo}
          onChange={(e) => change({ ...filters, repo: e.target.value })}
        >
          <option value="">All repositories</option>
          {Array.from(new Set([...(data?.repos ?? []), filters.repo]))
            .filter(Boolean)
            .map((name) => (
              <option key={name}>{name}</option>
            ))}
        </select>
        <select
          className="control min-w-0"
          aria-label="Date range"
          value={filters.days}
          onChange={(e) =>
            change({
              ...filters,
              days: Number(e.target.value) as Filters["days"],
            })
          }
        >
          {[7, 14, 30, 90].map((n) => (
            <option value={n} key={n}>
              Last {n} days
            </option>
          ))}
        </select>
        <Button
          variant="ghost"
          aria-label="Refresh analytics"
          title="Refresh analytics"
          size="icon"
          onClick={() => change(filters)}
          disabled={busy}
        >
          <RefreshCw />
        </Button>
      </div>
      {busy && !data && (
        <div role="status" className="panel animate-pulse p-8 muted">
          Loading saved reviews…
        </div>
      )}
      {!data && error && (
        <p className="text-destructive" role="alert">
          {error}
        </p>
      )}
      {data && (
        <>
          <p className="text-xs text-muted-foreground break-all">
            {filters.repo || "All repositories"} · {sourceName[filters.source]}{" "}
            · {data.start} – {data.end} UTC · Includes today so far
          </p>
          {data.prUnavailable && (
            <p className="muted" role="status">
              Showing file reviews only. Pull request history is unavailable.
            </p>
          )}
          {!data.current.reviews ? (
            <section className="panel py-14 px-5 text-center space-y-4">
              <ChartNoAxesCombined className="mx-auto text-primary" size={32} />
              <h2 className="font-semibold">No reviews in this selection</h2>
              <p className="muted">
                Choose another period or submit your first review.
              </p>
              <NewReview />
            </section>
          ) : (
            <>
              <Metrics report={data} />
              <div className="analytics-grid grid gap-4 lg:grid-cols-[1.7fr_1fr]">
                <Trend report={data} />
                <Findings report={data} />
              </div>
              <section className="panel p-5 border-primary/30 space-y-4">
                <div className="flex gap-4 items-start flex-wrap">
                  <div className="flex-1 min-w-[min(220px,100%)]">
                    <h2 className="font-semibold flex items-center gap-2">
                      <Sparkles className="text-primary" size={17} />
                      Gemini insights
                    </h2>
                    <p className="muted mt-2 print:hidden">
                      {report.enabled
                        ? "Send only aggregate metrics to Gemini. One credit per successful insight when billing is enabled."
                        : "Gemini is unavailable. Your analytics remain accessible."}
                    </p>
                  </div>
                  <Button
                    className="print:hidden"
                    disabled={busy || !report.enabled}
                    onClick={generate}
                  >
                    {busy
                      ? "Generating…"
                      : advice
                        ? "Generate again"
                        : "Generate insight"}
                  </Button>
                </div>
                {error && (
                  <p
                    role="alert"
                    className="text-destructive text-sm print:hidden"
                  >
                    {error}
                  </p>
                )}
                {advice ? (
                  <div className="grid md:grid-cols-3 gap-4 text-sm leading-relaxed [overflow-wrap:anywhere]">
                    {[
                      ["Observation", advice.observation],
                      ["Next step", advice.action],
                      ["How to check", advice.measure],
                    ].map(([key, value]) => (
                      <div key={key}>
                        <h3 className="text-primary font-medium mb-1">{key}</h3>
                        <p>{value}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="border-t pt-3 text-sm">
                    <strong>Suggested next step · </strong>
                    {data.current.urgent
                      ? "Check the high and critical findings first. Add a regression test for each confirmed defect."
                      : data.repeatCount
                        ? "Pick a recurring finding and add a project check to catch it before review."
                        : "Review a related file or pull request to compare results over time."}
                  </p>
                )}
              </section>
              <Health report={data} />
              <Recurring report={data} />
            </>
          )}
        </>
      )}
    </div>
  );
}
export function AccountAnalytics() {
  const [filters, setFilters] = useState<Filters>({
    days: 7,
    repo: "",
    source: "all",
  });
  const [version, setVersion] = useState(0);
  return (
    <ReportView
      key={version}
      filters={filters}
      change={(f) => {
        setFilters(f);
        setVersion((v) => v + 1);
      }}
    />
  );
}
