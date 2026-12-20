# Final launch checklist

**Current decision** — suitable for a local portfolio demo. Keep production release and live payments off.

## Verified locally on the Day 10 branch

- [x] GitHub comparison shows the base `911baa7` includes main and the Day 3 through Day 6 heads. Work is isolated from Day 9.
- [x] All 551 installed dependency versions matched the lockfile. Monaco postinstall completed.
- [x] Lint, TypeScript and Next.js production build passed.
- [x] 47 API/database tests passed. A separate complete Chromium run passed 29 browser scenarios with exit code zero using the production-mode test build and local fixtures.
- [x] Browser checks covered navigation, signup and login routes, theme switching, demo isolation, code review, pricing, footer, metadata, 404 and redirects.
- [x] Inspected [mobile](docs/screenshots/phone.png), [tablet](docs/screenshots/tablet.png), [laptop](docs/screenshots/laptop.png), [desktop](docs/screenshots/desktop.png) and [light mode](docs/screenshots/light.png). Checked narrow screens down to 320px.
- [x] Checked the public sitemap and generic metadata. Preview and local URLs are excluded from indexing.
- [x] Added draft privacy and terms pages marked for owner review.

## Reproduce before sign-off

- [ ] Run `npm ci` with npm registry access. This Windows workspace could not resolve the Stripe package host. Verification used the installed tree from the identical base revision. Run postinstall, lint, typecheck, build and tests again in clean CI.
- [ ] Confirm an uninterrupted `npm test` exit in CI. All browser cases reported success on the first run, but Windows server shutdown stalled. Repeating the suite with separately managed fixtures exposed one intermittent Monaco disposal error during Python diff toggling. The next complete run passed. Repeat the comparison and navigation test during integration.
- [ ] Compare with Day 9 before merging. Resolve any overlaps in root metadata, workspace layout, demo-only display controls, shared styles, navigation, README, tests or Vercel settings. Do not replace the security changes.
- [ ] Verify keyboard-only navigation, focus order, contrast, zoom, a screen reader and reduced motion on target devices. Browser checks alone are not an accessibility audit.

## Hosted preview and provider checks

Use the [deployment runbook](DEPLOYMENT.md) in a separate test environment.

- [ ] Verify the draft PR and feature tip. Check Vercel Preview access, HTTPS origin, metadata URLs, share image, crawler headers, callback allowlist, logs and function limits.
- [ ] Confirm migrations 001–004 once each, RLS, recovery and email/GitHub sign-in. Verify account B cannot load A’s saved review, including by direct URL.
- [ ] Test a real non-sensitive Gemini review, failures, saved history after logout and an explicit analytics insight. Inspect the provider usage dashboard.
- [ ] Check GitHub App installation, webhook delivery and replay, a draft-to-ready transition and scheduled PR retries. Keep posting disabled unless separately authorized.
- [ ] Check Pinecone dimension, namespace isolation, source lines, stale commit handling, index deletion and cleanup. Confirm both authenticated POST schedulers.
- [ ] Verify disabled billing first, then sandbox checkout, webhook replay, cancellation, quota rollover, concurrent reservations and failed-request release. Inspect delayed settlement.
- [ ] Have the owner review the legal drafts, contact route, regional eligibility, processor terms, retention, deletion and incident handling. Confirm backup recovery, monitoring and a rollback plan.
- [ ] Obtain separate approval for production deployment. Real payments require a separate implementation and review.
