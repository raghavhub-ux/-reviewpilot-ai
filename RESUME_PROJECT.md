# ReviewPilot AI · Portfolio copy

## ATS project description

**ReviewPilot AI | Next.js, React, TypeScript, PostgreSQL, Supabase, Gemini, Pinecone, GitHub Apps, Stripe, Playwright**

Full-stack code review application with AI-generated findings, GitHub pull request analysis, repository-aware retrieval, account-specific review history, analytics and sandbox subscription metering.

## Three resume bullets

- Built a TypeScript and Next.js code review workspace with a Monaco editor, validated Gemini responses and Supabase authentication and persistence.
- Implemented GitHub pull request processing with signed webhooks, queued jobs and optional retrieval of related source code using Gemini embeddings and Pinecone.
- Added PostgreSQL usage reservations, Stripe sandbox subscription handling and automated tests for account isolation, billing behavior and a credential-free demo.

## Short portfolio description

ReviewPilot AI helps developers inspect a risky line of code, understand a suggested fix and compare changes. The browser demo works without an account.

## Detailed portfolio description

I built ReviewPilot AI to make code review easier to practice. A developer can start with a snippet, open a file from GitHub or analyze a pull request. The report links problems to code and explains possible fixes. Saved reviews feed a dashboard that shows changes in volume, severity and score.

One challenge was deciding what information the AI should see. The optional repository index splits authorized files into smaller excerpts and searches for related code. The server verifies the matches against the selected snapshot before using them. I also separated local demo checks from Gemini calls and added a sandbox billing flow to practice usage tracking and webhook processing.

## LinkedIn draft

I built ReviewPilot AI, a code review project with Next.js, TypeScript and Gemini.

My favorite demo starts with a pull request that puts a signing key directly in source code. You can open the finding, switch to a proposed edit and see why a better score still leaves a real task for the developer. An exposed key needs to be rotated.

Building this taught me how to connect AI output to a real application, how to keep account data separate and why a webhook may arrive twice. I also explored repository search with Pinecone and subscription handling in Stripe’s sandbox.

The README includes screenshots and local setup. I’d love feedback on how clearly the review explains each suggestion.

https://github.com/raghavhub-ux/-reviewpilot-ai

## GitHub description

AI code review workspace for snippets and GitHub PRs with Gemini, Supabase, optional Pinecone retrieval, analytics and a local demo.

## Suggested GitHub topics

`nextjs`, `react`, `typescript`, `code-review`, `gemini`, `supabase`, `postgresql`, `github-app`, `webhooks`, `rag`, `pinecone`, `stripe`, `playwright`

## Recruiter introduction

I’m Khush Raghav. I built a code review tool that connects a React editor to AI, GitHub and PostgreSQL. I can show you a sample review in under a minute, then walk through how I handled duplicate events, account isolation and failed AI requests.

Before sharing, use a repository link that contains these changes. Add a hosted URL only after testing it. Describe billing as sandbox functionality and keep sample scores out of impact claims.
