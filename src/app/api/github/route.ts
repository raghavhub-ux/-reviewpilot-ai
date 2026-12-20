import { localRequest } from "@/services/http";
import { githubGrant, forgetGitHub } from "@/lib/supabase/github-session";
import { account } from "@/lib/supabase/server";
import { githubHandler } from "@/services/github";

export const POST = githubHandler(async () => {
  const session = await account();
  if (!session) return "signed-out";
  const githubId = session.user.identities?.find(
    (i) => i.provider === "github",
  )?.id;
  if (!githubId) return "connect";
  const token = await githubGrant(session.user.id);
  return token ? { githubId, token } : "connect";
});

// Only revokes the opaque handle in this browser. Also works after Auth expiry.
export async function DELETE(request: Request) {
  if (!localRequest(request, true)) return new Response(null, { status: 403 });
  await forgetGitHub();
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "private, no-store" },
  });
}
