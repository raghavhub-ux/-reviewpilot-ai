import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { config as settings } from "./lib/supabase/config";

export async function proxy(request: NextRequest) {
  const options = settings();
  const api = request.nextUrl.pathname.startsWith("/api/");
  let response = NextResponse.next({ request });
  if (options) {
    const client = createServerClient(options.url, options.key, {
      cookieOptions: options.cookieOptions,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(values, headers) {
          for (const { name, value } of values)
            request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of values)
            response.cookies.set(name, value, options);
          for (const [name, value] of Object.entries(headers))
            response.headers.set(name, value);
        },
      },
    });
    const { data, error } = await client.auth.getClaims();
    if (!error && data?.claims.sub) {
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    }
  }
  if (api) return response; // Route handlers always verify the user themselves.
  const login = NextResponse.redirect(new URL("/login", request.url));
  for (const cookie of response.cookies.getAll()) login.cookies.set(cookie);
  login.headers.set("Cache-Control", "private, no-store");
  return login;
}
export const config = {
  matcher: [
    "/dashboard/:path*",
    "/repositories/:path*",
    "/pull-requests/:path*",
    "/api/github",
    "/api/github/pr",
    "/settings/:path*",
    "/editor/:path*",
    "/history/:path*",
    "/analytics/:path*",
    "/api/analytics",
    "/billing/:path*",
    "/api/billing",
    "/reviews/:path*",
    "/reset-password",
    "/api/review",
    "/api/rag",
  ],
};
