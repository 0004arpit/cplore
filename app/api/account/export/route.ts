import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { internalErrorResponse } from "@/lib/security";

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Query all user-owned data–14.3
    const [
      profileRes,
      handlesRes,
      notesRes,
      statsRes,
      presetsRes,
      telegramRes,
      friendshipsRes,
      badgesRes,
    ] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase.from("linked_handles").select("*").eq("user_id", user.id),
      supabase.from("problem_notes").select("*").eq("user_id", user.id),
      supabase.from("user_problem_stats").select("*").eq("user_id", user.id),
      supabase.from("filter_presets").select("*").eq("user_id", user.id),
      supabase
        .from("telegram_links")
        .select("linked_at")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("friendships")
        .select("*")
        .or(`user_id.eq.${user.id},friend_id.eq.${user.id}`),
      supabase.from("badges").select("*").eq("user_id", user.id),
    ]);

    const exportPayload = {
      exported_at: new Date().toISOString(),
      user: {
        id: user.id,
        email: user.email,
        created_at: user.created_at,
      },
      profile: profileRes.data || null,
      linked_handles: handlesRes.data || [],
      problem_notes: notesRes.data || [],
      user_problem_stats: statsRes.data || [],
      filter_presets: presetsRes.data || [],
      telegram_link: telegramRes.data
        ? { linked: true, linked_at: telegramRes.data.linked_at }
        : null,
      friendships: friendshipsRes.data || [],
      badges: badgesRes.data || [],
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
