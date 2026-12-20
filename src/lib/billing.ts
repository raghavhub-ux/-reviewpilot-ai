export type BillingUsage = {
  plan: "free" | "pro";
  used: number;
  pending: number;
  limit: number;
  breakdown: Record<"pr" | "file" | "insight", number>;
  periodStart: string;
  periodEnd: string;
};

export type BillingView = {
  limits: { free: number; pro: number };
  usage: BillingUsage | null;
  price: string | null;
  portal: boolean;
  checkout: boolean;
  status: string;
  cancelAtPeriodEnd: boolean;
  renewal: string | null;
};
