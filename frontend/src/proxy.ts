import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { redirectFor } from "@/lib/redirects";

/**
 * Runs before every page: keeps the session fresh, sends signed-out visitors to the login
 * page, and takes caregivers to their own area. This is for convenience only. The API and
 * the database check every request themselves.
 */
export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  // If the callback address is not on Supabase's allow list, email links open the home page instead.
  if (pathname === "/" && searchParams.has("code")) {
    return NextResponse.redirect(new URL(`/auth/callback${request.nextUrl.search}`, request.url));
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(env.supabaseUrl, env.supabaseKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookies, headers) => {
        cookies.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // Checks the token's signature and refreshes an expired session.
  const { data } = await supabase.auth.getClaims();
  const target = redirectFor(pathname, Boolean(data?.claims), data?.claims?.user_metadata?.role);
  if (!target) return response;

  const redirect = NextResponse.redirect(new URL(target, request.url));
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  redirect.headers.set("Cache-Control", "private, no-store");
  return redirect;
}

export const config = {
  matcher: ["/((?!_next/|auth/|icon\\.svg|.*\\.(?:svg|png|jpg|webp|ico|txt|xml)$).*)"],
};
