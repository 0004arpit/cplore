import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sanitizeNextRedirect } from "@/lib/auth/helpers";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const next = requestUrl.searchParams.get("next");
  const safeNext = sanitizeNextRedirect(next);

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${requestUrl.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
      },
    });

    if (error || !data?.url) {
      console.error("OAuth sign-in URL error:", error);
      return NextResponse.redirect(new URL("/?error=auth_error", request.url));
    }

    return NextResponse.redirect(data.url);
  } catch (err) {
    console.error("Auth login client error:", err);
    return NextResponse.redirect(new URL("/?error=auth_error", request.url));
  }
}
