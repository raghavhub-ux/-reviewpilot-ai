import {
  Frame,
  Features,
  Plans,
  Close,
  Questions,
  Actions,
} from "@/components/public-site";
import { Flight } from "@/components/flight";
import { Walkthrough } from "@/components/walkthrough";
import { publicMeta, origin, pages } from "@/lib/public-site";

export const metadata = publicMeta("/");
export default function Home() {
  const schema = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "ReviewPilot AI",
    url: origin,
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Web",
    description: pages["/"][1],
    author: {
      "@type": "Person",
      name: "Khush Raghav",
      url: "https://github.com/raghavhub-ux",
    },
  };
  return (
    <Frame>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(schema).replace(/</g, "\\u003c"),
        }}
      />
      <section className="launch-hero">
        <div className="hero-copy enter">
          <p className="kicker flex gap-3 items-center">
            <span className="w-7 h-px bg-primary" /> AI-powered code review
          </p>
          <h1>
            Catch bugs
            <br />
            <span>before they ship.</span>
          </h1>
          <p className="lead">
            Review code and GitHub pull requests with Gemini. See the exact
            lines that need attention and how to fix them.
          </p>
          <Actions />
        </div>
        <Flight />
      </section>
      <Walkthrough />
      <Features />
      <Plans />
      <Questions />
      <Close />
    </Frame>
  );
}
