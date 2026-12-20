import { after } from "next/server";
import { admin, processOne } from "@/services/pr/jobs";
import { event, readBytes, signed } from "@/services/pr/events";
import { Problem } from "@/services/pr/github";
import { ZodError } from "zod";
export const maxDuration = 120;
export async function POST(req: Request) {
  try {
    const raw = await readBytes(req, 2000000);
    if (
      !signed(
        raw,
        req.headers.get("x-hub-signature-256"),
        process.env.GITHUB_WEBHOOK_SECRET ?? "",
      )
    )
      return new Response(null, { status: 401 });
    if (req.headers.get("x-github-event") !== "pull_request")
      return new Response(null, { status: 204 });
    const hook = event(raw, req.headers.get("x-github-delivery"));
    if (hook) {
      const db = admin();
      const { data: repo } = await db
        .from("github_repositories")
        .select("id")
        .eq("id", hook.args.r)
        .eq("installation_id", hook.installation)
        .eq("automatic", true)
        .maybeSingle()
        .throwOnError();
      if (repo) {
        const { data } = await db.rpc("enqueue_pr", hook.args).throwOnError();
        if (data)
          after(async () => {
            await processOne(data);
          });
      }
    }
    return new Response(null, { status: 202 });
  } catch (e) {
    return new Response(null, {
      status:
        e instanceof Problem
          ? e.status
          : e instanceof ZodError || e instanceof SyntaxError
            ? 400
            : 503,
    });
  }
}
