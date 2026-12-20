export function config() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key || !URL.canParse(url) || !key.startsWith("sb_publishable_"))
    return null;
  const parsed = new URL(url);
  if (
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    parsed.pathname !== "/" ||
    (parsed.protocol !== "https:" &&
      !(
        parsed.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(parsed.hostname)
      ))
  )
    return null;
  return {
    url: parsed.origin,
    key,
    cookieOptions: {
      sameSite: "lax" as const,
      secure:
        typeof window === "undefined"
          ? process.env.REVIEWPILOT_URL
            ? !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(
                process.env.REVIEWPILOT_URL,
              )
            : process.env.NODE_ENV === "production"
          : window.location.protocol === "https:",
    },
  };
}
