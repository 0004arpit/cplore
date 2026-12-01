import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { problemNoteSchema } from "@/lib/account/schemas";
import { checkIdentifierRateLimit } from "@/lib/ratelimit";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";
import { fetchAllPages } from "@/lib/supabase/paging";

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rl = await checkIdentifierRateLimit(`user:${user.id}:notes:get`, 60, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    // Up to 5000 notes per user: page past PostgREST's 1000-row cap. A failed page throws
    // (generic 500) rather than returning a silently truncated list.
    const notes = await fetchAllPages<{ problem_id: string; status: string | null; note: string | null }>(
      (from, to) =>
        supabase
          .from("problem_notes")
          .select("problem_id, status, note")
          .eq("user_id", user.id)
          .order("problem_id", { ascending: true })
          .range(from, to)
    );

    return NextResponse.json({ notes });
  } catch (err) {
    console.error("Notes GET route error:", err);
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

    const rl = await checkIdentifierRateLimit(`user:${user.id}:notes:post`, 60, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = problemNoteSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid note data" },
        { status: 400 }
      );
    }

    // Check if this is a new row or update
    const { data: existing } = await supabase
      .from("problem_notes")
      .select("problem_id")
      .eq("user_id", user.id)
      .eq("problem_id", parsed.data.problem_id)
      .maybeSingle();

    if (!existing) {
      // Row cap: 5000 notes per user
      const { count } = await supabase
        .from("problem_notes")
        .select("*", { count: "exact", head: true })
        .eq("user_id", user.id);

      if (count !== null && count >= 5000) {
        return NextResponse.json(
          { error: "Maximum limit of 5000 problem notes reached." },
          { status: 400 }
        );
      }
    }

    const { data, error } = await supabase
      .from("problem_notes")
      .upsert(
        {
          user_id: user.id,
          problem_id: parsed.data.problem_id,
          status: parsed.data.status || null,
          note: parsed.data.note || null,
        },
        { onConflict: "user_id,problem_id" }
      )
      .select("problem_id, status, note")
      .single();

    if (error) {
      console.error("Upsert problem_notes error:", error);
      return internalErrorResponse();
    }

    return NextResponse.json({ success: true, note: data });
  } catch (err) {
    console.error("Notes POST route error:", err);
    return internalErrorResponse();
  }
}
