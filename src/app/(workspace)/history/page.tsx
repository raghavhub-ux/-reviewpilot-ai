"use client";
import { useState } from "react";
import { Heading, NewReview, ReviewList } from "@/components/workspace/common";
import { languageNames, severities } from "@/lib/models";
import { Input } from "@/components/ui/input";
import { useDemo } from "@/demo/provider";
export default function History() {
  const [language, setLanguage] = useState(""),
    [date, setDate] = useState("");
  const { data, base } = useDemo();
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("");
  const [source, setSource] = useState("");
  const [visible, show] = useState(25);
  const matches = data.reports.filter(
    (r) =>
      (!language || r.language === language) &&
      (!date ||
        new Date(r.created).toDateString() ===
          new Date(date + "T00:00:00").toDateString()) &&
      (!source || r.source === source) &&
      [
        r.file,
        r.repo,
        r.language,
        r.source === "gemini" ? r.summary : "",
        ...r.findings.map((f) => f.title),
      ]
        .join(" ")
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
        description={
          base
            ? "Local reviews in this tab."
            : "Your saved Gemini reviews. Dates use your local time."
        }
      >
        <NewReview />
      </Heading>
      <div className="flex flex-wrap gap-3">
        <Input
          aria-label="Search reviews"
          className="max-w-sm"
          placeholder="Search files, summaries or findings"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className="control"
          aria-label="Filter by language"
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
        >
          <option value="">All languages</option>
          {Object.entries(languageNames).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
        <Input
          aria-label="Review date"
          className="w-auto max-w-full"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        {base && data.reports.some((r) => r.source === "gemini") && (
          <select
            aria-label="Review source"
            className="control"
            value={source}
            onChange={(e) => setSource(e.target.value)}
          >
            <option value="">All reviews</option>
            <option value="gemini">Gemini AI</option>
            <option value="demo">Demo</option>
          </select>
        )}
        <select
          className="control"
          aria-label="Filter by severity"
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
        >
          <option value="">All severities</option>
          {[...severities, "Clean"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </div>
      <section className="panel overflow-hidden">
        <ReviewList items={matches.slice(0, visible)} deletable />
        {matches.length > visible && (
          <button
            className="text-primary p-4"
            type="button"
            onClick={() => show((n) => n + 25)}
          >
            Show more reviews ({matches.length - visible} remaining)
          </button>
        )}
      </section>
    </>
  );
}
