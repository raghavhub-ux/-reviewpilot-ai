import type { Finding, Snippet } from "@/lib/models";
import {
  ChevronDown,
  CircleAlert,
  OctagonAlert,
  TriangleAlert,
  Info,
  CheckCircle2,
} from "lucide-react";
import { cn } from "@/lib/utils";
export const severityStyle = {
  Critical: {
    icon: OctagonAlert,
    color: "text-rose-800 dark:text-rose-400",
    bg: "bg-rose-500/20",
  },
  High: {
    icon: CircleAlert,
    color: "text-destructive",
    bg: "bg-destructive/10",
  },
  Medium: { icon: TriangleAlert, color: "text-warning", bg: "bg-warning/10" },
  Low: { icon: Info, color: "text-info", bg: "bg-info/10" },
};
function highlight(line: string) {
  return line
    .split(
      /('.*?'|".*?"|\b(?:import|export|from|async|await|function|const|var|return|if|def|class|func|fn|let|package|public|static)\b|\b(?:any|null|true|false|void)\b|\w+(?=\())/g,
    )
    .map((token, i) => {
      if (i % 2 === 0) return token;
      const color = /^['"]/.test(token)
        ? "text-emerald-800 dark:text-emerald-300"
        : /^(any|null|true|false|void)$/.test(token)
          ? "text-orange-800 dark:text-orange-300"
          : /^(import|export|from|async|await|function|const|var|return|if|def|class|func|fn|let|package|public|static)$/.test(
                token,
              )
            ? "text-purple-700 dark:text-[#ca9aff]"
            : "text-blue-700 dark:text-[#80beff]";
      return (
        <span key={i} className={color}>
          {token}
        </span>
      );
    });
}
export function CodeView({
  source,
  findings,
}: {
  source: Snippet;
  findings: Finding[];
}) {
  return (
    <div
      className="min-w-0 overflow-auto font-mono text-[13px] leading-7 py-4 bg-background/50 max-h-[600px] focus-visible:outline-offset-[-2px]"
      tabIndex={0}
      role="region"
      aria-label="Reviewed source"
    >
      <div className="min-w-full w-max">
        {source.code.split(/\r\n?|\n/).map((line, i) => {
          const issue = findings.find((f) => f.line === i + 1);
          return (
            <div
              key={i}
              className={cn(
                "whitespace-pre pr-5",
                issue && severityStyle[issue.severity].bg,
              )}
            >
              <span
                aria-hidden="true"
                className="inline-block w-12 mr-5 text-right text-muted-foreground select-none"
              >
                {i + 1}
              </span>
              {line.length < 1500 ? highlight(line) : line}
            </div>
          );
        })}
      </div>
    </div>
  );
}
export function Findings({ items }: { items: Finding[] }) {
  if (!items.length)
    return (
      <p className="muted flex gap-2">
        <CheckCircle2 className="text-primary shrink-0" size={18} />
        No sample checks matched. This is not a guarantee of code quality.
      </p>
    );
  return (
    <div className="space-y-3">
      {items.map(({ severity, title, line, detail, fix }, i) => {
        const { icon: Icon, color, bg } = severityStyle[severity];
        return (
          <details
            className="group border rounded-lg bg-background/40 [overflow-wrap:anywhere]"
            key={i + "-" + title}
            open={i === 0}
          >
            <summary className="flex items-center gap-2 p-3 text-sm font-medium list-none">
              <Icon size={17} className={cn("shrink-0", color)} />
              {title}
              <span
                className={cn(
                  "ml-auto shrink-0 whitespace-nowrap py-0.5 px-2 rounded text-[11px]",
                  bg,
                  color,
                )}
              >
                {severity}
              </span>
              <ChevronDown
                className="group-open:rotate-180 transition-transform text-muted-foreground shrink-0"
                size={15}
              />
            </summary>
            <div className="px-4 pb-4 text-[13px] leading-relaxed text-muted-foreground">
              <span className="font-mono text-xs text-foreground">
                {line === null ? "File-wide" : "Line " + line} ·{" "}
              </span>
              {detail}
              <p className="mt-2">
                <span className="text-primary font-medium">Suggested fix </span>
                {fix}
              </p>
            </div>
          </details>
        );
      })}
    </div>
  );
}
