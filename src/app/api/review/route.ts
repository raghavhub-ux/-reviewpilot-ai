import { account } from "@/lib/supabase/server";
import { reviewHandlers } from "@/services/review-handler";
export const runtime = "nodejs";
export const maxDuration = 75;
export const { GET, POST } = reviewHandlers(async () => {
  const session = await account();
  if (!session) return null;
  return async (payload) => {
    const { data, error } = await session.db
      .rpc("save_review", { payload })
      .single<{ id: string; created_at: string }>();
    return error ? null : data;
  };
});
