import { Frame, Intro } from "@/components/public-site";
import Link from "next/link";

import { publicMeta } from "@/lib/public-site";
export const metadata = publicMeta("/terms");
export default function Page() {
  return (
    <Frame>
      <Intro
        label="Draft · Owner review required before launch"
        title="Terms of service"
      >
        The owner must review these draft terms, eligibility, provider
        conditions and governing law before public use.
      </Intro>
      <article className="prose">
        <h2>Permitted use</h2>
        <p className="copy">
          Use authorized accounts and submit only content you may share with the
          configured services. Remove secrets and personal information. Do not
          bypass account limits, disrupt the service or access someone else’s
          data.
        </p>
        <h2>Code and feedback</h2>
        <p className="copy">
          You retain your rights in the code you submit and allow processing
          needed to run the requested review. Suggestions and scores can be
          inaccurate. Check the diff, run your tests and make your own decision
          before publishing comments or merging code.
        </p>
        <h2>Integrations and availability</h2>
        <p className="copy">
          Third-party provider terms and usage costs can apply. Only enable
          automation for repositories where you have permission. Access depends
          on configuration and quotas. The demo is temporary and uses local
          checks. Stripe checkout, if enabled, is for testing only.
        </p>
        <h2>Changes and questions</h2>
        <p className="copy">
          This preview can change or become unavailable. Keep your own copy of
          important work. The owner must establish a notice process before these
          terms take effect.
        </p>
        <Link className="text-link" href="/contact">
          Contact the developer
        </Link>
      </article>
    </Frame>
  );
}
