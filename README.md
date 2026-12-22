# ReviewPilot AI

An AI-powered code review tool for code snippets and GitHub pull requests. Built with Next.js, Gemini and Supabase.

[Try the live demo](https://reviewpilot-ai-sigma.vercel.app/demo/editor) — local code checks, no login or API key required.

![ReviewPilot AI](docs/screenshots/landing.png)

## Features

- Code reviews with severity levels, line references and suggested fixes.
- GitHub pull request integration.
- Repository-aware reviews using RAG and Pinecone.
- Review history, analytics and report exports.
- Authentication through email and GitHub.
- Stripe subscriptions and usage limits.
- Interactive demo without an account or API key.

## Tech Stack

- **Frontend:** Next.js, React, TypeScript, Tailwind CSS, Monaco Editor
- **Backend:** Supabase, PostgreSQL
- **AI:** Google Gemini, Pinecone
- **Integrations:** GitHub App, Stripe
- **Testing:** Node.js, Playwright, PGlite

## Getting Started

Requires Node.js 24 and npm.

```bash
git clone --branch feature/day10-launch-deployment https://github.com/raghavhub-ux/-reviewpilot-ai.git reviewpilot
cd reviewpilot
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000) to get started.

The demo works without environment variables and uses local code review rules.

### Full Setup

Copy `.env.example` to `.env.local`, configure the required services and apply the Supabase migrations in order.

See the [setup guide](SUPABASE_SETUP.md) and [deployment guide](DEPLOYMENT.md) for configuration details.

## Testing

```bash
npm run lint
npm run typecheck
npm run build
npx playwright install chromium
npm test
```

## Documentation

- [Project architecture](PROJECT_ARCHITECTURE.md)
- [GitHub integration](DAY_5_SETUP.md)
- [Repository indexing](DAY_6_SETUP.md)
- [Deployment](DEPLOYMENT.md)

Built by [Khush Raghav](https://github.com/raghavhub-ux).
