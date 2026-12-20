import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Play,
  GitPullRequest,
  ScanSearch,
  ChartSpline,
  CodeXml,
  Check,
  ChevronDown,
} from "lucide-react";
import { Brand, Mark } from "./brand";
import { MarketingNav } from "./marketing-nav";
import { seedHistory } from "@/demo/fixtures";
import { billingEnabled, usageLimits } from "@/services/billing/usage";
import { stripeSetup } from "@/services/billing/stripe";
import "./public-site.css";

export const github = "https://github.com/raghavhub-ux";
const groups = [
  [
    "Product",
    ["Features", "/features"],
    ["Pricing", "/pricing"],
    ["Live demo", "/demo/dashboard"],
  ],
  [
    "ReviewPilot",
    ["About", "/about"],
    ["Contact", "/contact"],
    ["GitHub", github + "/-reviewpilot-ai"],
  ],
  ["Legal", ["Privacy policy", "/privacy"], ["Terms of service", "/terms"]],
] as const;
export function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="site">
      <MarketingNav />
      <main id="main" className="wrap">
        {children}
      </main>
      <footer className="border-t">
        <div className="wrap grid gap-9 py-14 grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1fr]">
          <div>
            <Brand />
            <p className="mt-4 muted">
              Built by{" "}
              <a className="hover:text-primary" href={github}>
                Khush Raghav
              </a>
            </p>
          </div>
          {groups.map(([name, ...links]) => (
            <nav
              aria-label={name + " links"}
              key={name}
              className="flex flex-col gap-3 text-sm"
            >
              <strong className="mb-1 font-medium">{name}</strong>
              {links.map(([label, url]) => (
                <Link
                  className="text-muted-foreground hover:text-primary"
                  key={url}
                  href={url}
                >
                  {label}
                </Link>
              ))}
            </nav>
          ))}
        </div>
      </footer>
    </div>
  );
}

export function Actions() {
  return (
    <div className="actions">
      <Link className="action" href="/signup">
        Get started <ArrowRight size={18} />
      </Link>
      <Link className="action secondary" href="/demo/dashboard">
        <Play size={15} fill="currentColor" /> Try live demo
      </Link>
    </div>
  );
}
export function Close() {
  return (
    <section className="block-section text-center">
      <div className="inline-block mb-4">
        <Mark size={45} />
      </div>
      <h2>Start with a sample pull request.</h2>
      <p className="mt-4 text-muted-foreground">
        Explore the demo without signing in, or create an account to save your
        reviews.
      </p>
      <Actions />
    </section>
  );
}
export function Intro({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="intro enter">
      <p className="kicker">{label}</p>
      <h1>{title}</h1>
      {children && <p className="lead">{children}</p>}
    </header>
  );
}

const steps = [
  {
    icon: CodeXml,
    name: "Review a snippet",
    body: "Paste code into the editor or import a supported GitHub file. Open a finding to see the line, severity and suggested fix.",
    label: "Open a sample review",
    href: "/demo/compare",
  },
  {
    icon: GitPullRequest,
    name: "Connect GitHub",
    body: "Install the GitHub App on a personal repository. Review a pull request manually or enable reviews on eligible changes. You decide whether to post comments.",
    label: "Browse sample pull requests",
    href: "/demo/pull-requests",
  },
  {
    icon: ScanSearch,
    name: "Bring in repository context",
    body: "An optional index helps Gemini find related code outside the diff. Inspect the source excerpts and check that the advice matches the repository.",
    label: "Explore sample repositories",
    href: "/demo/repositories",
  },
];
export function Features() {
  const reviews = seedHistory(0);
  const average = Math.round(
    reviews.reduce((n, r) => n + r.score, 0) / reviews.length,
  );
  const bars = Array.from(
    { length: 14 },
    (_, i) =>
      reviews.filter((r) => Math.floor(-r.created / 86400000) === 13 - i)
        .length,
  );
  return (
    <section id="how-it-works" className="block-section">
      <p className="kicker">How it works</p>
      <h2>From a single file to a pull request.</h2>
      <ol className="grid md:grid-cols-3 gap-9 md:gap-12 mt-12">
        {steps.map(({ icon: Icon, name, body, label, href }) => (
          <li key={href} className="flex flex-col items-start">
            <Icon size={25} className="text-primary" />
            <h3 className="mt-5">{name}</h3>
            <p className="copy">{body}</p>
            <Link className="text-link mt-auto" href={href}>
              {label}
              <ArrowUpRight size={15} />
            </Link>
          </li>
        ))}
      </ol>
      <div className="analytics-feature">
        <div>
          <ChartSpline className="text-primary mb-5" />
          <h3>Track quality over time</h3>
          <p className="copy">
            Compare review volume, scores and recurring issues. Filter by
            repository to see where to focus your next review.
          </p>
          <Link className="text-link" href="/demo/analytics">
            Explore analytics <ArrowUpRight size={15} />
          </Link>
        </div>
        <figure>
          <figcaption className="flex flex-wrap justify-between gap-2 muted">
            <span>Sample history · {reviews.length} reviews</span>
            <span>
              Average score <b className="text-foreground">{average}/100</b>
            </span>
          </figcaption>
          <div
            className="bars"
            role="img"
            aria-label={
              "Daily sample reviews, oldest first: " + bars.join(", ")
            }
          >
            {bars.map((n, i) => (
              <span key={i} style={{ height: Math.max(2, n * 30) + "%" }} />
            ))}
          </div>
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>14 days</span>
            <span>Today</span>
          </div>
        </figure>
      </div>
    </section>
  );
}
export function Plans() {
  const { free, pro } = usageLimits();
  const active = billingEnabled();
  const sandbox = !!stripeSetup();
  return (
    <section className="block-section plans">
      <p className="kicker">Pricing</p>
      <h2>Choose a monthly allowance.</h2>
      <p className="copy">
        {active
          ? "Usage limits are enabled."
          : "Billing is off. These limits are configured but currently unenforced."}{" "}
        {sandbox
          ? "Only Stripe test payments are supported. Check Billing for the current test price and availability."
          : "Checkout is unavailable. Real payments are disabled."}
      </p>
      <div className="grid md:grid-cols-2 gap-5 my-8">
        {[
          ["Free", free, "No payment required"],
          ["Pro", pro, "Stripe sandbox only"],
        ].map(([name, n, status], i) => (
          <article key={name} className="panel p-6 sm:p-9">
            <h3>{name}</h3>
            <p className="muted mt-1">{status}</p>
            <p className="my-7">
              <b className="font-medium text-5xl tracking-tighter">{n}</b>{" "}
              credits / month
            </p>
            {[
              "File and pull request reviews",
              "Review history and analytics",
              "AI insights",
            ].map((s) => (
              <p key={s} className="flex items-center gap-3 mb-3 text-sm">
                <Check className="text-primary" size={16} />
                {s}
              </p>
            ))}
            <Link
              className="text-link mt-5"
              href={!i ? "/signup" : sandbox ? "/billing" : "/demo/analytics"}
            >
              {!i
                ? "Create an account"
                : sandbox
                  ? "Check sandbox billing"
                  : "Explore sample analytics"}
              <ArrowRight size={16} />
            </Link>
          </article>
        ))}
      </div>
      <p className="muted leading-6 max-w-3xl">
        When enabled, a saved file review, saved PR review or successful AI
        insight uses one credit. Allowances reset on the first day of each month
        at midnight UTC. The local demo uses no credits.
      </p>
    </section>
  );
}
export function Questions() {
  return (
    <section
      id="faq"
      className="block-section grid md:grid-cols-[1fr_1.45fr] gap-8"
    >
      <h2>Frequently asked questions</h2>
      <div>
        {[
          [
            "Do I need an account?",
            "You can run sample checks, edit code and explore the dashboard in the demo. Sign in to save Gemini reviews when the service is configured.",
          ],
          [
            "How does the demo score work?",
            "Local rules flag patterns like a hardcoded secret or debug output. Each finding deducts points based on severity. Even a perfect score can miss bugs.",
          ],
          [
            "What leaves my browser?",
            "Demo checks run locally. Real reviews send selected code to Gemini and store results in Supabase. Optional repository indexing also uses Pinecone. Remove secrets and get permission first.",
          ],
          [
            "Will ReviewPilot post to GitHub automatically?",
            "Automatic analysis can run on eligible PR changes. Posting comments is a separate manual action. ReviewPilot does not merge pull requests.",
          ],
          [
            "Which languages can I try?",
            "The editor includes examples for TypeScript, JavaScript, Python, Go, Java, C, C++ and Rust. Sample checks vary by language.",
          ],
        ].map(([q, a]) => (
          <details key={q} className="group border-b py-5">
            <summary className="flex items-center justify-between gap-5 font-medium">
              {q}
              <ChevronDown
                size={18}
                className="group-open:rotate-180 transition shrink-0"
              />
            </summary>
            <p className="copy mb-0">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
