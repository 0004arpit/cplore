import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSocialEnabled } from "@/lib/flags";
import { verifyCsrfOrigin } from "@/lib/auth/helpers";
import { friendIdParamSchema } from "@/lib/social/schemas";
import { checkIdentifierRateLimit } from "@/lib/ratelimit";
import { internalErrorResponse, rateLimitResponse } from "@/lib/security";
import { removeFriendship } from "@/lib/social/service";

export async function DELETE(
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
    const idParsed = friendIdParamSchema.safeParse(id);
    if (!idParsed.success) {
      return NextResponse.json({ error: "Invalid friend id." }, { status: 400 });
    }
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rl = await checkIdentifierRateLimit(`user:${user.id}:social:remove`, 30, 60);
    if (!rl.success) {
      return rateLimitResponse(rl.reset);
    }

    const result = await removeFriendship(user.id, idParsed.data);
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Remove friend route error:", err);
    return internalErrorResponse();
  }
}
