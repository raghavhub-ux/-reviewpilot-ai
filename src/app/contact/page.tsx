import { Frame, Intro } from "@/components/public-site";

import { publicMeta } from "@/lib/public-site";
export const metadata = publicMeta("/contact");
export default function Page() {
  return (
    <Frame>
      <Intro label="Contact" title="Talk to the developer.">
        Reach Khush Raghav through GitHub for project questions, feedback or
        collaboration.
      </Intro>
      <article className="prose">
        <h2>Project feedback</h2>
        <p className="copy">
          For a reproducible UI problem, include the page, browser, steps and
          expected result. Use sample code and remove account information from
          screenshots.
        </p>
        <a
          className="text-link"
          href="https://github.com/raghavhub-ux/-reviewpilot-ai/issues"
        >
          View GitHub issues ↗
        </a>
        <h2>Private requests</h2>
        <p className="copy">
          For privacy or security concerns, use a private contact method listed
          on the author’s profile if available. Never post credentials, private
          code or account details in a public issue.
        </p>
        <a className="text-link" href="https://github.com/raghavhub-ux">
          Khush Raghav on GitHub ↗
        </a>
      </article>
    </Frame>
  );
}
