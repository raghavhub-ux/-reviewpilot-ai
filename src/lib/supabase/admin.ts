import "server-only";
import { createClient } from "@supabase/supabase-js";
import { Problem } from "@/services/pr/github";
export function admin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY,
    url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !url)
    throw new Problem("Configure the Day 5 database and server key.", 503);
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
