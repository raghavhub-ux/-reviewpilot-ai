import "server-only";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  aggregate,
  insightInput,
  windowStart,
  type Analytics,
  type Activity,
  type Filters,
} from "@/lib/analytics";
import { readName } from "@/lib/github";
import { reviewPath } from "@/lib/pulls";
import type { account } from "@/lib/supabase/server";

type Session = NonNullable<Awaited<ReturnType<typeof account>>>;
type FileRecord = {
  id: string;
  created_at: string;
  score: number;
  filename: string;
  review_findings: Activity["findings"];
};
type PullRecord = {
  repo_id: number;
  number: number;
  created_at: string;
  score: number;
  pr_findings: Activity["findings"];
  pull_requests: { github_repositories: { full_name: string } };
};
export class OversizedReport extends Error {}

async function rows(
  { db, user }: Session,
  source: Activity["source"],
  from: string,
  to: string,
) {
  const records: Activity[] = [];
  const batch = 200;
  while (true) {
    const offset = records.length;
    const request =
      source === "file"
        ? db
            .from("code_reviews")
            .select(
              "id,created_at,filename,score,review_findings(severity,title)",
            )
        : db
            .from("pr_reviews")
            .select(
              "repo_id,number,created_at,score,pr_findings(severity,title),pull_requests(github_repositories(full_name))",
            );
    const { data } = await request
      .eq("user_id", user.id)
      .gte("created_at", from)
      .lte("created_at", to)
      .order("created_at", { ascending: false })
      .order("id")
      .range(offset, offset + batch - 1)
      .returns<(FileRecord | PullRecord)[]>()
      .throwOnError();
    if (!data.length) return records;
    if (offset + data.length > 5000) throw new OversizedReport();
    for (const row of data) {
      const metrics = { score: row.score, created: Date.parse(row.created_at) };
      if ("filename" in row) {
        records.push({
          ...metrics,
          source: "file",
          repo: readName(row.filename).repo,
          findings: row.review_findings,
          href: "/reviews/" + row.id,
        });
      } else {
        records.push({
          ...metrics,
          source: "pr",
          repo: row.pull_requests.github_repositories.full_name,
          findings: row.pr_findings,
          href: reviewPath(row.repo_id, row.number),
        });
      }
    }
  }
}

export async function loadAnalytics(
  session: Session,
  filters: Filters,
): Promise<Analytics> {
  const now = Date.now();
  const from = new Date(windowStart(now, filters.days * 2)).toISOString(),
    to = new Date(now).toISOString();
  const [files, pulls] = await Promise.all([
    filters.source === "pr" ? [] : rows(session, "file", from, to),
    filters.source === "file"
      ? []
      : rows(session, "pr", from, to).catch((e: unknown) => {
          if (e instanceof OversizedReport || filters.source === "pr") throw e;
          return null;
        }),
  ]);
  return {
    ...aggregate([...files, ...(pulls ?? [])], filters, now),
    prUnavailable: pulls === null,
  };
}

const adviceSchema = z.strictObject({
  observation: z.string().trim().min(1).max(420),
  action: z.string().trim().min(1).max(420),
  measure: z.string().trim().min(1).max(320),
});
export async function askGemini(
  report: Analytics,
  apiKey: string,
  model: string,
  signal: AbortSignal,
) {
  const ai = new GoogleGenAI({
    apiKey,
    vertexai: false,
    httpOptions: { retryOptions: { attempts: 1 } },
  });
  const responseJsonSchema = z.toJSONSchema(adviceSchema, {
    override: ({ jsonSchema }) => {
      delete jsonSchema.maxLength;
      delete jsonSchema.minLength;
    },
  });
  delete responseJsonSchema.$schema;
  const response = await ai.models.generateContent({
    model,
    contents: JSON.stringify(insightInput(report)),
    config: {
      systemInstruction:
        "Coach a software engineer using only these anonymous aggregate review statistics. Return plain text, one concise sentence per field. Give a factual observation, one concrete action they can take, and a measurable check for the next period. The periods have equal calendar lengths but the current one includes today. Scores are averages out of 100. Urgent means high plus critical. Only compare scores when both exist. Mention small samples when appropriate. Do not invent causes, code details or counts. Never infer individual productivity or code coverage.",
      responseJsonSchema,
      responseMimeType: "application/json",
      maxOutputTokens: 2048,
      abortSignal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    },
  });
  if (
    response.promptFeedback?.blockReason ||
    response.candidates?.[0]?.finishReason !== "STOP"
  )
    throw Error("Incomplete response");
  return adviceSchema.parse(JSON.parse(response.text ?? ""));
}
