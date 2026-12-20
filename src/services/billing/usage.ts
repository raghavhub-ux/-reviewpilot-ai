import "server-only";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

export type UsageKind = "file" | "pr" | "insight";
export type UsageTicket = { finish(success: boolean): Promise<void> };
const count = z.number().int().nonnegative();
const snapshot = z.object({
  plan: z.enum(["free", "pro"]),
  limit: z.number().int().positive(),
  used: count,
  pending: count,
  breakdown: z.object({ file: count, pr: count, insight: count }),
  periodStart: z.iso.datetime({ offset: true }),
  periodEnd: z.iso.datetime({ offset: true }),
});
export type Usage = z.infer<typeof snapshot>;

export class UsageError extends Error {
  constructor(readonly status: 429 | 503 = 503) {
    super(
      status === 429
        ? "Monthly AI limit reached. Check Billing for usage and the reset date."
        : "Unable to verify billing. Please try again later.",
    );
  }
}

export function billingEnabled(): boolean {
  const value = process.env.BILLING_ENABLED?.trim().toLowerCase();
  if (!value || value === "false") return false;
  if (value !== "true") throw new UsageError();
  return true;
}

function limit(value: string | undefined, fallback: number) {
  const input = value?.trim();
  if (!input) return fallback;
  if (!/^[1-9]\d{0,8}$/.test(input)) throw new UsageError();
  return Number(input);
}

export function usageLimits() {
  const free = limit(process.env.BILLING_FREE_LIMIT, 20);
  const pro = limit(process.env.BILLING_PRO_LIMIT, 500);
  if (pro < free) throw new UsageError();
  return { free, pro };
}

// Use a service client without browser cookies or user-controlled credentials.
// Callers derive the account exclusively from Supabase auth or the claimed PR job.
export function billingDb() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!key || !url) throw new UsageError();
  try {
    return createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  } catch {
    throw new UsageError();
  }
}

function budget(userId: string) {
  const { free, pro } = usageLimits();
  return { p_user_id: userId, p_free_limit: free, p_pro_limit: pro };
}

export async function getUsage(userId: string): Promise<Usage> {
  if (!billingEnabled()) throw new UsageError();
  try {
    const { data, error } = await billingDb().rpc(
      "billing_snapshot",
      budget(userId),
    );
    if (error) throw new UsageError();
    return snapshot.parse(data);
  } catch {
    throw new UsageError();
  }
}

export async function reserveUsage(
  userId: string,
  kind: UsageKind,
): Promise<UsageTicket> {
  if (!billingEnabled()) return { async finish() {} };
  const db = billingDb();
  const { data, error } = await db
    .rpc("reserve_billing_usage", { ...budget(userId), p_kind: kind })
    .then(
      (result) => result,
      () => {
        throw new UsageError();
      },
    );
  // Only an explicit SQL NULL means the user's quota is exhausted.
  if (error) throw new UsageError();
  if (data === null) throw new UsageError(429);
  const ticket = z.uuid().safeParse(data);
  if (!ticket.success) throw new UsageError();
  return {
    async finish(success: boolean) {
      try {
        const result = await db.rpc("finish_billing_usage", {
          p_user_id: userId,
          p_ticket: ticket.data,
          p_success: success,
        });
        if (result.error || result.data !== true) throw new UsageError();
      } catch {
        throw new UsageError();
      }
    },
  };
}
