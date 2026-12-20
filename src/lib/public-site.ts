import type { Metadata } from "next";
const deployed = process.env.VERCEL_URL;
export const origin = new URL(
  process.env.REVIEWPILOT_URL?.trim() ||
    (deployed ? "https://" + deployed : "http://localhost:3000"),
).origin;
export const indexable =
  process.env.VERCEL_ENV !== "preview" && origin.startsWith("https://");
export const pages = {
  "/": [
    "AI code review for GitHub",
    "Review snippets and GitHub pull requests with Gemini, explore relevant repository code and track findings over time. Try the local demo without an account.",
  ],
  "/features": [
    "Features",
    "Explore line-level feedback, GitHub pull request automation, repository context and review analytics.",
  ],
  "/pricing": [
    "Pricing",
    "Compare Free and Pro monthly allowances, how AI credits work and the limits of sandbox billing.",
  ],
  "/about": [
    "About",
    "Learn why Khush Raghav built ReviewPilot AI and how it supports human code review.",
  ],
  "/contact": [
    "Contact",
    "Contact the developer on GitHub and learn how to report a problem without exposing code.",
  ],
  "/privacy": [
    "Privacy policy",
    "Read the draft policy covering demo storage, account data, source code and external providers.",
  ],
  "/terms": [
    "Terms of service",
    "Read the draft terms for testing ReviewPilot AI, reviewing suggestions and using authorized code.",
  ],
};
export const publicPaths = Object.keys(pages) as (keyof typeof pages)[];
export function publicMeta(path: keyof typeof pages): Metadata {
  const [name, description] = pages[path];
  const title = name + " · ReviewPilot AI";
  const url = origin + path;
  const images = [
    {
      url: origin + "/share.png",
      width: 1200,
      height: 630,
      alt: "ReviewPilot AI · Catch bugs before they ship.",
    },
  ];
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    robots: { index: indexable, follow: true },
    openGraph: {
      title,
      description,
      url,
      type: "website",
      siteName: "ReviewPilot AI",
      images,
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
