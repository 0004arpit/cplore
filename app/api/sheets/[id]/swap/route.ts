import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { isSheetsEnabled } from "@/lib/flags";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { swapItemSchema } from "@/lib/sheets/schemas";
import { swapItem } from "@/lib/sheets/service";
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

    const rl = await checkIdentifierRateLimit(`user:${user.id}:sheet:${sheetId}:swap`, 20, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = swapItemSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid swap request" },
        { status: 400 }
      );
    }

    const itemId = typeof parsed.data.itemId === "string" ? parseInt(parsed.data.itemId, 10) : parsed.data.itemId;

    const admin = getAdminClient();
    const result = await swapItem(admin, sheetId, user.id, itemId);

    return NextResponse.json(result);
  } catch (err: any) {
    console.error("Sheet swap POST route error:", err);
    if (
      err.message?.includes("Maximum of 2 swaps") ||
      err.message?.includes("swaps limit reached") ||
      err.message?.includes("not swappable") ||
      err.code === "23514"
    ) {
      return NextResponse.json(
        { error: "Maximum limit of 2 swaps per day reached or item cannot be swapped." },
        { status: 400 }
      );
    }
    if (err.message?.includes("Item not found")) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return internalErrorResponse();
  }
}

