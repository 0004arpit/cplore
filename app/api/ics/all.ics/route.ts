import { NextRequest, NextResponse } from "next/server";
import { getPublicClient } from "@/lib/supabase/public";
import { generateIcsFeed } from "@/lib/calendar/ics";
import { parseTypesParam } from "@/lib/calendar/types-param";
import { NormalizedContest } from "@/lib/providers/types";

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const typesParam = searchParams.get("types");

  const parsed = parseTypesParam(typesParam);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const client = getPublicClient();

    let query = client
      .from("contests")
      .select("*")
      .eq("phase", "BEFORE")
      .not("start_time", "is", null)
      .order("start_time", { ascending: true });

    if (parsed.divisions && parsed.divisions.length > 0) {
      query = query.in("division", parsed.divisions);
    }

    const { data, error } = await query;

    if (error) {
      console.error("[ICS_FEED_ERROR]", error);
      return new Response("Internal Server Error generating calendar feed", { status: 500 });
    }

    const contests: NormalizedContest[] = (data || []) as NormalizedContest[];

    let calendarName = "CpLore Codeforces Contests";
    if (parsed.divisions && parsed.divisions.length > 0) {
      calendarName = `CpLore Codeforces Contests (${parsed.divisions.join(", ")})`;
    }

    const icsContent = generateIcsFeed(contests, { calendarName });

    return new Response(icsContent, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="cplore-contests.ics"',
        "Cache-Control": "public, max-age=900, s-maxage=900",
      },
    });
  } catch (err: unknown) {
    console.error("[ICS_ROUTE_EXCEPTION]", err);
    return new Response("Error connecting to database", { status: 500 });
  }
}
