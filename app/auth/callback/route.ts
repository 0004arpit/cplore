import { NextResponse } from "next/server";
import { createClient, CookieRecord } from "@/lib/supabase/server";
import { sanitizeNextRedirect, getCanonicalOrigin } from "@/lib/auth/helpers";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const canonicalOrigin = getCanonicalOrigin(request);
  const code = requestUrl.searchParams.get("code");
  const next = requestUrl.searchParams.get("next");
  const oauthError = requestUrl.searchParams.get("error");
  const oauthErrorDesc = requestUrl.searchParams.get("error_description");
  const safeNext = sanitizeNextRedirect(next);

  // 1. Check for OAuth error from provider (e.g. access_denied, unauthorized_client)
  if (oauthError) {
    console.error("OAuth callback error from provider:", {
      error: oauthError,
      description: oauthErrorDesc,
    });
    return NextResponse.redirect(
      new URL(`/?error=${encodeURIComponent(oauthError)}`, canonicalOrigin)
    );
  }

  // 2. Check for missing code
  if (!code) {
    console.warn("OAuth callback invoked without code or error parameter");
    return NextResponse.redirect(
      new URL("/?error=missing_code", canonicalOrigin)
    );
  }

  // 3. Exchange code for session with cookie capture & explicit binding
  try {
    const cookiesToSet: CookieRecord[] = [];
    const supabase = await createClient((cookie) => cookiesToSet.push(cookie));

    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error("Auth exchangeCodeForSession error:", error.message);
      return NextResponse.redirect(
        new URL("/?error=auth_exchange_failed", canonicalOrigin)
      );
    }

    const response = NextResponse.redirect(new URL(safeNext, canonicalOrigin));
    cookiesToSet.forEach(({ name, value, options }) => {
      response.cookies.set(name, value, options);
    });

    return response;
  } catch (err) {
    console.error("Auth callback unexpected error:", err);
    return NextResponse.redirect(
      new URL("/?error=auth_callback_error", canonicalOrigin)
    );
  }
}
