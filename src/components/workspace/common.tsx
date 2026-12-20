"use client";
import { useDemo } from "@/demo/provider";
import Link from "next/link";
import { ArrowUpRight, FileCode2, Plus } from "lucide-react";
import type { Report } from "@/lib/models";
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
export function ReviewList({ items }: { items: Report[] }) {
  const { base } = useDemo();
  if (!items.length)
    return <div className="muted py-10 text-center">No reviews found.</div>;
  return (
    <div className="divide-y">
      {items.map((r) => (
        <Link
          key={r.id}
          href={base + "/reviews/" + r.id}
          className="flex items-center gap-3 sm:gap-5 p-4 sm:px-6 hover:bg-muted/60 transition"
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
      ))}
    </div>
  );
}
