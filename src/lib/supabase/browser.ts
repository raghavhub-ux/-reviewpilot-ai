import { createBrowserClient } from "@supabase/ssr";
import { config } from "./config";

export function browser() {
  const options = config();
  if (!options) throw Error("Supabase setup is incomplete");
  return createBrowserClient(options.url, options.key, {
    cookieOptions: options.cookieOptions,
  });
}
