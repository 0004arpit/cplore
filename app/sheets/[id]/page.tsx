import React from "react";
import { notFound, redirect } from "next/navigation";
import { isSheetsEnabled } from "@/lib/flags";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { generateDailySetForSheet } from "@/lib/sheets/service";
import { calculateStreak, SheetDailySetState } from "@/lib/sheets/streak";
import { getLocalDate } from "@/lib/sheets/timezone";
import { SheetDetailClient } from "@/components/sheets/SheetDetailClient";

export const dynamic = "force-dynamic";

export default async function SheetDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!isSheetsEnabled()) {
    notFound();
  }

  const { id } = await params;
  const sheetId = parseInt(id, 10);
  if (isNaN(sheetId)) {
    notFound();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/auth/login?next=/sheets/${sheetId}`);
  }

  const admin = getAdminClient();

  // 1. Load sheet (RLS checks user_id)
  const { data: sheet, error: sheetErr } = await supabase
    .from("sheets")
    .select("*")
    .eq("id", sheetId)
    .single();

  if (sheetErr || !sheet) {
    notFound();
  }

  // 2. Generate or retrieve today's set lazily
  let dailyResult;
  try {
    dailyResult = await generateDailySetForSheet(admin, sheetId, user.id);
  } catch (err) {
    console.error("Error generating daily set for sheet:", err);
  }

  // 3. Load all sets and items for this sheet to calculate streak & render heatmap
  const { data: allSetsData } = await supabase
    .from("daily_sets")
    .select("*, daily_set_items(*)")
    .eq("sheet_id", sheetId)
    .order("set_date", { ascending: false });

  // 4. Fetch user timezone
  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("id", user.id)
    .maybeSingle();

  const tz = profile?.timezone || "UTC";
  const todayStr = getLocalDate(new Date(), tz);

  const allSets: SheetDailySetState[] = (allSetsData || []).map((s) => ({
    set_date: s.set_date,
    items: (s.daily_set_items || []).map((item: any) => ({
      id: item.id,
      position: item.position,
      problem_id: item.problem_id,
      canonical_id: item.canonical_id,
      solved_at: item.solved_at,
    })),
  }));

  const streak = calculateStreak(allSets, todayStr);

  const initialSet = dailyResult?.set ||
    allSetsData?.[0] || {
      id: 0,
      sheet_id: sheetId,
      set_date: todayStr,
      tz,
      swaps_used: 0,
      loosened: [],
      short_by: 0,
      last_checked_at: null,
    };

  const initialItems = dailyResult?.items || allSetsData?.[0]?.daily_set_items || [];

  return (
    <SheetDetailClient
      sheet={sheet}
      initialSet={initialSet}
      initialItems={initialItems}
      allSets={allSets}
      initialStreak={streak}
      todayStr={todayStr}
    />
  );
}

