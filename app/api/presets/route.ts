import { NextResponse } from "next/server";
import { parsePositiveIntParam } from "@/lib/params";
import { createClient } from "@/lib/supabase/server";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { filterPresetSchema } from "@/lib/account/schemas";
import { checkIdentifierRateLimit } from "@/lib/ratelimit";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rl = await checkIdentifierRateLimit(`user:${user.id}:presets:get`, 60, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const { data: presets, error } = await supabase
      .from("filter_presets")
      .select("id, name, filters")
      .eq("user_id", user.id)
      .order("id", { ascending: true });

    if (error) {
      console.error("Fetch filter_presets error:", error);
      return internalErrorResponse();
    }

    return NextResponse.json({ presets: presets || [] });
  } catch (err) {
    console.error("Presets GET route error:", err);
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

    const rl = await checkIdentifierRateLimit(`user:${user.id}:presets:post`, 60, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = filterPresetSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid preset data" },
        { status: 400 }
      );
    }

    // Row cap: 30 presets per user
    const { count, error: countErr } = await supabase
      .from("filter_presets")
      .select("*", { count: "exact", head: true })
      .eq("user_id", user.id);

    if (countErr) {
      console.error("Count filter_presets error:", countErr);
    }

    if (count !== null && count >= 30) {
      return NextResponse.json(
        { error: "Maximum limit of 30 filter presets reached." },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from("filter_presets")
      .insert({
        user_id: user.id,
        name: parsed.data.name,
        filters: parsed.data.filters,
      })
      .select("id, name, filters")
      .single();

    if (error) {
      if (error.code === "23505") {
        // Unique violation (user_id, name)
        return NextResponse.json(
          { error: `A preset with name "${parsed.data.name}" already exists.` },
          { status: 409 }
        );
      }
      console.error("Insert filter_presets error:", error);
      return internalErrorResponse();
    }

    return NextResponse.json({ success: true, preset: data }, { status: 201 });
  } catch (err) {
    console.error("Presets POST route error:", err);
    return internalErrorResponse();
  }
}

export async function DELETE(request: Request) {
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

    const rl = await checkIdentifierRateLimit(`user:${user.id}:presets:delete`, 60, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get("id");
    if (!idParam) {
      return NextResponse.json(
        { error: "Preset ID is required" },
        { status: 400 }
      );
    }

    const presetId = parsePositiveIntParam(idParam);
    if (presetId === null) {
      return NextResponse.json(
        { error: "Invalid preset ID format" },
        { status: 400 }
      );
    }

    const { error } = await supabase
      .from("filter_presets")
      .delete()
      .eq("id", presetId)
      .eq("user_id", user.id);

    if (error) {
      console.error("Delete filter_presets error:", error);
      return internalErrorResponse();
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Presets DELETE route error:", err);
    return internalErrorResponse();
  }
}
