import { NextRequest, NextResponse } from "next/server";
import { fetchAnalyzerPhase2 } from "@/lib/analyzer/service";

export const maxDuration = 60;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ handle: string }> }
) {
  const { handle } = await params;
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "127.0.0.1";

  const result = await fetchAnalyzerPhase2(handle, undefined, ip);
  return NextResponse.json(result);
}
