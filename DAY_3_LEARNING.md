# Day 3 • How a review survives a logout

## Follow one example

Suppose Khush submits a file named sum.py with the line `return a-b`. The editor holds the text in React state. Clicking Analyze Code sends the filename, language and code to a Next.js endpoint. If the user is signed in, Gemini receives the language and code. A possible finding is that addition was expected. The server checks the answer and asks PostgreSQL to save everything together. The database returns a review ID and creation time. The browser opens /reviews followed by that ID.

A reload clears React memory. The app reads the signed-in user's saved reviews from Supabase and finds the ID again. A second user who copies the URL cannot see that row. In the demo, checks run in the browser instead and a tab has its own sample data.

## The pieces

- **Supabase** provides a PostgreSQL database, account management and an API that the JavaScript clients can call. The publishable key identifies the project. A user's session identifies who is making a request.
- **Authentication** answers who signed in. Supabase handles passwords, email verification and GitHub sign-in. The application never inserts a password into the profiles table.
- **Session** means the signed-in state maintained across requests. Supabase supplies a short-lived access token and a refresh token. The SSR library keeps session data in cookies so the browser and Next.js can both participate. Treat these values as private. The browser client needs access to its cookies, so avoid unsafe HTML and untrusted scripts.
- **PKCE** ties a one-time login code to a verifier stored by the browser that started the flow. The callback exchanges them for a session. Opening the email on another device can lose that verifier.
- **Authorization** answers which actions this account may take. The server checks identity before spending Gemini quota. PostgreSQL applies Row Level Security (RLS) to each table even if someone calls the database API directly.
- **Database** means persistent structured storage. A table is a collection of rows with named columns. A primary key identifies a row. A foreign key points to another row and prevents invalid relationships. An index helps PostgreSQL find matching rows efficiently.
- **Transaction** means related writes succeed together or roll back together. If one invalid finding fails a constraint, save_review cannot leave a partial review behind.

## Where to look in the code

| File | Start with | What to trace |
| --- | --- | --- |
| src/components/auth.tsx | submit | Follow one mode, such as forgot, into the browser SDK |
| src/lib/supabase/config.ts | config | Which values may appear in browser code |
| src/lib/supabase/browser.ts | browser | A shared browser client for auth and RLS requests |
| src/lib/supabase/server.ts | server, account | How a request's cookies become a verified user |
| src/proxy.ts | proxy | Refresh cookies and redirect signed-out visitors |
| src/app/auth/callback/route.ts | GET | Exchange a code and select one of the fixed local destinations |
| src/app/api/review/route.ts | GET, POST | Supply a database writer for the verified user |
| src/services/review-handler.ts | reviewHandlers | Enforce limits, call Gemini, require a successful save |
| src/services/gemini.ts | geminiEngine | Convert a snippet into a validated analysis |
| supabase/migrations/001_workspace.sql | ensure_workspace, save_review | Create account defaults and save parent and child rows |
| src/lib/supabase/history.ts | loadAccount, toReport | Convert database column names into React report fields |
| src/demo/provider.tsx | AccountProvider, DemoProvider | Compare account memory with demo session storage |
| src/components/workspace/overview.tsx | Overview | Recalculate totals and averages over the chosen date range |
| tests/api/database.test.ts | login | Simulate two database identities and test actual Postgres policies |

## Try this calculation

Three reports have scores 70, 80 and 90. Their findings counts are 2, 0 and 1. The dashboard should show three reviews, three issues and an average of 80. Delete the 70-point review. The dashboard should now show two reviews, one issue and an average of 85. A report without findings still counts toward the score. With no reviews, the average is shown as a dash.

## 20 interview questions and answers

1. **Why use Supabase here?** It gives the application an identity service and persistent relational storage, so a review can be retrieved from another signed-in browser.
2. **How is authentication different from authorization?** Authentication confirms identity. Authorization checks whether that identity may perform a specific action on a particular resource.
3. **Why use a server client and a browser client?** The server reads cookies on one request and verifies the user before privileged application work. The browser handles interactive sign-in and owner-scoped database requests.
4. **What can someone do with the publishable key?** They can call public project APIs. Grants and RLS decide which data they can access. A privileged secret must never be sent to the browser.
5. **Why verify email?** Confirmation demonstrates control of the mailbox used for the account and recovery.
6. **How does GitHub OAuth work?** GitHub authenticates the user, Supabase handles the provider response, and the app exchanges a one-time code for a Supabase session.
7. **Why are there two callback URLs?** GitHub returns to Supabase. Supabase then returns to a route in our Next.js application.
8. **What does a cookie do?** It carries state between browser requests. Here the SSR library stores the session so server-side checks work after a reload.
9. **What happens when the access token expires?** The client can use a valid refresh token to get a new one. The proxy propagates refreshed cookies. A failed session check requires another login.
10. **Why avoid accepting a user ID in POST?** A caller can edit JSON. The authenticated database context supplies the owner independently.
11. **What is RLS?** It is a PostgreSQL feature that limits which rows a role may read or change according to policies.
12. **What do USING and WITH CHECK do?** USING restricts existing rows visible to a query. WITH CHECK restricts the values that an insert or update can write.
13. **Why separate reviews and findings?** A single review can have zero or many findings. Each finding has its own severity, location and fix.
14. **Why use a composite foreign key?** Matching both owner and review ID prevents one user's finding from pointing at another user's review.
15. **Why use ON DELETE CASCADE?** Removing a review removes its dependent findings in the same operation, avoiding orphan records.
16. **What does SECURITY INVOKER mean?** The function runs with the caller's database privileges, including RLS restrictions.
17. **How do you keep dashboard statistics accurate?** Filter saved reports to the chosen dates and calculate counts and averages from those rows. Update the list after a confirmed save or delete.
18. **Why validate model output?** A model can return malformed JSON, unsupported severity values or impossible line numbers. A schema catches these before storage.
19. **What if the database fails after Gemini succeeds?** The API reports a storage error. A failed transaction rolls back. If a response was lost, check history before retrying to avoid a duplicate.
20. **How would you test isolation?** Create a review as one user, change to another identity, test reads and writes against the first user's IDs, then verify the original records remain unchanged.

## Day 4 preparation

Complete the two-user exercise in SUPABASE_SETUP.md first. Save a small synthetic example for each language you use, note any callback or quota issues without recording credentials, and decide how much history to load at once. Keep repository permissions and future product integrations as separate decisions.
