import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { isSheetsEnabled } from "@/lib/flags";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { sheetFilterSchema } from "@/lib/sheets/schemas";
import { getCandidatePool } from "@/lib/sheets/service";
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

    const rawBody = await request.json().catch(() => ({}));
    const parsed = sheetFilterSchema.safeParse(rawBody.filters || {});
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid filters" },
        { status: 400 }
      );
    }

    const admin = getAdminClient();

    // Query user's solved canonical IDs
    const { data: solvedRows } = await admin
      .from("user_problem_stats")
      .select("problem_id")
      .eq("user_id", user.id)
      .eq("platform", "codeforces")
      .not("first_ac_at", "is", null);

    const solvedSet = new Set<string>((solvedRows || []).map((r) => r.problem_id));

    const { matching, allAvailable } = await getCandidatePool(
      admin,
      user.id,
      rawBody.sheetId,
      parsed.data,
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

