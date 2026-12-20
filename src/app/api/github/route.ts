import { githubGrant } from "@/lib/supabase/github-session";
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
