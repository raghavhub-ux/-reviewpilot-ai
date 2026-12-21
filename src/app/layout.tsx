import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { AppThemeProvider } from "@/components/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "ReviewPilot AI",
    template: "%s · ReviewPilot AI",
  },
  description: "AI code reviews for snippets and GitHub pull requests.",
  robots: { index: false, follow: false },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable}`}
    >
      <body>
        <AppThemeProvider>{children}</AppThemeProvider>
      </body>
    </html>
  );
}
