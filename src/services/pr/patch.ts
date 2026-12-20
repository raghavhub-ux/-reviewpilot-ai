import { z } from "zod";
import { levels, type Change } from "@/lib/pulls";

export function safePath(path: string) {
  return !/(^|\/)(\.|vendor\/|dist\/|build\/|coverage\/|node_modules\/|target\/|__pycache__\/)|(?:secret|credential|private[-_]?key|password|id_rsa|generated|\.min\.|\.lock$|lock\.json$|lock\.yaml$|\.(pem|p12|key|pfx|map|crt|jks|der|env|sqlite|db)$)|[\x00-\x1f]/i.test(
    path,
  );
}
export function sensitive(text: string) {
  return /-----BEGIN .*PRIVATE KEY|(?:api[_-]?key|token|secret|password|passwd|authorization|access_key|database_url)["']?\s*[:=]\s*["'`]?[^\s]{4,}|(?:gh[pousr]_|github_pat_|AIza|sk-|AKIA|sb_secret_|xox[baprs]-|eyJ)[\w.-]{12,}|:\/\/[^/\s]+:[^/\s]+@|bearer\s+\S{8,}|@generated|auto[- ]generated|do not edit/i.test(
    text,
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
    .filter((f) => f.patch && !sensitive(f.path))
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
  for (const f of report.findings) {
    if (
      !files
        .find((file) => file.path === f.path)
        ?.lines.some((l) => l.added && l.right === f.line)
    )
      throw Error("Invalid diff location");
  }
  return report;
}
