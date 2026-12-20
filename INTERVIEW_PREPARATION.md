# Talking about ReviewPilot AI

## Two-minute introduction

I’m Khush Raghav. I built ReviewPilot AI to answer a question I kept running into while learning to code. If a reviewer flags a line, how can I understand what went wrong and what I should change?

In the demo, a pull request adds authentication. The file contains a signing key, an overly broad TypeScript type and a debug log. You can open each finding, read the reason and compare a suggested edit. The score rises when those patterns disappear. I like starting with this example because it shows exactly what the score can and cannot tell you.

There are two ways to use the product. The public demo runs simple rules in the browser. It needs no credentials and costs no AI credits. The signed-in workspace sends validated code to Gemini through a Next.js server route and saves the review in Supabase. I used TypeScript across the interface and server, with runtime validation for data coming back from the model.

The most interesting design problem was context. A function might look correct on its own and still call another function with the wrong units. The optional repository index uses embeddings and Pinecone to find related code. The server checks that a match belongs to the allowed repository snapshot before giving the excerpt to Gemini.

I also worked on GitHub pull request jobs, analytics and sandbox billing. A duplicate webhook should not create duplicate work, and a failed AI request should release its credit. Those cases shaped the database design and tests. My next step before public release is to verify the hosted integrations and check how limits behave across multiple server instances.

## Five-minute walkthrough

| Time | Screen and talking points |
| --- | --- |
| 0:00–0:40 | Start at the landing page. Point to the sample repository and PR number. Explain why a review should make it easy to find the exact line. |
| 0:40–1:30 | Open the first finding. Switch to After. Explain the secret loader, typed ID and removed log. A real leaked key must also be rotated. A clean local score still misses logic errors. |
| 1:30–2:20 | Open the demo editor. Run the example, export the report, edit a line and run it again. Search History for the filename. Explain why demo changes stay in session storage. |
| 2:20–3:05 | Go to Pull requests. Filter by status and open a change. Describe how the real GitHub App verifies a delivery, queues work for a commit and leaves comment posting to a human. |
| 3:05–3:55 | Explain repository context using a function that expects cents and a caller that passes dollars. Describe embeddings, snapshot checks, source lines and what happens without a match. Use the architecture diagram if live indexing is unavailable. |
| 3:55–4:30 | Change the Analytics period and repository. Explain the difference between sample data, saved reviews and a generated insight. Show the configured plan allowances on Pricing. Keep checkout in the sandbox. |
| 4:30–5:00 | Open the tests. Show the demo network assertion and a database quota test. Finish with one limitation, the multi-instance rate limiter, and how you would test its replacement. |

## Draw the system on a whiteboard

Start with the browser on the left. Draw a local arrow to session storage for the demo. Draw a second arrow to Next.js for the real account. Supabase Auth identifies the user. Postgres stores their profile, preferences, code reviews and associated findings. An API handler validates inputs, checks capacity, optionally retrieves evidence, calls Gemini, validates the output and saves the result.

Below that path, draw GitHub feeding a signed webhook into a durable job table. A worker claims a job, checks the revision and records a PR review. Draw indexing beside it. Allowed files become chunks, Google turns those chunks into vectors and Pinecone finds close matches. Postgres provides the trusted source excerpts. Draw Stripe last. Its signed events update entitlement while the review service reserves and settles usage in Postgres.

Explain what survives a crash. Browser-only changes can disappear. A database job survives and can be reclaimed after its lease expires. An external API request may already have succeeded, so reconcile before repeating a visible action. Use [the detailed design](PROJECT_ARCHITECTURE.md) for table names, routes, timeouts and tradeoffs.

## 30 questions and answers

### Frontend and web fundamentals

1. **Why use Next.js?** It lets one TypeScript project serve public pages, interactive React components and server endpoints. Secrets stay in server-side handlers.
2. **What does the App Router do?** A folder defines a route segment. A page renders that URL. A layout shares navigation and providers. The workspace group in parentheses shares a layout without adding a URL segment.
3. **When do you need a client component?** When code uses browser state, click handlers or storage. The comparison switch needs React state. The plan description can render on the server.
4. **Why have a separate demo provider?** It seeds known examples and stores changes per tab. The editor selects local rules in this mode. A browser test watches network requests to catch accidental API calls.
5. **What does the demo score measure?** It starts at 100 and subtracts points for matched rules. The sample loses 10 for a hardcoded credential, 6 for any and 2 for a log. Passing the rules cannot prove correctness.
6. **How did you check accessibility?** I checked small viewports, visible focus, semantic headings, keyboard menu dismissal, theme changes and reduced motion. A manual screen-reader review remains useful.

### Backend, authentication and data

7. **What is a REST API?** An HTTP interface organized around resources and operations. Here GET reads availability or data and POST submits work. Some endpoints also use named actions, which are closer to remote commands.
8. **Why validate JSON if TypeScript already defines a type?** Types disappear at runtime. A browser or model can send malformed data. Zod checks actual fields before the server uses them.
9. **How does GitHub login work?** Supabase starts OAuth, GitHub returns to Supabase, then the application callback exchanges a code for a session. The workspace checks the resulting account.
10. **How do authentication and authorization differ?** Authentication answers who signed in. Authorization decides what that person can read or change. A valid session alone gives no right to a different user’s repository.
11. **What does row-level security do?** Postgres applies a policy when a client reads or writes rows. It can limit records to the current user. A service role can bypass these checks, so server workers must verify scope separately.
12. **Why separate reviews and findings?** One review can contain many issues. The parent stores source and score once. Child rows hold severity, line, explanation and fix for each issue.
13. **What is a transaction?** A group of database changes that succeeds or fails together. Saving a review with findings in a database function avoids partially written reports. Usage settlement is a separate step.
14. **What happens if the model returns a result but persistence fails?** The file handler reports a storage error. It should not show an unsaved result as a successful saved review. A pending usage reservation is released on failure.

### Gemini and retrieval

15. **What is the Gemini request flow?** Validate the user, code and limits. Reserve usage if enabled, add optional excerpts, request structured output, validate it, then save the review and return its ID.
16. **Why use structured output?** The UI needs fields it can render and filter consistently. A schema catches missing or badly shaped fields. It cannot establish whether a recommendation makes sense.
17. **What is RAG?** Retrieval-augmented generation means finding relevant material before asking a model to answer. A caller passing dollars and a helper expecting cents make more sense when reviewed together.
18. **What is an embedding?** It is a list of numbers representing the content of a piece of text or code. Similar meaning can produce nearby vectors, even if the words differ.
19. **Why Pinecone and Postgres together?** Pinecone retrieves likely matches by vector similarity. Postgres tracks owners, files, revisions, jobs and saved reviews. A match still needs authorization and integrity checks.
20. **Why split files into overlapping chunks?** A whole file may be too large or mostly unrelated. Overlap helps preserve a definition near a boundary. Too much overlap duplicates content and increases cost.
21. **How do you handle stale indexes?** Compare the indexed snapshot with the expected commit and reject unsuitable matches. Refresh the index after changes. The UI should indicate when context is missing.
22. **How would you evaluate the retrieval layer?** Build a test set with known relevant files. Measure whether those files appear in the first few results, check citations and compare reviews with and without context. I would report numbers only after running that experiment.

### Events, billing and reliability

23. **Why use both OAuth and a GitHub App?** OAuth supports user sign-in and browsing. An installation grants scoped repository permissions and supplies events for background PR analysis.
24. **How do you handle duplicate webhooks?** Verify the delivery, record its identifier and use database constraints to recognize repeated work. A duplicate delivery should not enqueue another analysis for the same revision.
25. **Why use a job queue?** External services can be slow. A durable job survives a short-lived request. A worker can claim it, save the outcome and retry temporary failures later.
26. **How do you prevent automatic posting of bad advice?** Keep analysis and publication separate. A person previews the proposed comments and decides whether to publish. Ambiguous timeouts need reconciliation on GitHub.
27. **Why wait for a Stripe webhook?** A browser redirect is easy to revisit. The server verifies the signed event, fetches current subscription state and checks the correct customer and price before granting access.
28. **What stops two tabs using the last credit?** A short database lock serializes reservations for the account. The next request sees the pending credit. Failed work releases its hold and abandoned reservations expire.
29. **How is rate limiting different from a monthly quota?** Rate limits control bursts. Quotas count work over a billing period. In-memory limits reset or multiply across processes, so I would add a shared atomic limiter for multiple replicas.
30. **What would you change before scaling?** I would measure queue age, provider latency, error rates and database load. Then I would bound concurrency, reconcile delayed events and test two accounts across multiple instances. I would also confirm deletion and retention behavior with each provider.
