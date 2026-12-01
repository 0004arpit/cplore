import { NextResponse } from "next/server";
import { parsePositiveIntParam } from "@/lib/params";
import { createClient } from "@/lib/supabase/server";
import { isSheetsEnabled } from "@/lib/flags";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { itemNoteSchema } from "@/lib/sheets/schemas";
import { checkIdentifierRateLimit } from "@/lib/ratelimit";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string; itemId: string }> }
) {
  if (!isSheetsEnabled()) {
    return NextResponse.json({ error: "not_found", message: "Not found" }, { status: 404 });
  }

  const csrfBlock = verifyCsrfOrigin(request);
  if (csrfBlock) return csrfBlock;

  try {
    const { id, itemId: rawItemId } = await params;
    const sheetId = parsePositiveIntParam(id);
    const itemId = parsePositiveIntParam(rawItemId);

    if (sheetId === null || itemId === null) {
      return NextResponse.json({ error: "Invalid sheet or item ID" }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rl = await checkIdentifierRateLimit(`user:${user.id}:sheet:item-note`, 60, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = itemNoteSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid note data" },
        { status: 400 }
      );
    }

    // Authenticated user can update `note` column on their own items (0005 RLS policy)
    const { data: updatedItem, error } = await supabase
      .from("daily_set_items")
      .update({ note: parsed.data.note || null })
      .eq("id", itemId)
      .eq("sheet_id", sheetId)
      .eq("user_id", user.id)
      .select("id, position, problem_id, note")
      .single();

    if (error) {
      console.error("Update item note error:", error);
      return internalErrorResponse();
    }

    return NextResponse.json({ success: true, item: updatedItem });
  } catch (err) {
    console.error("Item note PUT route error:", err);
    return internalErrorResponse();
  }
}

