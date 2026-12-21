import { workerAuthorized } from "@/services/http";
import { processOne } from "@/services/pr/jobs";
export const maxDuration = 120;
export async function POST(req: Request) {
  const secret = process.env.PR_WORKER_SECRET;
  if (!workerAuthorized(req, secret))
    return new Response(null, { status: 401 });
  try {
    return Response.json({
      processed: await processOne(undefined, req.signal),
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
