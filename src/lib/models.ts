export const languages = {
  typescript: "ts",
  javascript: "js",
  python: "py",
  go: "go",
  java: "java",
  rust: "rs",
} as const;
export type Language = keyof typeof languages;
export type Severity = "High" | "Medium" | "Low";
export type Finding = {
  severity: Severity;
  line: number;
  title: string;
  detail: string;
  fix: string;
};
export type Snippet = {
  file: string;
  language: Language;
  code: string;
  repo: string;
};
export type Report = Snippet & {
  id: string;
  created: number;
  score: number;
  findings: Finding[];
};
export type Repo = { name: string; language: Language; enabled: boolean };
export type PullRequest = {
  id: number;
  title: string;
  repo: string;
  branch: string;
  author: string;
  status: "Open" | "Merged";
  source: Snippet;
};
