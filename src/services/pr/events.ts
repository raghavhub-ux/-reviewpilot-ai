import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { Problem } from "./github";
export function signed(raw: Buffer, signature: string | null, key: string) {
  if (!key || !signature || !/^sha256=[0-9a-f]{64}$/.test(signature))
    return false;
  return timingSafeEqual(
    createHmac("sha256", key).update(raw).digest(),
    Buffer.from(signature.slice(7), "hex"),
  );
}
export async function readBytes(req: Request, max: number) {
  const reader = req.body?.getReader();
  if (!reader) throw new Problem("Missing request.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      void reader.cancel();
      throw new Problem("Payload too large.", 413);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
const id = z.int().positive();
export function event(raw: Buffer, delivery: string | null) {
  const {
    action,
    repository,
    installation,
    pull_request: p,
  } = z
    .object({
      action: z.string(),
      repository: z.object({ id }),
      installation: z.object({ id }),
      pull_request: z.object({
        number: id,
        draft: z.boolean(),
        state: z.string(),
        title: z.string(),
        head: z.object({ sha: z.string().regex(/^[0-9a-f]{40}$/) }),
      }),
    })
    .parse(JSON.parse(raw.toString()));
  if (
    p.draft ||
    p.state !== "open" ||
    !["opened", "synchronize", "reopened", "ready_for_review"].includes(action)
  )
    return null;
  return {
    installation: installation.id,
    args: {
      r: repository.id,
      n: p.number,
      s: p.head.sha,
      t: p.title,
      d: z.uuid().parse(delivery),
    },
  };
}
