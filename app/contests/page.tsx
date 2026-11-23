import type { Metadata } from "next";
import { getPublicClient } from "@/lib/supabase/public";
import { NormalizedContest } from "@/lib/providers/types";
import { CalendarClient } from "@/components/CalendarClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Upcoming Codeforces Contests — CpLore",
  description: "Live Codeforces upcoming contest schedule, division filters, Google Calendar sync, and public subscribable iCalendar (.ics) feed.",
};

export default async function ContestsPage() {
  let contests: NormalizedContest[] = [];

  try {
    const client = getPublicClient();
    const { data, error } = await client
      .from("contests")
      .select("*")
      .eq("phase", "BEFORE")
      .not("start_time", "is", null)
      .order("start_time", { ascending: true });

    if (!error && data) {
      contests = data as NormalizedContest[];
    }
  } catch (err) {
    console.error("[CONTESTS_PAGE_FETCH_ERROR]", err);
  }

  return <CalendarClient initialContests={contests} />;
}
