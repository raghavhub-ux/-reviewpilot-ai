import { Frame, Intro, Close, Features } from "@/components/public-site";

import { Walkthrough } from "@/components/walkthrough";
import { publicMeta } from "@/lib/public-site";
export const metadata = publicMeta("/features");
export default function Page() {
  return (
    <Frame>
      <Intro label="Features" title="Review changes in context.">
        Follow the sample pull request from the flagged lines to the proposed
        changes. Switch between Before and After to see how the local checks
        respond.
      </Intro>
      <Walkthrough />
      <Features />
      <Close />
    </Frame>
  );
}
