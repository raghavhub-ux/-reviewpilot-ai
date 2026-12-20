import { readName } from "../github";
import { browser } from "./browser";
import type { Report, Finding, Language, ReviewSummary } from "../models";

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
export async function loadReport(
  userId: string,
  id: string,
  signal: AbortSignal,
) {
  const { data } = await browser()
    .from("code_reviews")
    .select(
      "id,filename,language,created_at,model,original_code,improved_code,summary,score,time_complexity,space_complexity,review_findings(position,line,severity,title,detail,fix)",
    )
    .eq("user_id", userId)
    .eq("id", id)
    .limit(1)
    .abortSignal(signal)
    .returns<Stored[]>()
    .throwOnError();
  return data[0]?.id === id ? toReport(data[0]) : null;
}
type StoredSummary = Pick<
  Stored,
  "id" | "filename" | "language" | "created_at" | "summary" | "score"
> & { review_findings: ReviewSummary["findings"] };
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
  const reports: ReviewSummary[] = [];
  // Page through the entire history, including older reviews beyond the API row limit.
  let total: number | null = null;
  for (let offset = 0; ;) {
    const { data, error, count } = await db
      .from("code_reviews")
      .select(
        "id,filename,language,created_at,summary,score,review_findings(severity,title)",
        offset === 0 ? { count: "exact" } : {},
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(offset, offset + 199)
      .returns<StoredSummary[]>();
    if (error) throw error;
    if (!data.length) break;
    for (const row of data)
      reports.push({
        id: row.id,
        ...readName(row.filename),
        source: "gemini",
        language: row.language,
        created: Date.parse(row.created_at),
        score: row.score,
        summary: row.summary,
        findings: row.review_findings,
      });
    offset += data.length;
    if (count !== null) total = count;
    if (total !== null && offset >= total) break;
  }
  return {
    name: String(profile.data.display_name),
    language: preferences.data.language as Language,
    wrap: Boolean(preferences.data.wrap),
    dark: Boolean(preferences.data.dark),
    reports,
  };
}
