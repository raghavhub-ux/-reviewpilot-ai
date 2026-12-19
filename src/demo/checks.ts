import type { Snippet, Finding } from "@/lib/models";
type Rule = Omit<Finding, "line"> & { pattern: RegExp };
const rules: Rule[] = [
  {
    pattern: /\b(?:secret|password|api_?key|token)\s*[:=]\s*['"`][^'"`]+['"`]/i,
    severity: "High",
    title: "Hardcoded credential",
    detail:
      "A credential appears directly in the source. Anyone with access to the file could read it.",
    fix: "Read the value from your server’s secret store and rotate any exposed credentials.",
  },
  {
    pattern: /\bany\b/,
    severity: "Medium",
    title: "Unsafe type annotation",
    detail: "Using any bypasses type checking for this value.",
    fix: "Define a type for the expected value or narrow unknown before use.",
  },
  {
    pattern:
      /\bconsole\.log\s*\(|^\s*print\s*\(|fmt\.Println\(|System\.out\.println\(|println!\(/,
    severity: "Low",
    title: "Debug output",
    detail:
      "Debug messages can add noise or expose internal values in production logs.",
    fix: "Remove the statement or use a logger with redaction and log levels.",
  },
  {
    pattern: /\bvar\s+\w+\s*=/,
    severity: "Low",
    title: "Function-scoped variable",
    detail:
      "Function-scoped bindings can be accessed outside the block that defines them.",
    fix: "Prefer const or let for block scope.",
  },
  {
    pattern: /\bTODO\b/,
    severity: "Low",
    title: "Unfinished work",
    detail: "This comment flags a task that could be missed during review.",
    fix: "Resolve the task or link it to a tracked issue.",
  },
];
export function checkSnippet({ code, language }: Snippet) {
  const findings: Finding[] = [];
  const lines = code.split("\n");
  for (const { pattern, ...finding } of rules) {
    if (finding.title === "Unsafe type annotation" && language !== "typescript")
      continue;
    if (
      finding.title === "Function-scoped variable" &&
      !["javascript", "typescript"].includes(language)
    )
      continue;
    const index = lines.findIndex((line) => pattern.test(line));
    if (index !== -1) findings.push({ ...finding, line: index + 1 });
  }
  const weights = { Critical: 20, High: 10, Medium: 6, Low: 2 };
  return {
    findings,
    score: 100 - findings.reduce((sum, f) => sum + weights[f.severity], 0),
  };
}
