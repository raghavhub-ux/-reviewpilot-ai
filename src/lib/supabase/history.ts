import { readName } from "../github";
import { browser } from "./browser";
import type { Report, Finding, Language } from "../models";

type Stored = {
  id: string;
  filename: string;
  language: Language;
  created_at: string;
  model: string;
  original_code: string;
  improved_code: string;
  summary: string;
  score: number;
  time_complexity: string | null;
  space_complexity: string | null;
  review_findings: (Finding & { position: number })[];
};
export function toReport(row: Stored): Report {
  return {
    source: "gemini",
    id: row.id,
    ...readName(row.filename),
    created: Date.parse(row.created_at),
    language: row.language,
    model: row.model,
    summary: row.summary,
    code: row.original_code,
    improvedCode: row.improved_code,
    score: row.score,
    timeComplexity: row.time_complexity,
    spaceComplexity: row.space_complexity,
    findings: row.review_findings.sort((a, b) => a.position - b.position),
  };
}
export async function loadAccount(userId: string) {
  const db = browser();
  const init = await db.rpc("ensure_workspace");
  if (init.error) throw init.error;
  const [profile, preferences] = await Promise.all([
    db.from("profiles").select("display_name").eq("user_id", userId).single(),
    db
      .from("user_preferences")
      .select("language,wrap,dark")
      .eq("user_id", userId)
      .single(),
  ]);
  if (!profile.data || !preferences.data) throw Error("Workspace unavailable");
  const reports: Report[] = [];
  // Page through the entire history, including older reviews beyond the API row limit.
  for (let offset = 0; ;) {
    const { data, error } = await db
      .from("code_reviews")
      .select("*,review_findings(position,line,severity,title,detail,fix)")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(offset, offset + 49)
      .returns<Stored[]>();
    if (error) throw error;
    if (!data.length) break;
    reports.push(...data.map(toReport));
    offset += data.length;
  }
  return {
    name: String(profile.data.display_name),
    language: preferences.data.language as Language,
    wrap: Boolean(preferences.data.wrap),
    dark: Boolean(preferences.data.dark),
    reports,
  };
}
