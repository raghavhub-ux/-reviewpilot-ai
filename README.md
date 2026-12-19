# ReviewPilot AI

A frontend prototype for code review. Try a sample pull request, edit its code in Monaco, run local checks, and explore a report in History or Analytics. Day 1 runs entirely in demo mode.

## Run locally

Install Node.js 22 LTS or 24 LTS and npm. From the checkout, run

```sh
npm ci
npm run dev
```

Visit [localhost:3000](http://localhost:3000). No environment variables are required. Installation copies Monaco and its workers from the locked npm dependency to `public/monaco`. If npm install scripts were disabled, run `node scripts/monaco.mjs` before starting or building. Fonts are bundled locally.

## Walkthrough

1. Select **View demo** or visit [Dashboard](http://localhost:3000/dashboard).
2. Open **Pull requests**, then **Review change** on the authentication sample.
3. Click **Run review**. Expand the findings or export the text summary.
4. Choose **Edit code**, remove the debug output, and rerun. Compare both reports in **Review history**.
5. Try the 30-day range and repository filter in **Analytics**. **Settings** resets the demo data.

| Route | Function |
| --- | --- |
| `/` | Product overview, expandable review, FAQ |
| `/dashboard` | Activity, scores, severity, recent reports |
| `/editor` | TypeScript, JavaScript, Python, Go, Java, Rust |
| `/reviews/[id]` | Findings, line references, export and edit |
| `/repositories` | Search, add, pause, resume and remove demo repositories |
| `/pull-requests` | Sample changes from tracked repositories |
| `/history` | Search by file or repository and filter by severity |
| `/analytics` | Recharts activity and severity charts, scores by repository |
| `/login`, `/signup` | Form validation and simulated entry |
| `/settings` | Demo profile, theme, language, word wrap and reset |

## Demo boundaries

Use sample data only. No sign-in, external AI, GitHub access, vector search or database is active. The forms discard credentials. Session storage holds the workspace and up to 20 submitted snippets in addition to sample reports. Closing the tab normally clears them. Restoring a browser session can restore them. Use **Reset demo** to remove submitted snippets. Theme selection uses local storage. Unsaved editor changes are lost when leaving the editor.

Reviews accept at most 50,000 characters and 2,000 lines. Each of five illustrative pattern checks reports at most its first matching line. The score starts at 100 and subtracts 10, 6 or 2 points for high, medium or low severity. False positives and missed issues are expected. Do not rely on this for security decisions.

## Verification

```sh
npm run lint
npm run typecheck
npm run build
npx playwright install chromium
npm test
npm start
```

Tests run against the production build on port 3200. To use an installed Chromium, set `CHROMIUM_PATH` to its executable instead of downloading a browser. The production server defaults to port 3000.

See [architecture](ARCHITECTURE.md) for module boundaries and [development log](DEVELOPMENT_LOG.md) for decisions and next steps.
