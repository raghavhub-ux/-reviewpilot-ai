import { z } from "zod";
import { levels, type Change } from "@/lib/pulls";

export function safePath(path: string) {
  return !/(^|\/)(\.|vendor\/|dist\/|build\/|coverage\/|node_modules\/|target\/|__pycache__\/)|(?:secret|credential|private[-_]?key|password|id_rsa|generated|\.min\.|\.lock$|lock\.json$|lock\.yaml$|\.(pem|p12|key|pfx|map|crt|jks|der|env|sqlite|db)$)|[\x00-\x1f]/i.test(
    path,
  );
}
// Assigned values that only reference a secret: an env lookup, a type or a
// call without arguments. They must end the statement, so a literal fallback
// such as `process.env.X || "abc123"` is still caught.
const reference =
  /(?!(?:process\.env\.\w+|string|number|boolean|undefined|unknown|(?:await\s+)?[A-Za-z_$][\w$.]*\(\))[ \t]*(?:[;,)}]|\r?$))/
    .source;
const secrets = [
  /-----BEGIN .*PRIVATE KEY/i,
  new RegExp(
    `(?:api[_-]?key|token|secret|password|passwd|authorization|access_key|database_url)["']?\\s*[:=]\\s*${reference}["'\`]?[^\\s]{4,}`,
    "im",
  ),
  // Private keys without PEM headers, assigned as a quoted literal.
  /private[_-]?key["']?\s*[:=]\s*["'`][^\s"'`]{16,}/i,
  // The boundary stops words such as "task-management-system" matching "sk-".
  /(?<![A-Za-z0-9])(?:gh[pousr]_|github_pat_|AIza|sk-|AKIA|sb_secret_|xox[baprs]-|eyJ|(?:sk|rk)_(?:live|test)_|whsec_|ya29\.|SG\.)[\w.-]{12,}/i,
  /(?<![A-Za-z0-9])npm_[A-Za-z0-9]{36}/,
  /:\/\/[^/\s]+:[^/\s]+@|bearer\s+\S{8,}|@generated|auto[- ]generated|do not edit/i,
];
export function sensitive(text: string) {
  return secrets.some((pattern) => pattern.test(text));
}
// Preserve GitHub's RIGHT line numbers across disjoint hunks and deletions.
export function parsePatch(patch: string) {
  let line = 0;
  return patch.split("\n").map((text) => {
    const header = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
    if (header) line = Number(header[1]);
    const right = line && /^[+ ]/.test(text) ? line++ : null;
    return { text, right, added: !!right && text.startsWith("+") };
  });
}
export function context(files: Change[]) {
  const selected = files
    // changes() already blanks unsafe patches; repeat here for other callers.
    .filter(
      (f) =>
        f.patch &&
        safePath(f.path) &&
        !sensitive(f.path) &&
        !sensitive(f.patch),
    )
    .map((f) => ({ path: f.path, lines: parsePatch(f.patch) }))
    .filter((f) => f.lines.some((l) => l.added));
  return selected;
}
export type Context = ReturnType<typeof context>;
const label = z.string().trim().min(1).max(220);
const paragraph = z.string().trim().min(1).max(2000);
export const schema = z.strictObject({
  score: z.int().min(0).max(100),
  summary: paragraph,
  recommendation: label,
  improvements: z.array(paragraph).max(8),
  findings: z
    .array(
      z.strictObject({
        path: z.string().min(1).max(1024),
        line: z.int().positive(),
        title: label,
        severity: z.enum(levels),
        explanation: paragraph,
        suggestion: paragraph,
        snippet: paragraph.nullable(),
      }),
    )
    .max(20),
});
export function validate(raw: unknown, files: Context) {
  const report = schema.parse(raw);
  const findings = report.findings.filter((f) =>
    files
      .find((file) => file.path === f.path)
      ?.lines.some((l) => l.added && l.right === f.line),
  );
  // If nothing can be located, fail instead of presenting a clean review.
  if (report.findings.length && !findings.length)
    throw Error("Invalid diff location");
  findings.sort(
    (a, b) => levels.indexOf(a.severity) - levels.indexOf(b.severity),
  );
  return { ...report, findings };
}
