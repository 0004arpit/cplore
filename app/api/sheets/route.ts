import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { isSheetsEnabled } from "@/lib/flags";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { sheetCreateSchema, withValidatedFilters } from "@/lib/sheets/schemas";
import { checkIdentifierRateLimit } from "@/lib/ratelimit";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";

export async function GET() {
  if (!isSheetsEnabled()) {
    return NextResponse.json({ error: "not_found", message: "Not found" }, { status: 404 });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rl = await checkIdentifierRateLimit(`user:${user.id}:sheets:get`, 60, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const { data: sheets, error } = await supabase
      .from("sheets")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Fetch sheets error:", error);
      return internalErrorResponse();
    }

    return NextResponse.json({ sheets: (sheets || []).map(withValidatedFilters) });
  } catch (err) {
    console.error("Sheets GET route error:", err);
    return internalErrorResponse();
  }
}

export async function POST(request: Request) {
  if (!isSheetsEnabled()) {
    return NextResponse.json({ error: "not_found", message: "Not found" }, { status: 404 });
  }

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

    const rl = await checkIdentifierRateLimit(`user:${user.id}:sheets:post`, 20, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = sheetCreateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid sheet configuration" },
        { status: 400 }
      );
    }

    // Row cap: 10 sheets per user (enforce_row_cap(10) trigger)
    const { count } = await supabase
      .from("sheets")
      .select("*", { count: "exact", head: true })
      .eq("user_id", user.id);

    if (count !== null && count >= 10) {
      return NextResponse.json(
        { error: "Maximum limit of 10 sheets reached." },
        { status: 400 }
      );
    }

    const { data: sheet, error } = await supabase
      .from("sheets")
      .insert({
        user_id: user.id,
        name: parsed.data.name,
        filters: parsed.data.filters,
        problems_per_day: parsed.data.problems_per_day,
        paused: parsed.data.paused || false,
        archived: parsed.data.archived || false,
      })
      .select("*")
      .single();

    if (error) {
      console.error("Create sheet error:", error);
      if (error.code === "P0001" || error.message.includes("maximum of 10")) {
        return NextResponse.json(
          { error: "Maximum limit of 10 sheets reached." },
          { status: 400 }
        );
      }
      return internalErrorResponse();
    }

    return NextResponse.json({ sheet }, { status: 201 });
  } catch (err) {
    console.error("Sheets POST route error:", err);
    return internalErrorResponse();
  }
}

