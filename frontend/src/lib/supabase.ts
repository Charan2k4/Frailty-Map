import { createBrowserClient } from "@supabase/ssr";
import { env } from "./env";

/** The browser's Supabase client. It is used for signing in and out only; all health data goes through the API. */
export function supabase() {
  return createBrowserClient(env.supabaseUrl, env.supabaseKey); // returns the same instance every time
}
