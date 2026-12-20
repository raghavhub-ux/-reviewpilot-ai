"use client";
import { useDemo } from "@/demo/provider";
import { useState } from "react";
import { browser } from "@/lib/supabase/browser";
import Link from "next/link";
import { ArrowUpRight, FileCode2, Plus } from "lucide-react";
import type { HistoryItem } from "@/lib/models";
import { Button } from "../ui/button";
export function Heading({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-4 justify-between">
      <div className="min-w-0">
        <h1 className="text-3xl font-semibold tracking-tight break-words">
          {title}
        </h1>
        <p className="muted mt-1.5 break-words">{description}</p>
      </div>
      {children}
    </div>
  );
}
export function NewReview() {
  const { base } = useDemo();
  return (
    <Button asChild>
      <Link href={base + "/editor"}>
        <Plus />
        New review
      </Link>
    </Button>
  );
}
export function ReviewList({
  items,
  deletable = false,
}: {
  items: HistoryItem[];
  deletable?: boolean;
}) {
  const { base, userId, data, update } = useDemo();
  const [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  async function remove(item: HistoryItem) {
    if (!confirm("Permanently delete " + item.file + " and its findings?"))
      return;
    setBusy(true);
    setNotice("");
    try {
      if (userId) {
        const { error } = await browser()
          .from("code_reviews")
          .delete()
          .eq("id", item.id)
          .eq("user_id", userId)
          .select("id")
          .single();
        if (error) throw error;
      }
      update({ reports: data.reports.filter((r) => r.id !== item.id) });
      setNotice("Review deleted.");
    } catch {
      setNotice("Could not delete review. Refresh and try again.");
    } finally {
      setBusy(false);
    }
  }
  if (!items.length)
    return (
      <div className="muted py-10 text-center" role="status">
        {notice || "No reviews found."}
      </div>
    );
  return (
    <div className="divide-y">
      {notice && (
        <p role="status" className="p-4">
          {notice}
        </p>
      )}
      {items.map((r) => (
        <div key={r.id} className="flex items-center">
          <Link
            href={base + "/reviews/" + r.id}
            className="flex flex-1 min-w-0 items-center gap-3 sm:gap-5 p-4 sm:px-6 hover:bg-muted/60 transition"
          >
            <FileCode2 size={18} className="text-primary hidden sm:block" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium truncate">{r.file}</div>
              <p className="text-muted-foreground text-xs mt-1 truncate">
                {r.source === "gemini" ? "Gemini AI" : "Demo"} · {r.repo}
              </p>
            </div>
            <span className="muted hidden md:block w-36">
              {new Date(r.created).toLocaleDateString(undefined, {
                day: "numeric",
                month: "short",
                hour: "numeric",
                minute: "2-digit",
              })}
            </span>
            <span className="muted sm:w-24">
              {r.findings.length} {r.findings.length === 1 ? "issue" : "issues"}
            </span>
            <span className="rounded-md bg-primary/10 px-2 py-1 text-primary text-xs font-mono">
              {r.score}/100
            </span>
            <ArrowUpRight size={16} className="text-muted-foreground" />
          </Link>
          {deletable && (
            <Button
              disabled={busy}
              variant="ghost"
              className="text-destructive mr-2"
              aria-label={"Delete " + r.file}
              onClick={() => remove(r)}
            >
              Delete
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
