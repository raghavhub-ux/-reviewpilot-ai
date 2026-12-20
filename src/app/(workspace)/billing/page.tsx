"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ArrowRight,
  Check,
  Clock3,
  CircleAlert,
  CodeXml,
  GitPullRequest,
  Sparkles,
  RefreshCw,
  ReceiptText,
  Gauge,
  Layers3,
  LockKeyhole,
} from "lucide-react";
import { Heading } from "@/components/workspace/common";
import { Button } from "@/components/ui/button";
import type { BillingView, BillingUsage } from "@/lib/billing";
import { useDemo } from "@/demo/provider";

const date = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const types = [
  { label: "File reviews", icon: CodeXml, key: "file", color: "bg-primary" },
  { label: "Pull requests", icon: GitPullRequest, key: "pr", color: "bg-info" },
  { label: "AI insights", icon: Sparkles, key: "insight", color: "bg-warning" },
] as const;
function Meter({ usage }: { usage: BillingUsage }) {
  const remaining = Math.max(0, usage.limit - usage.used - usage.pending);
  return (
    <section className="panel p-5 sm:p-7 space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h2 className="flex items-center gap-2 font-medium">
          <Gauge size={19} className="text-primary" />
          Monthly usage
        </h2>
        <span className="muted text-xs flex gap-2 items-center">
          <Clock3 size={14} />
          Resets {date(usage.periodEnd)} UTC
        </span>
      </div>
      <div className="flex flex-wrap justify-between gap-3 items-end">
        <div className="flex items-baseline gap-2">
          <strong className="text-4xl font-semibold tabular-nums tracking-tight">
            {usage.used}
          </strong>
          <span className="muted">of {usage.limit} credits used</span>
        </div>
        <span
          className={
            remaining ? "text-primary text-sm" : "text-warning text-sm"
          }
        >
          {remaining} remaining
          {usage.pending > 0 ? " · " + usage.pending + " in progress" : ""}
        </span>
      </div>
      <div
        className="bg-muted flex h-3 rounded-full overflow-hidden"
        role="meter"
        aria-label="Monthly credits used"
        aria-valuemin={0}
        aria-valuenow={Math.min(usage.limit, usage.used)}
        aria-valuemax={usage.limit}
      >
        {types.map((t) => (
          <span
            key={t.key}
            style={{
              width: (usage.breakdown[t.key] * 100) / usage.limit + "%",
            }}
            className={t.color}
          />
        ))}
        <span
          className="bg-muted-foreground/40"
          style={{ width: (usage.pending * 100) / usage.limit + "%" }}
        />
      </div>
      <div className="grid sm:grid-cols-3 gap-3">
        {types.map((t) => (
          <div
            key={t.key}
            className="border rounded-lg px-4 py-3 flex gap-2 items-center text-sm"
          >
            <div className={"rounded-full size-2 " + t.color} />
            <span className="text-muted-foreground">{t.label}</span>
            <strong className="ml-auto tabular-nums">
              {usage.breakdown[t.key]}
            </strong>
          </div>
        ))}
      </div>
      {!remaining && (
        <p role="status" className="text-warning text-sm">
          Your monthly allowance is fully used or reserved. Existing reports
          remain available.
        </p>
      )}
    </section>
  );
}
function Unmetered() {
  const { data } = useDemo();
  const thisMonth = new Date().toISOString().slice(0, 7);
  const reviews = data.reports.filter((r) =>
    new Date(r.created).toISOString().startsWith(thisMonth),
  );
  return (
    <section className="panel p-6 flex flex-wrap gap-5 items-center">
      <span className="size-12 rounded-xl bg-primary/10 text-primary grid place-items-center">
        <Layers3 />
      </span>
      <div className="flex-1 min-w-[12rem]">
        <h2 className="font-semibold">Usage tracking is off</h2>
        <p className="muted mt-1">
          Your workspace has {reviews.length} saved file{" "}
          {reviews.length === 1 ? "review" : "reviews"} this month. Billing
          limits and payments are disabled.
        </p>
      </div>
      <Button variant="outline" asChild>
        <Link href="/history">
          Review history <ArrowRight />
        </Link>
      </Button>
    </section>
  );
}

function Plan({
  pro,
  active,
  credits,
  price,
  children,
}: {
  pro?: boolean;
  active: boolean;
  credits: number;
  price: string | null;
  children?: React.ReactNode;
}) {
  return (
    <section
      className={
        "panel flex flex-col gap-5 p-6 sm:p-7 " +
        (active
          ? "border-primary/60 bg-gradient-to-b from-primary/5 to-transparent"
          : "")
      }
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold flex gap-2 items-center">
          {pro ? (
            <Sparkles size={19} className="text-primary" />
          ) : (
            <CodeXml size={19} className="text-primary" />
          )}
          {pro ? "Pro" : "Free"}
        </h2>
        {active && (
          <span className="rounded-full px-3 py-1 text-xs font-medium text-primary bg-primary/10">
            Current plan
          </span>
        )}
      </div>
      <div>
        <p className="text-3xl font-semibold tracking-tight">
          {credits.toLocaleString("en-US")}{" "}
          <span className="text-base font-normal text-muted-foreground">
            credits / month
          </span>
        </p>
        <p className="text-sm text-muted-foreground mt-2">
          {pro
            ? price
              ? price + " per month · Stripe test mode"
              : "Test checkout unavailable"
            : "No payment required"}
        </p>
      </div>
      <ul className="space-y-3 pt-5 border-t text-sm flex-1">
        {[
          pro
            ? "Higher allowance for frequent reviews"
            : "Review a file from your editor or GitHub",
          "Share credits across reviews and insights",
          "Keep access to saved reports",
        ].map((line) => (
          <li key={line} className="flex items-start gap-2">
            <Check size={16} className="text-primary mt-0.5 shrink-0" />
            {line}
          </li>
        ))}
      </ul>
      {children}
    </section>
  );
}

export default function Billing() {
  const [info, setInfo] = useState<BillingView>();
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const checkout = new URLSearchParams(location.search).get("checkout");
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load(attempt: number) {
      try {
        const res = await fetch("/api/billing", {
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(30000),
          ]),
        });
        if (res.status === 401) {
          if (!controller.signal.aborted)
            setError("Your session expired. Sign in again to view billing.");
          return;
        }
        if (!res.ok) throw Error();
        const view: BillingView = await res.json();
        if (controller.signal.aborted) return;
        setInfo(view);
        setError("");
        if (checkout === "cancelled")
          setNotice("Checkout cancelled. Your plan is unchanged.");
        if (checkout === "returned") {
          if (view.usage?.plan === "pro")
            setNotice(
              "Stripe confirmed your test subscription. Pro is active.",
            );
          else {
            setNotice(
              "Waiting for subscription confirmation from Stripe. Refresh if your plan has not updated yet.",
            );
            if (attempt < 3)
              timer = setTimeout(() => void load(attempt + 1), 3500);
          }
        }
      } catch {
        if (!controller.signal.aborted)
          setError(
            "Could not load billing details. Please refresh or check the billing setup.",
          );
      } finally {
        if (!controller.signal.aborted)
          setBusy((b) => (b === "refresh" ? "" : b));
      }
    }
    void load(0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [refresh]);

  async function redirect(action: "checkout" | "portal") {
    if (busy) return;
    setBusy(action);
    setError("");
    try {
      const response = await fetch("/api/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(45000),
        body: JSON.stringify({ action }),
      });
      const output = await response.json();
      if (!response.ok) {
        setError(output.error || "Billing unavailable.");
        setBusy("");
        return;
      }
      const url = new URL(output.url);
      if (
        url.protocol !== "https:" ||
        url.hostname !==
          (action === "checkout" ? "checkout.stripe.com" : "billing.stripe.com")
      )
        throw Error();
      location.assign(url.href);
    } catch {
      setBusy("");
      setError("Could not open Stripe. Please try again.");
    }
  }
  const pro = info?.usage?.plan === "pro";
  return (
    <>
      <Heading
        title="Billing"
        description="Manage your plan and monthly AI credits."
      >
        <Button
          variant="outline"
          disabled={!!busy}
          onClick={() => {
            setBusy("refresh");
            setRefresh((r) => r + 1);
          }}
        >
          <RefreshCw className={busy === "refresh" ? "animate-spin" : ""} />
          Refresh
        </Button>
      </Heading>
      {notice && (
        <p role="status" className="panel text-sm p-4 border-primary/40">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="panel text-sm p-4 text-destructive">
          {error}
        </p>
      )}
      {!info && !error && (
        <div role="status" className="panel h-40 p-6 muted animate-pulse">
          Loading billing details…
        </div>
      )}
      {info && (
        <>
          {info.usage ? <Meter usage={info.usage} /> : <Unmetered />}
          {info.usage && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="flex gap-2 items-center font-medium">
                  <ReceiptText size={18} />
                  Subscription
                </p>
                <p className="muted">
                  {pro && info.renewal
                    ? (info.cancelAtPeriodEnd ? "Pro ends " : "Pro renews ") +
                      date(info.renewal) +
                      " UTC"
                    : info.status === "free"
                      ? "Free plan"
                      : "Status · " + info.status.replaceAll("_", " ")}
                </p>
                {["past_due", "unpaid", "incomplete", "paused"].includes(
                  info.status,
                ) && (
                  <p className="text-warning text-sm">
                    Check your payment details in the Stripe test portal.
                  </p>
                )}
              </div>
              {info.portal && (
                <Button
                  variant="outline"
                  disabled={!!busy}
                  onClick={() => redirect("portal")}
                >
                  {busy === "portal" ? "Opening…" : "Manage subscription"}{" "}
                  <ArrowUpRight />
                </Button>
              )}
            </div>
          )}
          <div className="grid md:grid-cols-2 gap-5">
            <Plan
              active={!!info.usage && !pro}
              credits={info.limits.free}
              price={null}
            />
            <Plan pro active={pro} price={info.price} credits={info.limits.pro}>
              {!pro && info.checkout && (
                <Button disabled={!!busy} onClick={() => redirect("checkout")}>
                  {busy === "checkout" ? "Opening…" : "Try Pro in test mode"}
                  <ArrowUpRight />
                </Button>
              )}
            </Plan>
          </div>
          <section className="space-y-3 max-w-3xl">
            <h2 className="font-medium text-sm flex items-center gap-2">
              <LockKeyhole size={15} />
              How billing works
            </h2>
            <p className="muted leading-relaxed">
              When enabled, each completed file review, pull request review or
              AI insight uses one credit. A request reserves a credit while it
              runs. Failed requests release it. Deleting a saved review does not
              restore a credit.
            </p>
            <p className="muted leading-relaxed">
              Allowances reset on the first day of each month at midnight UTC.
              Plan changes keep this month’s usage. Stripe handles test
              subscriptions, invoices and cancellations.
            </p>
            {info.usage && !info.price && (
              <p className="flex gap-2 items-start muted">
                <CircleAlert className="shrink-0" size={16} />
                Ask the workspace operator to check the Stripe test price and
                configuration.
              </p>
            )}
          </section>
        </>
      )}
    </>
  );
}
