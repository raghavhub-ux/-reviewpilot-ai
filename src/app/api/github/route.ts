import { account } from "@/lib/supabase/server";
import { githubHandler } from "@/services/github";

export const POST = githubHandler(async () => {
  const session = await account();
  if (!session) return "signed-out";
  const githubId = session.user.identities?.find(
    (i) => i.provider === "github",
  )?.id;
  if (!githubId) return "connect";
  // Never authorize with getSession(). Only read the upstream credential after getUser().
  const { data } = await session.db.auth.getSession();
  const token = data.session?.provider_token;
  return token ? { githubId, token } : "connect";
});
