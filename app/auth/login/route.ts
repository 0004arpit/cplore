import { NextResponse } from "next/server";
import { createClient, CookieRecord } from "@/lib/supabase/server";
import { sanitizeNextRedirect, getCanonicalOrigin } from "@/lib/auth/helpers";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const next = requestUrl.searchParams.get("next");
  const safeNext = sanitizeNextRedirect(next);
  const canonicalOrigin = getCanonicalOrigin(request);

  try {
    const cookiesToSet: CookieRecord[] = [];
    const supabase = await createClient((cookie) => cookiesToSet.push(cookie));

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${canonicalOrigin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
      },
    });

    if (error || !data?.url) {
      console.error("OAuth sign-in URL error:", error);
      return NextResponse.redirect(new URL("/?error=auth_error", canonicalOrigin));
    }

    const response = NextResponse.redirect(data.url);
    cookiesToSet.forEach(({ name, value, options }) => {
      response.cookies.set(name, value, options);
    });

    return response;
  } catch (err) {
    console.error("Auth login client error:", err);
    return NextResponse.redirect(new URL("/?error=auth_error", canonicalOrigin));
  }
}
