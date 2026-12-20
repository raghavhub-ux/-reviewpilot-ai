import { Frame, Intro, Close } from "@/components/public-site";

import { publicMeta } from "@/lib/public-site";
export const metadata = publicMeta("/about");
export default function Page() {
  return (
    <Frame>
      <Intro label="About" title="A second pair of eyes for your code.">
        Khush Raghav built ReviewPilot AI to make code review easier to learn,
        from the first warning to the final decision.
      </Intro>
      <article className="prose">
        <h2>Why build it?</h2>
        <p className="copy">
          A warning is more useful when you can see what triggered it.
          ReviewPilot pairs findings with the original code, an explanation and
          a suggested change you can check yourself.
        </p>
        <h2>How the project works</h2>
        <p className="copy">
          The editor and dashboard share a Next.js workspace. Gemini handles
          signed-in reviews, Supabase stores the results and an optional
          Pinecone index brings in related repository code. The public demo uses
          local rules so anyone can explore those screens without credentials.
        </p>
        <a
          className="text-link"
          href="https://github.com/raghavhub-ux/-reviewpilot-ai"
        >
          Read the source on GitHub ↗
        </a>
      </article>
      <Close />
    </Frame>
  );
}
