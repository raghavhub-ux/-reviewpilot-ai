"use client";
import { AccountAnalytics } from "@/components/workspace/analytics";
import { useDemo } from "@/demo/provider";
import { Overview } from "@/components/workspace/overview";
export default function Analytics() {
  const { base } = useDemo();
  return base ? <Overview analytics /> : <AccountAnalytics />;
}
