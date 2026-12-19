"use client";
import { useState } from "react";
import { Heading, NewReview, ReviewList } from "@/components/workspace/common";
import { Input } from "@/components/ui/input";
import { useDemo } from "@/demo/provider";
export default function History() {
  const { data } = useDemo();
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("");
  const matches = data.reports.filter(
    (r) =>
      (r.file + " " + r.repo)
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (!severity ||
        (severity === "Clean"
          ? !r.findings.length
          : r.findings.some((f) => f.severity === severity))),
  );
  return (
    <>
      <Heading
        title="Review history"
        description="Revisit code and findings from this demo session."
      >
        <NewReview />
      </Heading>
      <div className="flex flex-wrap gap-3">
        <Input
          aria-label="Search reviews"
          className="max-w-sm"
          placeholder="Search files or repositories"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className="control"
          aria-label="Filter by severity"
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
        >
          <option value="">All severities</option>
          {["High", "Medium", "Low", "Clean"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </div>
      <section className="panel overflow-hidden">
        <ReviewList items={matches} />
      </section>
    </>
  );
}
