import { workerAuthorized } from "@/services/http";
import { work } from "@/services/rag/indexer";
import { settings } from "@/services/rag/config";
export const maxDuration = 120;
export async function POST(request: Request) {
  const secret = process.env.RAG_WORKER_SECRET;
  if (!workerAuthorized(request, secret))
    return new Response(null, { status: 401 });
  if (!settings()) return new Response(null, { status: 503 });
  try {
    await work();
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
