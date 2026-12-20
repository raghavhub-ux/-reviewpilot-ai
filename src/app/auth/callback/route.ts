import { server } from "@/lib/supabase/server";
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  let destination = "/login?error=callback";
  try {
    const db = await server();
    if (db && code && code.length <= 2048) {
      const { error } = await db.auth.exchangeCodeForSession(code);
      if (!error)
        destination =
          params.get("flow") === "reset" ? "/reset-password" : "/dashboard";
    }
  } catch {
    /* Don't include auth details in redirects. */
  }
  return new Response(null, {
    status: 303,
    headers: {
      Location: destination,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
