// Only these messages are rendered. Never forward provider diagnostics to the browser.
export const messages = {
  duplicate:
    "This review is already running. Check History before trying again.",
  monthly_quota:
    "All monthly credits are used or reserved. Check your usage in Billing.",
  metering:
    "We couldn't confirm your monthly allowance. Please try again later.",
  storage: "Could not confirm storage. Check history before retrying.",
  unauthorized: "Sign in again to run a Gemini review.",
  invalid: "Choose a supported language and enter non-empty code.",
  too_large: "Use at most 50,000 characters and 2,000 lines.",
  unsupported: "The review endpoint requires JSON.",
  forbidden: "This review request must originate from ReviewPilot.",
  unavailable:
    "Gemini is not configured. Use Demo or set GEMINI_API_KEY on the server.",
  credentials:
    "Gemini rejected the server credentials. Check the API key and its permissions.",
  model:
    "Gemini rejected the request. Check the configured model and its structured output support.",
  limited:
    "Review limit reached. Wait a minute before retrying or check Gemini quota.",
  malformed:
    "Gemini returned an incomplete or invalid review. Try a smaller snippet or retry.",
  blocked: "Gemini could not review this input. Try a different snippet.",
  timeout: "The review timed out. Try a smaller snippet.",
  upstream: "Gemini is temporarily unavailable. Please try again.",
  network: "Could not reach the review service. Please try again.",
} as const;
export type ReviewError = keyof typeof messages;
