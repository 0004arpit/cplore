import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSocialEnabled } from "@/lib/flags";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { checkIdentifierRateLimit } from "@/lib/ratelimit";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";
import { friendRequestSchema } from "@/lib/social/schemas";
import { listFriendships, sendFriendRequest } from "@/lib/social/service";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isSocialEnabled()) {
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

    const rl = await checkIdentifierRateLimit(`user:${user.id}:social:friends:get`, 60, 60);
    if (!rl.success) {
      return rateLimitResponse(Math.ceil((rl.reset - Date.now()) / 1000));
    }

    const data = await listFriendships(user.id);
    return NextResponse.json(data);
  } catch (err) {
    console.error("Social friends GET route error:", err);
    return internalErrorResponse();
  }
}

export async function POST(request: Request) {
  if (!isSocialEnabled()) {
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

    const rl = await checkIdentifierRateLimit(`user:${user.id}:social:friends:post`, 20, 60);
    if (!rl.success) {
      return rateLimitResponse(Math.ceil((rl.reset - Date.now()) / 1000));
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = friendRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid handle." },
        { status: 400 }
      );
    }

    const result = await sendFriendRequest(user.id, parsed.data.handle);
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Social friends POST route error:", err);
    return internalErrorResponse();
  }
}
