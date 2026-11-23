import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sanitizeNextRedirect } from "@/lib/auth/helpers";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const next = requestUrl.searchParams.get("next");
  const safeNext = sanitizeNextRedirect(next);

  if (code) {
    try {
      const supabase = await createClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        console.error("Auth exchange error:", error.message);
        return NextResponse.redirect(
          new URL("/?error=auth_exchange_failed", request.url)
        );
      }
    } catch (err) {
      console.error("Auth callback client error:", err);
      return NextResponse.redirect(
        new URL("/?error=auth_callback_error", request.url)
      );
    }
  }

  return NextResponse.redirect(new URL(safeNext, request.url));
}
