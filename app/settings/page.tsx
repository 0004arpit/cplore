import React from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SettingsClient } from "@/components/SettingsClient";

export default async function SettingsPage() {
  let user = null;
  let profile = null;
  let linkedHandle = null;
  let isTelegramLinked = false;

  try {
    const supabase = await createClient();
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();

    if (!authUser) {
      redirect("/?error=auth_required");
    }
    user = authUser;

    const [profRes, handleRes, telegramRes] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("linked_handles")
        .select("*")
        .eq("user_id", user.id)
        .eq("platform", "codeforces")
        .maybeSingle(),
      supabase
        .from("telegram_links")
        .select("linked_at")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    profile = profRes.data;
    linkedHandle = handleRes.data;
    isTelegramLinked = Boolean(telegramRes.data);
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "digest" in err &&
      typeof (err as { digest: string }).digest === "string" &&
      (err as { digest: string }).digest.startsWith("NEXT_REDIRECT")
    ) {
      throw err;
    }
    redirect("/?error=auth_required");
  }

  return (
    <SettingsClient
      user={{
        id: user.id,
        email: user.email,
        displayName:
          profile?.display_name ||
          (user.user_metadata?.full_name as string) ||
          undefined,
      }}
      initialProfile={profile}
      initialLinkedHandle={linkedHandle}
      initialTelegramLinked={isTelegramLinked}
    />
  );
}
