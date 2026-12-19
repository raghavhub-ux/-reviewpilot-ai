# Architecture

## Runtime

Next.js App Router renders the marketing page and shared document. The theme provider applies a class to the root. Tailwind v4 maps CSS variables to both palettes. shadcn/ui primitives use Radix for dialog focus management and switch behavior. Local Geist and Geist Mono provide UI and code typography.

The `(workspace)` route group shares a client provider and a collapsible navigation shell. Its initial loading state keeps browser storage and locale-specific dates out of server markup. A tab can load a report directly if its ID is in the tab's session. Unknown IDs show a link to History. Browser data is untrusted and provides no authorization.

## Source map

| Path | Responsibility |
| --- | --- |
| `src/app` | Route entry points, root layout, icon and global styling |
| `src/components/ui` | Local shadcn/ui button, input, label, switch and dialog |
| `src/components/workspace` | Navigation, Monaco wrapper, shared lists and Recharts overview |
| `src/components` | Brand, auth forms, theme, animated background and review rendering |
| `src/lib/models.ts` | Typed snippets, reports, findings, repositories and pull requests |
| `src/demo` | Fixtures, local checks, session state and reset |
| `src/services/contracts.ts` | Type-only interfaces for future adapters |
| `scripts/monaco.mjs` | Same-origin editor distribution during installation |
| `tests/workspace.spec.ts` | Chromium coverage for navigation and primary workflows |

## Data flow

- The editor accepts a repository name, PR ID or review ID as a query parameter. It resolves source locally. Source text stays out of the URL.
- Monaco loads on demand in the browser. Review submission creates a report, updates the shared state and navigates to its ID. The report view renders code as escaped text.
- History, dashboard and analytics derive metrics from the same array. Date filters use local calendar days. Example entries are seeded relative to session creation.
- Tracking controls the sample PR list. Removing a repository retains earlier reports. New mock repositories have a language example and no generated pull requests.

## Integration plan

Keep the demo path independent. The empty names in `.env.example` are reservations. Do not expose secrets to client components.

1. **Supabase** will provide authentication, workspace membership and a server-side `ReviewStore`. Derive scope from the verified session, enforce row-level security and test cross-workspace isolation. Store findings separately from source and define retention before accepting private code.
2. **GitHub App** will implement `SourceControl`. Validate installation permissions and webhook signatures, deduplicate delivery IDs and load only authorized revisions. The current one-file PR sample will need a multi-file diff model.
3. **Pinecone** can back `ContextIndex`. Partition chunks by workspace and repository, retain file and revision metadata and remove stale revisions on updates or revocation.
4. **RAG** will retrieve allowed chunks for the changed code within a token budget. Treat repository text as untrusted data, record citations and support review without retrieval.
5. **Gemini** will implement `ReviewEngine` behind a server boundary. Apply request limits, redact sensitive inputs, validate returned severity and line ranges, then save a normalized report. Keep provider errors separate from successful reviews with zero findings.

No provider SDK, webhook, credential exchange or remote inference runs in this version.
