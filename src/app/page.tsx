import Link from "next/link";
import {
  ArrowRight,
  ChevronDown,
  GitBranch,
  GitPullRequest,
  Maximize2,
  Play,
  ChartNoAxesCombined,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  FolderGit2,
} from "lucide-react";
import { Brand, Mark } from "@/components/brand";
import { MarketingNav } from "@/components/marketing-nav";
import { Waves } from "@/components/waves";
import { Button } from "@/components/ui/button";
import { CodeView, Findings } from "@/components/review";
import { sample } from "@/demo/fixtures";
import { checkSnippet } from "@/demo/checks";

function ReviewPreview() {
  const { findings, score } = checkSnippet(sample);
  return (
    <section
      aria-label="Sample code review"
      className="enter mx-auto w-full max-w-[1060px] p-1.5 rounded-[21px] border border-foreground/15 bg-foreground/[.055] shadow-[0_32px_120px_-50px_#0cc7a850] backdrop-blur-lg sm:p-2"
    >
      <div className="panel overflow-hidden shadow-xl">
        <div className="flex items-center gap-3 sm:gap-5 border-b px-4 sm:px-6 h-[56px] text-[13px] font-medium">
          <div className="hidden sm:flex gap-[7px] pr-5 border-r py-1">
            <i className="size-2.5 bg-[#fe625f] rounded-full" />
            <i className="size-2.5 bg-[#ffbf48] rounded-full" />
            <i className="size-2.5 bg-[#37ce6b] rounded-full" />
          </div>
          <span className="flex gap-2 items-center">
            <FolderGit2 size={17} className="text-muted-foreground" />
            acme/platform
          </span>
          <span className="hidden sm:flex items-center gap-1.5 rounded-md bg-muted text-muted-foreground px-2 py-1 font-mono text-xs">
            <GitBranch size={13} />
            feat/auth
          </span>
          <span className="ml-auto text-muted-foreground text-xs">Demo</span>
          <span className="hidden md:flex items-center gap-1.5 text-primary text-xs border border-primary/20 rounded-full bg-primary/5 py-1 px-2.5">
            <CheckCircle2 size={13} />
            Review complete
          </span>
          <Button asChild variant="ghost" size="icon-sm">
            <Link aria-label="Open full review" href="/demo/reviews/demo-0">
              <Maximize2 />
            </Link>
          </Button>
        </div>
        <div className="grid md:grid-cols-[54%_46%]">
          <div className="min-w-0 border-b md:border-b-0 md:border-r bg-background/50">
            <div className="flex border-b">
              <div className="flex gap-2 items-center h-11 border-b-2 border-primary px-5 font-mono text-xs bg-card">
                <span className="bg-blue-500 font-semibold text-[10px] px-0.5 text-white rounded-xs">
                  TS
                </span>
                auth.ts
              </div>
            </div>
            <CodeView source={sample} findings={findings} />
          </div>
          <div className="p-4 sm:p-6">
            <div className="flex items-center gap-2 text-base sm:text-lg font-semibold mb-4">
              <Mark size={22} />
              Review summary{" "}
              <span className="text-primary ml-auto font-mono">
                {score}
                <small className="text-muted-foreground text-xs">/100</small>
              </span>
            </div>
            <Findings items={findings} />
          </div>
        </div>
      </div>
    </section>
  );
}
const features = [
  {
    icon: ShieldCheck,
    title: "Actionable findings",
    text: "Jump from a flagged line to its severity, why it matters, and a suggested fix.",
    url: "/demo/reviews/demo-0",
  },
  {
    icon: GitPullRequest,
    title: "Pull request reviews",
    text: "Browse sample branches and open the changed code directly in the editor.",
    url: "/demo/pull-requests",
  },
  {
    icon: ChartNoAxesCombined,
    title: "Quality trends",
    text: "Track review volume, scores, and issue severity across your repositories.",
    url: "/demo/analytics",
  },
];
const questions = [
  [
    "Can I try ReviewPilot without an account?",
    "Yes. Open the demo to explore the workspace, edit a sample, and run a review. Sign in to save AI reviews.",
  ],
  [
    "Is the demo using AI?",
    "The demo uses a small set of local pattern checks with illustrative scores. Sign in for Gemini reviews when a server key is configured.",
  ],
  [
    "What happens to my code?",
    "Demo checks run locally. Gemini reviews send code and language to Google. Signed-in reviews and code are saved in your account until deleted. Demo checks stay in this tab. Remove secrets first.",
  ],
  [
    "Which languages can I edit?",
    "The playground supports TypeScript, JavaScript, Python, C, C++, Go, Rust, and Java. Sample checks vary by language.",
  ],
];
export default function Home() {
  return (
    <>
      <MarketingNav />
      <main>
        <div className="relative isolate px-4 sm:px-8">
          <Waves />
          <div className="relative enter flex flex-col items-center text-center pt-16 sm:pt-[76px] pb-14 sm:pb-[64px]">
            <span className="flex items-center gap-2 rounded-full text-xs sm:text-[13px] font-medium border border-primary/20 bg-primary/[.06] text-primary py-1.5 px-3.5">
              <Sparkles size={14} />
              AI-powered code review
            </span>
            <h1 className="mt-6 font-semibold text-[clamp(2.2rem,7.9vw,5.45rem)] leading-[1.06] tracking-[-.065em]">
              Review code faster.
              <br />
              <span className="text-transparent bg-clip-text bg-linear-to-r from-[#008267] via-[#008c85] to-[#1161a3] dark:from-[#77ffd1] dark:via-[#45edce] dark:to-[#60bcff]">
                Ship with confidence.
              </span>
            </h1>
            <p className="text-muted-foreground mt-6 text-base sm:text-[19px] leading-[1.55] max-w-[560px] text-balance">
              Catch bugs, spot security risks, and get actionable feedback on
              every pull request with ReviewPilot AI.
            </p>
            <div className="flex gap-3 sm:gap-4 mt-8">
              <Button
                asChild
                size="lg"
                className="h-12 rounded-[10px] sm:text-[15px] sm:has-[>svg]:px-6 gap-3 font-semibold shadow-[0_0_28px_#3cebc126] hover:-translate-y-0.5"
              >
                <Link href="/demo/editor">
                  Start reviewing <ArrowRight className="size-[18px]" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="h-12 rounded-[10px] sm:text-[15px] sm:has-[>svg]:px-6 gap-2.5 dark:bg-card/85 dark:border-white/20 hover:-translate-y-0.5"
              >
                <Link href="/demo/dashboard">
                  <Play className="size-[15px]" />
                  View demo
                </Link>
              </Button>
            </div>
          </div>
          <ReviewPreview />
        </div>
        <div className="mx-auto max-w-[1110px] px-6">
          <section className="pt-28 pb-20" id="features">
            <p className="kicker">Features</p>
            <h2 className="mt-3 mb-9 text-4xl sm:text-5xl font-semibold tracking-tighter">
              From first pass to final merge.
            </h2>
            <div className="grid md:grid-cols-3 gap-4">
              {features.map(({ icon: Icon, title, text, url }) => (
                <Link
                  key={title}
                  href={url}
                  className="group panel p-6 hover:border-primary/50 transition"
                >
                  <Icon className="text-primary mb-9" />
                  <h3 className="font-semibold text-lg flex justify-between items-center">
                    {title}
                    <ArrowRight
                      size={18}
                      className="group-hover:translate-x-1 transition"
                    />
                  </h3>
                  <p className="muted leading-relaxed mt-2">{text}</p>
                </Link>
              ))}
            </div>
          </section>
          <section
            id="how-it-works"
            className="py-20 border-y grid md:grid-cols-2 gap-10"
          >
            <div>
              <h2 className="text-4xl tracking-tighter font-semibold">
                How it works
              </h2>
              <Button asChild className="mt-6">
                <Link href="/demo/editor">
                  Try the editor
                  <ArrowRight />
                </Link>
              </Button>
            </div>
            <ol className="space-y-8">
              {[
                "Paste a snippet or open a demo pull request.",
                "Run a sample review and inspect each finding.",
                "Edit your code and compare scores in History.",
              ].map((step, i) => (
                <li className="flex gap-5" key={step}>
                  <span className="font-mono text-primary">0{i + 1}</span>
                  {step}
                </li>
              ))}
            </ol>
          </section>
          <section id="faq" className="py-20 max-w-[740px] mx-auto">
            <h2 className="text-4xl tracking-tighter font-semibold mb-8">
              Frequently asked questions
            </h2>
            {questions.map(([q, a]) => (
              <details key={q} className="group border-b py-5">
                <summary className="font-medium flex justify-between items-center gap-4">
                  {q}
                  <ChevronDown
                    size={18}
                    className="group-open:rotate-180 transition shrink-0"
                  />
                </summary>
                <p className="muted mt-4 leading-relaxed">{a}</p>
              </details>
            ))}
          </section>
        </div>
      </main>
      <footer className="flex items-center justify-between border-t p-6 sm:px-[8%]">
        <Brand />
        <Link href="/demo/dashboard" className="muted hover:text-primary">
          Open demo →
        </Link>
      </footer>
    </>
  );
}
