export const levels = [
  "Critical",
  "High",
  "Medium",
  "Low",
  "Informational",
] as const;
export type Repository = { id: number; full_name: string; automatic: boolean };
export type Pull = {
  number: number;
  title: string;
  body: string;
  state: string;
  draft: boolean;
  author: string;
  avatar: string;
  head: string;
  base: string;
  sha: string;
  base_sha: string;
  created: string;
  updated: string;
  files: number;
  additions: number;
  deletions: number;
  status?: string;
  score?: number;
  message?: string;
};
export type Change = {
  path: string;
  patch: string;
  // Why the change is not sent for review.
  withheld?: "sensitive" | "path" | "size";
  additions: number;
  deletions: number;
};
export type Finding = {
  path: string;
  line: number;
  severity: (typeof levels)[number];
  title: string;
  explanation: string;
  suggestion: string;
  snippet: string | null;
};
export type Result = {
  score: number;
  summary: string;
  recommendation: string;
  improvements: string[];
  findings: Finding[];
};
export type Review = Result & {
  id: string;
  files: string[];
  publication: string;
  created_at: string;
};
export type Detail = {
  pull: Pull;
  changes: Change[];
  review: Review | null;
  warning?: string;
  preview?: {
    body: string;
    comments: { path: string; line: number; body: string }[];
  };
};
export const reviewPath = (repo: number, n: number) =>
  "/pull-requests/" + repo + "/" + n;
export function breakdown(findings: Finding[]) {
  return levels
    .map(
      (level) =>
        level + " " + findings.filter((f) => f.severity === level).length,
    )
    .join(" · ");
}
