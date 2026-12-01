import { NextResponse } from "next/server";
import { parsePositiveIntParam } from "@/lib/params";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { isSheetsEnabled } from "@/lib/flags";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { generateDailySetForSheet } from "@/lib/sheets/service";
import { mapSheetActionError } from "@/lib/sheets/errors";
import { checkIdentifierRateLimit } from "@/lib/ratelimit";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";

// A cold refresh fetches the full user.status history (up to ~50 s Phase 1 deadline).
export const maxDuration = 60;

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
    const sheetId = parsePositiveIntParam(id);
    if (sheetId === null) {
      return NextResponse.json({ error: "Invalid sheet ID" }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rl = await checkIdentifierRateLimit(`user:${user.id}:sheet:daily`, 30, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const admin = getAdminClient();
    const result = await generateDailySetForSheet(admin, sheetId, user.id);
    return NextResponse.json(result);
  } catch (err) {
    // Codeforces down -> 503 and no set is created (see mapSheetActionError).
    const mapped = mapSheetActionError(err, "daily");
    if (mapped) {
      return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
    }
    console.error("Daily set POST route error:", err instanceof Error ? err.message : String(err));
    return internalErrorResponse();
  }
}

