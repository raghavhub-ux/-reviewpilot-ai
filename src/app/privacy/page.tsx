import { Frame, Intro } from "@/components/public-site";
import Link from "next/link";

import { publicMeta } from "@/lib/public-site";
export const metadata = publicMeta("/privacy");
export default function Page() {
  return (
    <Frame>
      <Intro
        label="Draft · Owner review required before launch"
        title="Privacy policy"
      >
        This draft describes the current code. The owner must confirm provider
        settings, retention periods and a private contact channel before public
        use.
      </Intro>
      <article className="prose">
        <h2>Demo and preferences</h2>
        <p className="copy">
          The demo stores example reviews and edits in this tab’s session
          storage. Reset the demo in Settings to clear local changes. Your theme
          can persist across sessions. The host may process ordinary request
          data such as IP addresses and browser details.
        </p>
        <h2>Accounts and reviews</h2>
        <p className="copy">
          Supabase handles authentication and session cookies. Account details,
          preferences, review code, findings and linked repository records are
          stored to provide history and analytics. Gemini receives review inputs
          and optional context. AI insights use aggregate statistics. Only
          submit code you have permission to share.
        </p>
        <h2>Connected services</h2>
        <p className="copy">
          GitHub supplies authorized repository content and pull requests. If
          you enable indexing, Google processes eligible code for embeddings,
          Pinecone stores vectors and metadata, and Supabase stores indexed
          source and saved excerpts. Manually published comments are visible to
          people with access to the pull request. Sandbox billing uses Stripe
          customer and subscription information and stores usage records in
          Supabase.
        </p>
        <h2>Deletion and requests</h2>
        <p className="copy">
          Delete a saved file review in History. Removing an index schedules
          vector cleanup and leaves previously saved review excerpts in place.
          File deletion does not remove PR, billing or provider records. Contact
          the developer about other requests. The retention schedule and
          applicable privacy rights still require owner review.
        </p>
        <Link className="text-link" href="/contact">
          Contact the developer
        </Link>
      </article>
    </Frame>
  );
}
