import { createHash } from "node:crypto";
import { languageFor } from "@/lib/github";
import { safePath, sensitive } from "../pr/patch";
import { RagError } from "./config";
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export type Chunk = {
  id: string;
  path: string;
  language: string;
  start: number;
  end: number;
  hash: string;
  text: string;
};
export function sourcePath(path: string) {
  return (
    path.length <= 300 &&
    !!languageFor(path) &&
    safePath(path) &&
    !/(^|\/)(out|deps|third_party|bin|obj|venv|packages-cache)\/|(?:\.bundle|\.pb|\.g|\.designer)\.|keypair|auth[-_]?token/i.test(
      path,
    ) &&
    !sensitive(path)
  );
}
// A long token is only treated as a likely secret when it mixes upper case,
// lower case and digits. Hex digests and long identifiers are ordinary source.
function opaque(text: string) {
  return (text.match(/[A-Za-z0-9+/=_-]{64,}/g) ?? []).some(
    (token) => /[a-z]/.test(token) && /[A-Z]/.test(token) && /\d/.test(token),
  );
}
export function safeText(text: string, path?: string) {
  return (
    !sensitive(text, path) &&
    !opaque(text) &&
    !/[\x00-\x08\x0e-\x1f\ufffd]|git-lfs.github.com\/spec|(?:password|secret|api[_-]?key|client_secret|access.token)\s*[:=]\s*['"]/i.test(
      text,
    )
  );
}
const boundary =
  /^\s*(?:(?:public|private|protected|export|default|static|pub|async|final|abstract|override|virtual|inline|unsafe)\s+)*(?:(?:def|class|interface|enum|type|struct|impl|trait|fn|func|function|namespace)\b|(?:const|let)\s+\w+\s*=.*=>|(?:[\w:*<>]+\s+)*[\w:]+\s*\([^;]*\)\s*\{)/;
export function chunkCode(
  path: string,
  source: string,
  version: string,
  overlap: number,
): Chunk[] {
  const language = languageFor(path);
  if (!language || !sourcePath(path) || !safeText(source, path)) return [];
  const lines = source.split(/\r\n?|\n/);
  if (lines.some((l) => Buffer.byteLength(l) > 1500)) return [];
  const chunks: Chunk[] = [];
  for (let start = 0; start < lines.length;) {
    let end = start,
      size = 0,
      logical = false;
    while (end < lines.length && end - start < 72) {
      if (end - start >= 12 && boundary.test(lines[end])) {
        logical = true;
        break;
      }
      const bytes = Buffer.byteLength(lines[end]) + 1;
      if (size + bytes > 3000) break;
      size += bytes;
      end++;
    }
    const text = lines.slice(start, end).join("\n");
    const digest = hash(text);
    if (text.trim())
      chunks.push({
        path,
        language,
        text,
        hash: digest,
        start: start + 1,
        end,
        id: hash(JSON.stringify([version, path, start + 1, end, digest])),
      });
    if (chunks.length > 64)
      throw new RagError(
        "A file produced too many chunks. Exclude it with .reviewpilotignore.",
      );
    if (end >= lines.length) break;
    start = logical
      ? end
      : end - Math.min(overlap, Math.floor((end - start) / 3));
  }
  return chunks;
}
