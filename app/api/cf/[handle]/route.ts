import { NextRequest, NextResponse } from "next/server";
import { fetchAnalyzerData } from "@/lib/analyzer/service";
import { getClientIp } from "@/lib/ratelimit";

export const maxDuration = 60;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ handle: string }> }
) {
  const { handle: rawHandleParam } = await params;
  const ip = getClientIp(request.headers);

  const result = await fetchAnalyzerData(rawHandleParam, ip);

  if (!result.success) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: result.status }
    );
  }

  return NextResponse.json(result.data);
}
