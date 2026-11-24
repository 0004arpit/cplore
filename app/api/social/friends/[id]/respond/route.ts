import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSocialEnabled } from "@/lib/flags";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { checkIdentifierRateLimit } from "@/lib/ratelimit";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";
import { friendRespondSchema } from "@/lib/social/schemas";
import { respondFriendRequest } from "@/lib/social/service";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSocialEnabled()) {
    return NextResponse.json({ error: "not_found", message: "Not found" }, { status: 404 });
  }

  const csrfBlock = verifyCsrfOrigin(request);
  if (csrfBlock) return csrfBlock;

  try {
    const { id } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rl = await checkIdentifierRateLimit(`user:${user.id}:social:respond`, 30, 60);
    if (!rl.success) {
      return rateLimitResponse(Math.ceil((rl.reset - Date.now()) / 1000));
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = friendRespondSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid response action." },
        { status: 400 }
      );
    }

    const result = await respondFriendRequest(user.id, id, parsed.data.action);
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Friend respond route error:", err);
    return internalErrorResponse();
  }
}
