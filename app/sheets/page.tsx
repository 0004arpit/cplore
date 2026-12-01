import React from "react";
import { notFound, redirect } from "next/navigation";
import { isSheetsEnabled } from "@/lib/flags";
import { createClient } from "@/lib/supabase/server";
import { SheetsListClient } from "@/components/sheets/SheetsListClient";
import { withValidatedFilters } from "@/lib/sheets/schemas";

export const dynamic = "force-dynamic";

export default async function SheetsPage() {
  if (!isSheetsEnabled()) {
    notFound();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth/login?next=/sheets");
  }

  const { data: sheets } = await supabase
    .from("sheets")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  return (
    <SheetsListClient
      initialSheets={(sheets || []).map(withValidatedFilters)}
      user={{ id: user.id, email: user.email }}
    />
  );
}

