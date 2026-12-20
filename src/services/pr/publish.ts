import { breakdown, reviewPath, type Review } from "@/lib/pulls";
import { validate, type Context } from "./patch";
import { Problem } from "./github";
// Indent untrusted text as literal Markdown code. Never emit executable suggestion blocks.
function literal(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => "    " + line)
    .join("\n");
}
export function preview(
  repo: number,
  n: number,
  review: Review,
  files: Context,
) {
  const { score, summary, recommendation, improvements, findings } = review;
  validate({ score, summary, recommendation, improvements, findings }, files);
  const origin = process.env.REVIEWPILOT_URL;
  if (!origin) throw new Problem("Configure REVIEWPILOT_URL to publish.", 503);
  return {
    body: [
      "## ReviewPilot AI · AI-generated review",
      "**Quality " +
        score +
        "/100** · " +
        findings.length +
        " findings · " +
        review.files.length +
        " files analyzed",
      breakdown(findings),
      literal(summary),
      literal([recommendation, ...improvements].join("\n")),
      "[View in ReviewPilot AI](" +
        new URL(reviewPath(repo, n), origin).href +
        ")",
    ].join("\n\n"),
    comments: findings.map((f) => ({
      path: f.path,
      line: f.line,
      side: "RIGHT",
      body:
        "**ReviewPilot AI · " +
        f.severity +
        "**\n\n" +
        literal(
          [f.title, f.explanation, f.suggestion, f.snippet]
            .filter(Boolean)
            .join("\n\n"),
        ),
    })),
  };
}
