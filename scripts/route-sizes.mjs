// Compare production builds made by this Next version using the same Node version.
// These client-reference entries exclude asynchronous chunks loaded after render.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
console.log("route,files,bytes,gzip_bytes");
for (const route of ["analytics", "dashboard", "editor", "history"]) {
  const path = resolve(
    ".next/server/app/(workspace)",
    route,
    "page_client-reference-manifest.js",
  );
  await import(pathToFileURL(path).href);
  const key = "/(workspace)/" + route + "/page";
  const manifest = globalThis.__RSC_MANIFEST[key];
  if (!manifest?.entryJSFiles)
    throw Error("Missing route manifest for " + route);
  const files = new Set(Object.values(manifest.entryJSFiles).flat());
  let bytes = 0,
    gzip = 0;
  for (const file of files) {
    const data = readFileSync(resolve(".next", file));
    bytes += data.length;
    gzip += gzipSync(data).length;
  }
  console.log([route, files.size, bytes, gzip].join(","));
}
