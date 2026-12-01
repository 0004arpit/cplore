import { NextResponse } from "next/server";
import { parsePositiveIntParam } from "@/lib/params";
import { createClient } from "@/lib/supabase/server";
import { isSheetsEnabled } from "@/lib/flags";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { sheetUpdateSchema, withValidatedFilters } from "@/lib/sheets/schemas";
import { calculateStreak, SheetDailySetState } from "@/lib/sheets/streak";
import { getLocalDate } from "@/lib/sheets/timezone";
import { checkIdentifierRateLimit } from "@/lib/ratelimit";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSheetsEnabled()) {
    return NextResponse.json({ error: "not_found", message: "Not found" }, { status: 404 });
  }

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

    const rl = await checkIdentifierRateLimit(`user:${user.id}:sheet:get`, 60, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    // Load sheet
    const { data: sheet, error: sheetErr } = await supabase
      .from("sheets")
      .select("*")
      .eq("id", sheetId)
      .eq("user_id", user.id)
      .single();

    if (sheetErr || !sheet) {
      return NextResponse.json({ error: "Sheet not found" }, { status: 404 });
    }

    // Load daily sets with items
    const { data: sets, error: setsErr } = await supabase
      .from("daily_sets")
      .select("*, daily_set_items(*)")
      .eq("sheet_id", sheetId)
      .order("set_date", { ascending: false });

    if (setsErr) {
      console.error("Fetch sheet daily_sets error:", setsErr);
      return internalErrorResponse();
    }

    // Fetch user profile timezone for streak calculation
    const { data: profile } = await supabase
      .from("profiles")
      .select("timezone")
      .eq("id", user.id)
      .maybeSingle();

    const tz = profile?.timezone || "UTC";
    const todayStr = getLocalDate(new Date(), tz);

    // Map sets to pure streak format
    const dailySetStates: SheetDailySetState[] = (sets || []).map((s) => ({
      set_date: s.set_date,
      items: (s.daily_set_items || []).map((item: any) => ({
        id: item.id,
        position: item.position,
        problem_id: item.problem_id,
        canonical_id: item.canonical_id,
        solved_at: item.solved_at,
      })),
    }));

    const streak = calculateStreak(dailySetStates, todayStr);

    return NextResponse.json({
      sheet: withValidatedFilters(sheet),
      sets: sets || [],
      streak,
      todayStr,
    });
  } catch (err) {
    console.error("Sheet GET [id] route error:", err);
    return internalErrorResponse();
  }
}

export async function PUT(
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

    const rl = await checkIdentifierRateLimit(`user:${user.id}:sheet:put`, 30, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = sheetUpdateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid update data" },
        { status: 400 }
      );
    }

    const updateData: Record<string, any> = {};
    if (parsed.data.name !== undefined) updateData.name = parsed.data.name;
    if (parsed.data.problems_per_day !== undefined) updateData.problems_per_day = parsed.data.problems_per_day;
    if (parsed.data.filters !== undefined) updateData.filters = parsed.data.filters;
    if (parsed.data.paused !== undefined) updateData.paused = parsed.data.paused;
    if (parsed.data.archived !== undefined) updateData.archived = parsed.data.archived;

    const { data: sheet, error } = await supabase
      .from("sheets")
      .update(updateData)
      .eq("id", sheetId)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      console.error("Update sheet error:", error);
      return internalErrorResponse();
    }

    return NextResponse.json({ sheet });
  } catch (err) {
    console.error("Sheet PUT [id] route error:", err);
    return internalErrorResponse();
  }
}

export async function DELETE(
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

    const rl = await checkIdentifierRateLimit(`user:${user.id}:sheet:delete`, 20, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const { error } = await supabase
      .from("sheets")
      .delete()
      .eq("id", sheetId)
      .eq("user_id", user.id);

    if (error) {
      console.error("Delete sheet error:", error);
      return internalErrorResponse();
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Sheet DELETE [id] route error:", err);
    return internalErrorResponse();
  }
}

