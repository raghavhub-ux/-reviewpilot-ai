import { databaseFetch } from "./transport";
import { createBrowserClient } from "@supabase/ssr";
import { config } from "./config";

export function browser() {
  const options = config();
  if (!options) throw Error("Supabase setup is incomplete");
  return createBrowserClient(options.url, options.key, {
    global: { fetch: databaseFetch },
    cookieOptions: options.cookieOptions,
  });
}

export async function signOut() {
  // Supabase logout must still run if the optional GitHub grant is unreachable.
  await fetch("/api/github", {
    method: "DELETE",
    signal: AbortSignal.timeout(3500),
  }).catch(() => null);
  const { error } = await browser().auth.signOut({ scope: "local" });
  if (error) throw error;
  location.replace("/login");
}
