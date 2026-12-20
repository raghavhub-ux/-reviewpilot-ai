# Day 10 · From working features to a usable demo

## Start with one user journey

A recruiter opens the homepage, looks at PR #248, switches to After and opens the editor. The page explains an actual example without requiring a login or spending a Gemini credit. Use that sequence to rehearse the demo.

## What to read first

1. [Home](src/app/page.tsx) assembles sections on the server. [Flight](src/components/flight.tsx) draws the folded paper plane. [Public styles](src/components/public-site.css) handle screen sizes and motion preferences.
2. [Walkthrough](src/components/walkthrough.tsx) changes one piece of React state. When the visitor selects After, the component picks the edited example and recalculates findings. [Local checks](src/demo/checks.ts) explain why the score changes.
3. [Public components](src/components/public-site.tsx) read the same server-side limits as the billing service. Only plan copy reaches the visitor. A Stripe secret is never needed in the browser.
4. [Public metadata](src/lib/public-site.ts) gives each public page a title, description and canonical URL. The root defaults to noindex. Only an explicit list of public pages enters the sitemap. Authentication still protects private data.
5. [Launch tests](tests/launch.spec.ts) check the user journey, watch network requests, operate the mobile menu and inspect metadata. [Deployment](DEPLOYMENT.md) lists what needs a real test environment.

## Practice by changing one line

Open the demo editor with the authentication example and run it. Remove only the console log and run it again. The low-severity deduction disappears, so the score moves from 82 to 84. Removing debug output does nothing to protect a hardcoded credential. Explain that distinction aloud before showing the full After example.

## Lessons from verification

- A dependency cache can be incomplete. Compare installed versions to the lockfile and record when a clean install has not been reproduced.
- A test can finish its assertions while a server remains alive. Check the process exit as well as the test count.
- A responsive layout needs real browser checks. On small screens the illustration moves below the text, the review stacks vertically and code scrolls inside its own panel.
- Test fixtures let development continue without provider keys. A real OAuth callback, webhook or subscription still needs a separate hosted test.
- Day 10 shares display components with the workspace. Check those files during Day 9 integration. This branch leaves API routes, auth logic, proxy, migrations, model services and billing enforcement untouched.
