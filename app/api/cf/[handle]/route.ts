import { NextRequest, NextResponse } from "next/server";
import { fetchAnalyzerData } from "@/lib/analyzer/service";

export const maxDuration = 60;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ handle: string }> }
) {
  const { handle: rawHandleParam } = await params;
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "127.0.0.1";

  const result = await fetchAnalyzerData(rawHandleParam, ip);

  if (!result.success) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: result.status }
    );
  }

  return NextResponse.json(result.data);
}
