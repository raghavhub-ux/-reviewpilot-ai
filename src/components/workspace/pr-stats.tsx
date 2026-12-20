"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { browser } from "@/lib/supabase/browser";
import { reviewPath } from "@/lib/pulls";
type Row = {
  repo_id: number;
  number: number;
  score: number;
  created_at: string;
  pr_findings: { severity: string }[];
  pull_requests: { title: string; github_repositories: { full_name: string } };
};
async function history() {
  const db = browser();
  const rows: Row[] = [];
  for (let offset = 0; ; offset += 250) {
    const { data } = await db
      .from("pr_reviews")
      .select(
        "repo_id,number,score,created_at,pr_findings(severity),pull_requests(title,github_repositories(full_name))",
      )
      .order("created_at", { ascending: false })
      .order("id")
      .range(offset, offset + 249)
      .returns<Row[]>()
      .throwOnError();
    rows.push(...data);
    if (data.length < 250) return rows;
  }
}
export function PullStats() {
  const [rows, set] = useState<Row[]>(),
    [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    history()
      .then((data) => {
        if (active) set(data);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, []);
  if (failed)
    return (
      <p className="muted">
        Pull request statistics unavailable. Check migration 002.
      </p>
    );
  if (!rows)
    return (
      <div className="panel p-5 animate-pulse muted">
        Loading pull request activity…
      </div>
    );
  const counts = new Map<string, number>(),
    dates = new Map<string, number>();
  for (const r of rows) {
    const name = r.pull_requests.github_repositories.full_name;
    counts.set(name, (counts.get(name) ?? 0) + 1);
    const date = r.created_at.slice(0, 10);
    dates.set(date, (dates.get(date) ?? 0) + 1);
  }
  const findings = rows.flatMap((r) => r.pr_findings);
  const stats = [
    [
      "PRs reviewed",
      new Set(rows.map((r) => reviewPath(r.repo_id, r.number))).size,
    ],
    [
      "Average score",
      Math.round(rows.reduce((s, r) => s + r.score, 0) / rows.length),
    ],
    ["Issues", findings.length],
    ["Critical", findings.filter((f) => f.severity === "Critical").length],
  ];
  const peak = Math.max(1, ...dates.values());
  return (
    <section className="panel p-5 space-y-4">
      <div className="flex gap-3 flex-wrap justify-between">
        <h2 className="font-semibold">Pull request reviews</h2>
        <Link className="text-primary text-sm" href="/pull-requests">
          View pull requests →
        </Link>
      </div>
      {!rows.length ? (
        <p className="muted">Your first PR review will appear here.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {stats.map(([k, v]) => (
              <div key={k}>
                <p className="muted">{k}</p>
                <strong className="text-xl">{v}</strong>
              </div>
            ))}
          </div>
          <p className="muted">
            All time · Scores and findings include repeat reviews.
          </p>
          <div className="grid md:grid-cols-2 gap-6 text-sm border-t pt-4">
            <div className="space-y-2">
              <h3 className="font-medium">Most reviewed repositories</h3>
              {Array.from(counts)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 3)
                .map(([name, count]) => (
                  <p key={name} className="break-all">
                    {name} · {count}
                  </p>
                ))}
            </div>
            <div className="space-y-2">
              <h3 className="font-medium">
                Reviews by day · last 7 active days (UTC)
              </h3>
              {Array.from(dates)
                .slice(0, 7)
                .reverse()
                .map(([date, count]) => (
                  <div className="flex gap-3 items-center text-xs" key={date}>
                    {date}
                    <div className="flex-1">
                      <div
                        style={{ width: (100 * count) / peak + "%" }}
                        className="bg-primary rounded h-2"
                      />
                    </div>
                    {count}
                  </div>
                ))}
            </div>
          </div>
          <h3 className="font-medium text-sm">Recent PR reviews</h3>
          {rows.slice(0, 3).map((r, i) => (
            <Link
              className="flex justify-between text-sm gap-3 hover:text-primary"
              key={i}
              href={reviewPath(r.repo_id, r.number)}
            >
              <span className="truncate">
                {r.pull_requests.github_repositories.full_name} #{r.number} ·{" "}
                {r.pull_requests.title}
              </span>
              {r.score}/100
            </Link>
          ))}
        </>
      )}
    </section>
  );
}
