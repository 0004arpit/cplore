import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSheetsEnabled, isSocialEnabled } from "@/lib/flags";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { profileUpdateSchema } from "@/lib/account/schemas";
import { internalErrorResponse } from "@/lib/security";

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const [{ data: profile, error }, { data: handleRow }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("linked_handles")
        .select("handle, display_handle")
        .eq("user_id", user.id)
        .eq("platform", "codeforces")
        .maybeSingle(),
    ]);

    if (error) {
      console.error("Fetch profile error:", error);
      return internalErrorResponse();
    }

    return NextResponse.json({
      profile,
      linkedHandle: handleRow?.display_handle || handleRow?.handle || null,
      sheetsEnabled: isSheetsEnabled(),
      socialEnabled: isSocialEnabled(),
    });
  } catch (err) {
    console.error("Profile GET route error:", err);
    return internalErrorResponse();
  }
}

export async function POST(request: Request) {
  const csrfBlock = verifyCsrfOrigin(request);
  if (csrfBlock) return csrfBlock;

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = profileUpdateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid profile data" },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from("profiles")
      .update(parsed.data)
      .eq("id", user.id)
      .select("*")
      .single();

    if (error) {
      console.error("Update profile error:", error);
      return internalErrorResponse();
    }

    return NextResponse.json({ success: true, profile: data });
  } catch (err) {
    console.error("Profile POST route error:", err);
    return internalErrorResponse();
  }
}
