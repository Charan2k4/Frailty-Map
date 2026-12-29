import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";

/** Where the "confirm your email" link lands. Swaps the one-time code for a session. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return NextResponse.redirect(new URL("/login?notice=link-expired", request.url));

  const store = await cookies();
  const supabase = createServerClient(env.supabaseUrl, env.supabaseKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (items) => items.forEach(({ name, value, options }) => store.set(name, value, options)),
    },
  });
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  // The code only works in the browser that registered. Opened elsewhere, the email
  // address is still confirmed, so the person can simply sign in.
  return NextResponse.redirect(new URL(error ? "/login?notice=confirmed" : "/", request.url));
}
