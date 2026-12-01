import React from "react";
import { notFound, redirect } from "next/navigation";
import { isSheetsEnabled } from "@/lib/flags";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { generateDailySetForSheet } from "@/lib/sheets/service";
import { describeSheetPageError, SheetPageErrorView } from "@/lib/sheets/errors";
import { calculateStreak, SheetDailySetState } from "@/lib/sheets/streak";
import { getLocalDate } from "@/lib/sheets/timezone";
import { SheetDetailClient } from "@/components/sheets/SheetDetailClient";
import { parsePositiveIntParam } from "@/lib/params";
import { withValidatedFilters } from "@/lib/sheets/schemas";

export const dynamic = "force-dynamic";
// Generating today's set can run a cold Codeforces refresh (see the sheet API routes).
export const maxDuration = 60;

export default async function SheetDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!isSheetsEnabled()) {
    notFound();
  }

  const { id } = await params;
  const sheetId = parsePositiveIntParam(id);
  if (sheetId === null) {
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

  // 2. Generate or retrieve today's set lazily. A failure (including a
  //    Codeforces outage) is shown as an error state; an older set is never presented as today's.
  let dailyResult: Awaited<ReturnType<typeof generateDailySetForSheet>>;
  try {
    dailyResult = await generateDailySetForSheet(admin, sheetId, user.id);
  } catch (err) {
    const view = describeSheetPageError(err);
    if (view === "not_found") {
      notFound();
    }
    console.error(
      "Error generating daily set for sheet:",
      err instanceof Error ? `${err.name}: ${err.message}` : String(err)
    );
    return <SheetErrorState sheetId={sheetId} sheetName={sheet.name} view={view} />;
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

  const initialSet = dailyResult.set;
  const initialItems = dailyResult.items;

  return (
    <SheetDetailClient
      sheet={withValidatedFilters(sheet)}
      initialSet={initialSet}
      initialItems={initialItems}
      allSets={allSets}
      initialStreak={streak}
      todayStr={todayStr}
    />
  );
}


function SheetErrorState({
  sheetId,
  sheetName,
  view,
}: {
  sheetId: number;
  sheetName: string;
  view: SheetPageErrorView;
}) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center max-w-md mx-auto">
      <meta name="robots" content="noindex" />
      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">{sheetName}</p>
      <h2 className="mt-1 text-2xl font-bold text-[var(--text)]">{view.title}</h2>
      <p className="mt-2 text-sm text-[var(--muted)]">{view.message}</p>
      <div className="mt-6 flex gap-3 justify-center">
        <a
          href={`/sheets/${sheetId}`}
          className="px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium rounded-lg transition-colors inline-block"
        >
          Retry
        </a>
        {view.settingsLink ? (
          <a
            href="/settings"
            className="px-4 py-2 border border-[var(--border)] text-[var(--text)] text-sm font-medium rounded-lg inline-block"
          >
            Open Settings
          </a>
        ) : (
          <a
            href="/sheets"
            className="px-4 py-2 border border-[var(--border)] text-[var(--text)] text-sm font-medium rounded-lg inline-block"
          >
            All sheets
          </a>
        )}
      </div>
    </div>
  );
}
