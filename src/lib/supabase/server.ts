import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { config } from "./config";
export async function server() {
  const options = config();
  if (!options) return null;
  const jar = await cookies();
  return createServerClient(options.url, options.key, {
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
