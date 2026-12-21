import { z } from "zod";
import { levels, type Change } from "@/lib/pulls";

// Never reviewed: hidden, vendored and built folders, lockfiles and key files.
const blockedPath =
  /(^|\/)(\.|(?:vendor|dist|build|coverage|node_modules|target|__pycache__|secrets|credentials|generated)\/)|id_rsa|\.min\.|\.generated\.|\.lock$|(^|[/._-])lock\.(json|yaml)$|\.(pem|p12|key|pfx|map|crt|jks|der|env|sqlite|db)$|[\x00-\x1f]/i;
// A file named for what it stores, such as secrets.ts or prod_credentials.py.
const secretStore =
  /^(?:secrets?|credentials?|passwords|private[-_]?keys?|generated)$|[-_](?:secrets|credentials|passwords)$/i;
const sourceFile =
  /\.(?:[cm]?[jt]sx?|py|java|kt|go|rs|rb|php|cs|c|cc|cpp|h|hpp|swift|scala|vue|svelte)$/i;
export function isSource(path: string) {
  return sourceFile.test(path);
}
export function safePath(path: string) {
  if (blockedPath.test(path)) return false;
  if (secretStore.test(path.split("/").pop()!.split(".")[0])) return false;
  // Source such as reset-password/page.tsx is allowed; its content is still
  // scanned. Data and config files with these words stay excluded.
  return (
    sourceFile.test(path) ||
    !/secret|credential|private[-_]?key|password|generated/i.test(path)
  );
}
// Assigned values that only reference a secret: an env lookup, a type or a
// call without arguments. They must end the statement, so a literal fallback
// such as `process.env.X || "abc123"` is still caught.
const reference =
  /(?!(?:process\.env\.\w+|string|number|boolean|undefined|unknown|(?:await\s+)?[A-Za-z_$][\w$.]*\(\))[ \t]*(?:[;,)}]|\r?$))/
    .source;
const keyword =
  "(?:api[_-]?key|token|secret|password|passwd|authorization|access_key|database_url)";
// Config, docs and comments: an unquoted value can be the secret itself.
const assigned = new RegExp(
  `${keyword}["']?\\s*[:=]\\s*${reference}["'\`]?[^\\s]{4,}`,
  "im",
);
// Source code: unquoted values are expressions, so require a string literal.
const assignedLiteral = new RegExp(
  `${keyword}["']?\\s*[:=]\\s*[^\\n;]*?(["'\`])[^\\s"'\`]{4,}\\1`,
  "i",
);
const embedded = new RegExp(
  `["'\`][^"'\`\\n]*${keyword}=[^\\s"'\`;&$]{4,}`,
  "i",
);
const comment = /(?:^[+ -]?\s*\*|\/\/|\/\*|#).*$/gm;
function assignsSecret(text: string, source: boolean) {
  if (!source) return assigned.test(text);
  // Names of settings and fields are not values.
  const values = text
    .replace(/(["'`])[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\1/g, '""')
    .replace(/\.(get|getItem|has)\((["'`])[\w-]+\2\)/g, ".$1()");
  return (
    assignedLiteral.test(values) ||
    embedded.test(text) ||
    (text.match(comment) ?? []).some((c) => assigned.test(c))
  );
}
const secrets = [
  /-----BEGIN .*PRIVATE KEY/i,
  // Private keys without PEM headers, assigned as a quoted literal.
  /private[_-]?key["']?\s*[:=]\s*["'`][^\s"'`]{16,}/i,
  // The boundary stops words such as "task-management-system" matching "sk-".
  /(?<![A-Za-z0-9])(?:gh[pousr]_|github_pat_|AIza|sk-|AKIA|sb_secret_|xox[baprs]-|eyJ|(?:sk|rk)_(?:live|test)_|whsec_|ya29\.|SG\.)[\w.-]{12,}/i,
  /(?<![A-Za-z0-9])npm_[A-Za-z0-9]{36}/,
  /:\/\/[^/\s]+:[^/\s]+@|bearer\s+\S{8,}|@generated|auto[- ]generated|do not edit/i,
];
// Long hex is a secret or a digest. Allow it only on a line that says it is a
// digest and does not also name a credential.
const longHex = /(?<![A-Za-z0-9])(?:0x)?[0-9a-f]{64,}(?![A-Za-z0-9])/i;
const digestLabel =
  /sha-?(?:1|256|384|512)|digest|checksum|integrity|hash|commit/i;
const secretLabel = /secret|key|token|passw|private|auth|credential|salt/i;
function unlabelledHex(text: string) {
  return text
    .split("\n")
    .some(
      (line) =>
        longHex.test(line) &&
        (!digestLabel.test(line) || secretLabel.test(line)),
    );
}
// path selects the source-code rule; without it the strict rule applies.
export function sensitive(text: string, path = "") {
  return (
    secrets.some((pattern) => pattern.test(text)) ||
    assignsSecret(text, sourceFile.test(path)) ||
    unlabelledHex(text)
  );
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
        !sensitive(f.patch, f.path),
    )
    .map((f) => ({ path: f.path, lines: parsePatch(f.patch) }))
    .filter((f) => f.lines.some((l) => l.added));
  return selected;
}
export type Context = ReturnType<typeof context>;
// Keep notices inside the stored summary, so no schema or API change is needed.
export function withNote(summary: string, note: string) {
  return (note + "\n\n" + summary).slice(0, 2000).toWellFormed();
}
const reasons = {
  sensitive: "with possible secrets",
  path: "excluded by path rules",
  size: "too large or without a text diff",
};
// Counts only: file names are untrusted and the note can be published.
export function withheldNote(changes: Change[]) {
  const parts = Object.entries(reasons).flatMap(([key, label]) => {
    const n = changes.filter((c) => c.withheld === key).length;
    return n ? [n + (n === 1 ? " file " : " files ") + label] : [];
  });
  return parts.length
    ? "Not sent to the AI, so not reviewed: " + parts.join(", ") + "."
    : "";
}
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
  const dropped = report.findings.length - findings.length;
  return {
    ...report,
    findings,
    summary: dropped
      ? withNote(
          report.summary,
          dropped +
            (dropped === 1 ? " finding was" : " findings were") +
            " omitted: not on an added line of this diff. The score may still reflect them.",
        )
      : report.summary,
  };
}
