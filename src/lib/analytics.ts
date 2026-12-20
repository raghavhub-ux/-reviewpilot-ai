import { levels, type Finding } from "./pulls";

type Issue = Pick<Finding, "title" | "severity">;
export type Activity = {
  created: number;
  repo: string;
  source: "file" | "pr";
  score: number;
  findings: Issue[];
  href: string;
};

export type Filters = {
  days: 7 | 14 | 30 | 90;
  repo: string;
  source: "all" | Activity["source"];
};

export const dayMs = 86_400_000;
const day = (timestamp: number) =>
  new Date(timestamp).toISOString().slice(0, 10);
export function windowStart(now: number, days: number) {
  return Math.floor(now / dayMs) * dayMs - (days - 1) * dayMs;
}

function summarize(rows: Activity[]) {
  const counts: Record<Issue["severity"], number> = {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
    Informational: 0,
  };
  for (const row of rows)
    for (const issue of row.findings) counts[issue.severity]++;
  return {
    reviews: rows.length,
    score: rows.length
      ? Math.round(rows.reduce((sum, row) => sum + row.score, 0) / rows.length)
      : null,
    activeDays: new Set(rows.map((r) => day(r.created))).size,
    findings: Object.values(counts).reduce((a, b) => a + b, 0),
    urgent: counts.Critical + counts.High,
    pullReviews: rows.filter((r) => r.source === "pr").length,
    severity: counts,
  };
}

function recurring(rows: Activity[]) {
  // Several instances of the same finding in one submission count only once.
  const results = new Map<string, Issue & { reviews: number; href: string }>();
  for (const row of rows) {
    const seen = new Set<string>();
    for (const { title, severity } of row.findings) {
      const normalized = title.trim().replace(/\s+/g, " ").toLowerCase();
      if (!normalized) continue;
      const entry = results.get(normalized) ?? {
        title,
        severity,
        reviews: 0,
        href: row.href,
      };
      if (!seen.has(normalized)) entry.reviews++;
      seen.add(normalized);
      if (levels.indexOf(severity) < levels.indexOf(entry.severity)) {
        entry.severity = severity;
        entry.href = row.href;
      }
      results.set(normalized, entry);
    }
  }
  return [...results.values()]
    .filter((r) => r.reviews >= 2)
    .sort(
      (a, b) =>
        b.reviews - a.reviews ||
        levels.indexOf(a.severity) - levels.indexOf(b.severity) ||
        a.title.localeCompare(b.title),
    );
}

export function aggregate(rows: Activity[], filters: Filters, now: number) {
  const { days, source, repo } = filters;
  const start = windowStart(now, days);
  const available = rows.filter(
    (r) => r.created >= start - days * dayMs && r.created <= now,
  );
  const scoped = available.filter(
    (r) =>
      (!repo || repo === r.repo) && (source === "all" || source === r.source),
  );
  const current = scoped.filter((r) => r.created >= start);
  const prior = scoped.filter((r) => r.created < start);
  const groups = new Map<string, Activity[]>();
  for (const row of current) {
    const entries = groups.get(row.repo) ?? [];
    entries.push(row);
    groups.set(row.repo, entries);
  }
  const history = Array.from({ length: days }, (_, i) => {
    const from = start + i * dayMs;
    const { score, reviews, findings } = summarize(
      current.filter(
        (row) => row.created >= from && row.created < from + dayMs,
      ),
    );
    return { day: day(from), score, reviews, findings };
  });
  const repeated = recurring(current);
  return {
    start: day(start),
    end: day(now),
    days,
    repos: [...new Set(available.map((r) => r.repo))].sort(),
    current: summarize(current),
    prior: summarize(prior),
    history,
    health: [...groups]
      .map(([name, items]) => ({ name, ...summarize(items) }))
      .sort((a, b) => a.score! - b.score! || b.reviews - a.reviews),
    repeatCount: repeated.length,
    repeated: repeated.slice(0, 6),
  };
}
export type Analytics = ReturnType<typeof aggregate> & {
  prUnavailable: boolean;
};
export type Advice = { observation: string; action: string; measure: string };

// An explicit allowlist keeps user-authored text and repository names out of Gemini.
export function insightInput(report: Analytics) {
  const { current, prior, days, repeatCount } = report;
  return {
    days,
    current,
    prior,
    repeatCount,
    repositoriesOrPlaygrounds: report.health.length,
  };
}
