"use client";

export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          fontFamily: "system-ui",
          maxWidth: 560,
          margin: "12vh auto",
          padding: 24,
        }}
      >
        <main role="alert">
          <h1>ReviewPilot couldn’t load this page</h1>
          <p>
            Check your connection and try again. If you just submitted a review,
            check History before resubmitting.
          </p>
          <button type="button" onClick={() => retry()}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
