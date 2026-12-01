import { NextRequest, NextResponse } from "next/server";
import { fetchAnalyzerPhase2 } from "@/lib/analyzer/service";
import { getClientIp } from "@/lib/ratelimit";

export const maxDuration = 60;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ handle: string }> }
) {
  const { handle } = await params;
  const ip = getClientIp(request.headers);

  const result = await fetchAnalyzerPhase2(handle, undefined, ip);
  if (!result.success && result.status === 429) {
    return NextResponse.json(result, { status: 429, headers: { "Retry-After": "60" } });
  }
  if (!result.success && result.status === 503) {
    return NextResponse.json(result, { status: 503 });
  }
  return NextResponse.json(result);
}
