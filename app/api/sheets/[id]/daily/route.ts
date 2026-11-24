import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { isSheetsEnabled } from "@/lib/flags";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { generateDailySetForSheet } from "@/lib/sheets/service";
import { CodeforcesUnavailableError } from "@/lib/providers/codeforces/client";
import { checkIdentifierRateLimit } from "@/lib/ratelimit";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSheetsEnabled()) {
    return NextResponse.json({ error: "not_found", message: "Not found" }, { status: 404 });
  }

  const csrfBlock = verifyCsrfOrigin(request);
  if (csrfBlock) return csrfBlock;

  try {
    const { id } = await params;
    const sheetId = parseInt(id, 10);
    if (isNaN(sheetId)) {
      return NextResponse.json({ error: "Invalid sheet ID" }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rl = await checkIdentifierRateLimit(`user:${user.id}:sheet:${sheetId}:daily`, 30, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const admin = getAdminClient();

    try {
      const result = await generateDailySetForSheet(admin, sheetId, user.id);
      return NextResponse.json(result);
    } catch (err) {
      if (err instanceof CodeforcesUnavailableError) {
        // If Codeforces is down -> 503 error, no set created
        return NextResponse.json(
          { error: "Codeforces is currently unavailable. Please try again shortly." },
          { status: 503 }
        );
      }
      throw err;
    }
  } catch (err: any) {
    console.error("Daily set POST route error:", err);
    if (err.message === "Sheet not found or unauthorized") {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    return internalErrorResponse();
  }
}

