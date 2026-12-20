// Supabase Auth may log refresh failures itself. Keep only known session
// codes and HTTP status so provider text cannot reach those diagnostics.
const sessionCodes = new Set([
  "session_not_found",
  "session_expired",
  "refresh_token_not_found",
  "refresh_token_already_used",
  "bad_jwt",
  "invalid_credentials",
  "email_not_confirmed",
  "over_request_rate_limit",
  "user_not_found",
]);

export const databaseFetch: typeof fetch = async (input, init) => {
  const caller =
    init?.signal ?? (input instanceof Request ? input.signal : null);
  const timeout = AbortSignal.timeout(12000);
  const signal = caller ? AbortSignal.any([caller, timeout]) : timeout;
  const response = await fetch(input, { ...init, cache: "no-store", signal });
  if (response.ok || response.status < 400) return response;
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (!url.pathname.startsWith("/auth/v1/")) return response;
  const body = await response.json().catch(() => null);
  const raw = body?.code ?? body?.error_code;
  const code = sessionCodes.has(raw) ? raw : undefined;
  return Response.json(
    { message: "Authentication request failed.", error_code: code },
    { status: response.status },
  );
};
