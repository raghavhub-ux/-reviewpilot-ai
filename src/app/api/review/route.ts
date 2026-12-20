import { account } from "@/lib/supabase/server";
import { persist } from "@/services/rag/retrieve";
import { reviewHandlers, type Save } from "@/services/review-handler";
export const runtime = "nodejs";
export const maxDuration = 95;
export const { GET, POST } = reviewHandlers(async () => {
  const session = await account();
  if (!session) return null;
  const save: Save = async (payload, evidence, ticketId) => {
    const { data, error } = await session.db
      .rpc(
        ticketId ? "save_metered_review" : "save_review",
        ticketId ? { payload, p_ticket: ticketId } : { payload },
      )
      .single<{ id: string; created_at: string }>();
    if (data && evidence)
      await persist(session.user.id, data.id, evidence).catch(() => null);
    return error ? null : data;
  };
  return { userId: session.user.id, save };
});
