import { databaseFetch } from "./transport";
import { rememberGitHub } from "./github-session";
import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { config } from "./config";
export async function server() {
  const options = config();
  if (!options) return null;
  const jar = await cookies();
  return createServerClient(options.url, options.key, {
    // Strip the OAuth provider credentials before Supabase SSR persists the session.
    // Only the read-only file browser uses the short-lived provider grant.
    global: {
      async fetch(input, init) {
        const response = await databaseFetch(input, init);
        const url = new URL(
          input instanceof Request ? input.url : String(input),
        );
        if (
          !response.ok ||
          !url.pathname.endsWith("/auth/v1/token") ||
          url.searchParams.get("grant_type") !== "pkce"
        )
          return response;
        const session = await response.json();
        if (session.user?.id && session.provider_token)
          await rememberGitHub(
            session.user.id,
            session.provider_token,
            options!.cookieOptions.secure,
          );
        delete session.provider_token;
        delete session.provider_refresh_token;
        return Response.json(session);
      },
    },
    cookieOptions: options.cookieOptions,
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        // Server Components cannot write cookies. Proxy handles refresh there.
        try {
          for (const { name, value, options } of values)
            jar.set(name, value, options);
        } catch {}
      },
    },
  });
}
export async function account() {
  const db = await server();
  if (!db) return null;
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  return !error && user ? { db, user } : null;
}
