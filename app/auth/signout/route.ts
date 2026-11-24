import { NextResponse } from "next/server";
import { createClient, CookieRecord } from "@/lib/supabase/server";
import { verifyCsrfOrigin, getCanonicalOrigin } from "@/lib/auth/helpers";

export async function POST(request: Request) {
  const csrfBlock = verifyCsrfOrigin(request);
  if (csrfBlock) return csrfBlock;

  const canonicalOrigin = getCanonicalOrigin(request);

  try {
    const cookiesToSet: CookieRecord[] = [];
    const supabase = await createClient((cookie) => cookiesToSet.push(cookie));
    await supabase.auth.signOut();

    const response = NextResponse.redirect(new URL("/", canonicalOrigin), { status: 303 });
    cookiesToSet.forEach(({ name, value, options }) => {
      response.cookies.set(name, value, options);
    });

    return response;
  } catch (err) {
    console.error("Sign out error:", err);
    return NextResponse.redirect(new URL("/", canonicalOrigin), { status: 303 });
  }
}
