import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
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

    const rl = await checkIdentifierRateLimit("user:" + user.id + ":export", 5, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    // Query all user-owned data. Multi-row tables are paged past PostgREST's
    // 1000-row cap with a deterministic order; any failed page aborts the export (500)
    // instead of producing a silently incomplete file.
    const uid = user.id;
    type Row = Record<string, unknown>;
    const [
      profileRes,
      handlesRes,
      notes,
      stats,
      presets,
      telegramRes,
      friendships,
      badges,
    ] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", uid).maybeSingle(),
      supabase.from("linked_handles").select("*").eq("user_id", uid),
      fetchAllPages<Row>((from, to) =>
        supabase
          .from("problem_notes")
          .select("*")
          .eq("user_id", uid)
          .order("problem_id", { ascending: true })
          .range(from, to)
      ),
      fetchAllPages<Row>((from, to) =>
        supabase
          .from("user_problem_stats")
          .select("*")
          .eq("user_id", uid)
          .order("platform", { ascending: true })
          .order("problem_id", { ascending: true })
          .range(from, to)
      ),
      fetchAllPages<Row>((from, to) =>
        supabase
          .from("filter_presets")
          .select("*")
          .eq("user_id", uid)
          .order("id", { ascending: true })
          .range(from, to)
      ),
      supabase
        .from("telegram_links")
        .select("linked_at")
        .eq("user_id", uid)
        .maybeSingle(),
      fetchAllPages<Row>((from, to) =>
        supabase
          .from("friendships")
          .select("*")
          .or(`user_id.eq.${uid},friend_id.eq.${uid}`)
          .order("user_id", { ascending: true })
          .order("friend_id", { ascending: true })
          .range(from, to)
      ),
      fetchAllPages<Row>((from, to) =>
        supabase
          .from("badges")
          .select("*")
          .eq("user_id", uid)
          .order("kind", { ascending: true })
          .range(from, to)
      ),
    ]);

    if (profileRes.error || handlesRes.error || telegramRes.error) {
      console.error("Account export read failed");
      return internalErrorResponse();
    }

    const exportPayload = {
      exported_at: new Date().toISOString(),
      user: {
        id: user.id,
        email: user.email,
        created_at: user.created_at,
      },
      profile: profileRes.data || null,
      linked_handles: handlesRes.data || [],
      problem_notes: notes,
      user_problem_stats: stats,
      filter_presets: presets,
      telegram_link: telegramRes.data
        ? { linked: true, linked_at: telegramRes.data.linked_at }
        : null,
      friendships,
      badges,
    };

    return new Response(JSON.stringify(exportPayload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="cplore-account-export-${user.id}.json"`,
        "Cache-Control": "no-store, private",
      },
    });
  } catch (err) {
    console.error("Account export error:", err);
    return internalErrorResponse();
  }
}
