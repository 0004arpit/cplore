import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { isSheetsEnabled } from "@/lib/flags";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { parsePoolRequest } from "@/lib/sheets/schemas";
import { getCandidatePool } from "@/lib/sheets/service";
import { fetchAllPages } from "@/lib/supabase/paging";
import { checkIdentifierRateLimit } from "@/lib/ratelimit";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";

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

    const rl = await checkIdentifierRateLimit(`user:${user.id}:sheets:pool`, 30, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    // Validate the whole body; an empty/null body is "no filters".
    const rawBody = await request.json().catch(() => null);
    const parsed = parsePoolRequest(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid pool request" },
        { status: 400 }
      );
    }
    const filters = parsed.data.filters ?? {};
    const sheetId = parsed.data.sheetId;

    const admin = getAdminClient();

    // A sheetId is only used for the caller's own sheet (no cross-user count oracle).
    if (sheetId !== undefined) {
      const { data: ownSheet, error: ownErr } = await admin
        .from("sheets")
        .select("id")
        .eq("id", sheetId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (ownErr) {
        throw new Error(`Sheet ownership check failed: ${ownErr.message}`);
      }
      if (!ownSheet) {
        return NextResponse.json({ error: "Sheet not found" }, { status: 404 });
      }
    }

    // Query user's solved canonical IDs (paged: PostgREST caps at 1000 rows)
    const solvedRows = await fetchAllPages<{ problem_id: string }>((from, to) =>
      admin
        .from("user_problem_stats")
        .select("problem_id")
        .eq("user_id", user.id)
        .eq("platform", "codeforces")
        .not("first_ac_at", "is", null)
        .order("problem_id", { ascending: true })
        .range(from, to)
    );

    const solvedSet = new Set<string>(solvedRows.map((r) => r.problem_id));

    const { matching, allAvailable } = await getCandidatePool(
      admin,
      user.id,
      sheetId,
      filters,
      solvedSet
    );

    return NextResponse.json({
      poolSize: matching.length,
      totalUnsolved: allAvailable.length,
    });
  } catch (err) {
    console.error("Sheets pool size error:", err);
    return internalErrorResponse();
  }
}

