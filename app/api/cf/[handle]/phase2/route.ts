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
  return NextResponse.json(result);
}
