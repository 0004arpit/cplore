import React from "react";
import { notFound, redirect } from "next/navigation";
import { isSocialEnabled } from "@/lib/flags";
import { createClient } from "@/lib/supabase/server";
import { SocialClient } from "@/components/social/SocialClient";
import { Header } from "@/components/Header";
import {
  getWeeklyReportAndBadges,
  getFriendsLeaderboard,
  listFriendships,
} from "@/lib/social/service";

export const dynamic = "force-dynamic";

export default async function SocialPage() {
  if (!isSocialEnabled()) {
    notFound();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth/login?next=/social");
  }

  const [initialOverview, initialLeaderboardWeekly, initialLeaderboardAllTime, initialFriends] =
    await Promise.all([
      getWeeklyReportAndBadges(user.id),
      getFriendsLeaderboard(user.id, "weekly"),
      getFriendsLeaderboard(user.id, "all_time"),
      listFriendships(user.id),
    ]);

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--text)] flex flex-col">
      <Header
        handle={initialOverview.linkedHandle || ""}
        displayHandle={initialOverview.linkedHandle || ""}
        profile={null}
        currentUser={{
          id: user.id,
          email: user.email,
          displayName: initialOverview.profile.displayName || undefined,
          linkedHandle: initialOverview.linkedHandle,
        }}
        showSocial={true}
      />
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8">
        <SocialClient
          userId={user.id}
          initialOverview={initialOverview}
          initialLeaderboardWeekly={initialLeaderboardWeekly}
          initialLeaderboardAllTime={initialLeaderboardAllTime}
          initialFriends={initialFriends}
        />
      </main>
    </div>
  );
}
