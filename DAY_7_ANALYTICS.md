# Day 7 · Review analytics and Gemini insights

Open **Analytics** from a signed-in workspace. Choose file reviews, pull request reviews or both. Filter by repository, including Playground, and choose 7, 14, 30 or 90 days. **Refresh analytics** reloads stored data. A new filter or refresh clears the generated recommendation.

## Reading the report

- The window includes today so far, in UTC. The comparison covers the same number of calendar days immediately before this window. Large changes can reflect different review volume or an incomplete day.
- A score is the rounded arithmetic mean of review scores out of 100. Each saved review counts once, including repeat submissions. Repository health measures the selected submissions only. It cannot estimate repository-wide coverage.
- The line shows the mean score for each day. Days without reviews have no score. Columns show review count. **Daily data** provides the underlying numbers.
- Active days count dates with at least one review. Use these counts to understand review activity. They cannot measure an individual's productivity.
- High + critical counts findings in those two categories. A finding is recurring when its title appears in at least two reviews after ignoring case and extra whitespace. The list shows up to six titles, ranked by affected review count and then severity. A link opens a matching file review or the current PR detail. Similar wording can describe different defects.
- **Print / Save PDF** opens the browser print dialog. Choose Save as PDF and disable browser headers and footers for a clean report. The export includes the current selection, repository names, findings and any generated insight. Check these before sharing.

## Setup and privacy

Use the Day 3 Supabase setup for file reviews. Apply the Day 5 migration once if you also need PR statistics. The combined view falls back to file results with a warning when PR history is unavailable. There is no Day 7 migration.

The API reads the signed-in user's review and finding metadata under Supabase row-level security. It reads pages of 200 records with a safety limit of 5,000 review rows per source across the selected and previous periods, before filtering by repository. Use a shorter period for larger histories. Responses are private and uncached. Demo mode continues using its own local charts.

The default suggestion uses local rules. **Generate insight** requests Gemini only on demand. It requires the existing server-side `GEMINI_API_KEY` and optionally `GEMINI_MODEL`. The server rebuilds the report for the signed-in account. Only aggregate counts, scores and the period length are sent to Gemini. File contents, titles, identifiers and names are excluded. The result appears in the open report and is not persisted. Check it against the data before acting.

Each successful generation consumes one credit when billing is enabled, including regeneration. A process-level limit allows three attempts per account and thirty total per rolling minute. These controls supplement provider quotas. Gemini calls can incur costs. Viewing a report or printing it does not request new AI work.

## Verification

1. Run `npm run test:api` and the Playwright suite with `npm test`. The analytics tests use fixtures, including a mock Gemini transport.
2. In a test workspace, compare the dashboard and report at matching UTC dates. Check a day without reviews, a repeated title and a review that appears only in the previous period.
3. Check two different test users see their own saved reviews. Confirm the demo remains separate.
4. Use print preview in both themes. If a test Gemini key and credits are available, generate one recommendation and verify the usage count. No live credentials are needed for the automated suite.
