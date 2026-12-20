export const languages = {
  typescript: "ts",
  javascript: "js",
  python: "py",
  go: "go",
  java: "java",
  rust: "rs",
  c: "c",
  cpp: "cpp",
} as const;
export type Language = keyof typeof languages;
export const languageNames: Record<Language, string> = {
  typescript: "TypeScript",
  javascript: "JavaScript",
  python: "Python",
  go: "Go",
  java: "Java",
  rust: "Rust",
  c: "C",
  cpp: "C++",
};
export const severities = ["Critical", "High", "Medium", "Low"] as const;
export type Severity = (typeof severities)[number];
export type Finding = {
  severity: Severity;
  line: number | null;
  title: string;
  detail: string;
  fix: string;
};
export type ReviewInput = { language: Language; code: string };
export type Snippet = ReviewInput & { file: string; repo: string };
export type Analysis = {
  score: number;
  findings: Finding[];
  summary: string;
  improvedCode: string;
  timeComplexity: string | null;
  spaceComplexity: string | null;
};
export type ReviewResult =
  | ({
      source: "gemini";
      model: string;
      contextStatus?: import("./rag").Evidence["status"];
    } & Analysis)
  | ({ source: "demo" } & Pick<Analysis, "score" | "findings">);
export type Report = Snippet & { id: string; created: number } & ReviewResult;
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

// Lists do not need source, fixes or the model response body.
export type ReviewSummary = Pick<
  Report,
  "id" | "repo" | "file" | "language" | "created" | "score"
> & {
  source: "gemini";
  summary: string;
  findings: Pick<Finding, "severity" | "title">[];
};
export type HistoryItem = ReviewSummary | Report;
