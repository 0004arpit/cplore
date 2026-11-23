import React from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import Link from "next/link";
import {
  fetchAnalyzerPhase1,
  fetchAnalyzerPhase2,
} from "@/lib/analyzer/service";
import { AnalyzerClient } from "@/components/AnalyzerClient";
import { parseUrlState } from "@/lib/analyzer/url-state";
import { createClient } from "@/lib/supabase/server";
import { HeaderUser } from "@/components/Header";

export const maxDuration = 60;

export default async function AnalyzerPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { handle } = await params;
  const rawSearchParams = await searchParams;
  const sp = new URLSearchParams();
  if (rawSearchParams) {
    for (const [key, value] of Object.entries(rawSearchParams)) {
      if (Array.isArray(value)) {
        value.forEach((v) => sp.append(key, v));
      } else if (value !== undefined) {
        sp.set(key, value);
      }
    }
  }
  const initialUrlState = parseUrlState(sp);

  const headersList = await headers();
  const ip =
    headersList.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headersList.get("x-real-ip") ||
    "127.0.0.1";

  const tPageStart = performance.now();

  let currentUser: HeaderUser | null = null;
  try {
    const supabase = await createClient();
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();
    if (authUser) {
      const { data: handleRow } = await supabase
        .from("linked_handles")
        .select("handle, display_handle")
        .eq("user_id", authUser.id)
        .eq("platform", "codeforces")
        .maybeSingle();

      currentUser = {
        id: authUser.id,
        email: authUser.email,
        displayName:
          (authUser.user_metadata?.full_name as string) || undefined,
        linkedHandle: handleRow?.display_handle || handleRow?.handle || null,
      };
    }
  } catch {
    // Guest or unconfigured credentials
  }

  // Phase 1: Returns full contest and problem matrix immediately
  const p1 = await fetchAnalyzerPhase1(handle, ip);
  const phase1ServerMs = Math.round(performance.now() - tPageStart);
  console.log(`[STAGE_METRICS]`, JSON.stringify({
    stage: "phase1_server_page",
    phase1ServerMs,
    handle,
  }));

  if (!p1.success) {
    if (p1.status === 404) {
      notFound();
    }

    if (p1.status === 503) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center max-w-md mx-auto">
          <meta name="robots" content="noindex" />
          <h2 className="text-2xl font-bold text-[var(--text)]">Codeforces Unavailable</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            {p1.message || "Codeforces is not responding. Try again in a few minutes."}
          </p>
          <a
            href={`/cf/${encodeURIComponent(handle)}`}
            className="mt-6 px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium rounded-lg transition-colors inline-block"
          >
            Retry
          </a>
        </div>
      );
    }

    if (p1.status === 429) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center max-w-md mx-auto">
          <meta name="robots" content="noindex" />
          <h2 className="text-2xl font-bold text-[var(--text)]">Rate Limited</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            {p1.message || "Too many requests. Please try again shortly."}
          </p>
          <a
            href={`/cf/${encodeURIComponent(handle)}`}
            className="mt-6 px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium rounded-lg transition-colors inline-block"
          >
            Retry
          </a>
        </div>
      );
    }

    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center max-w-md mx-auto">
        <h2 className="text-2xl font-bold text-[var(--text)]">Something went wrong</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">
          {p1.message || "Something went wrong. Please try again later."}
        </p>
        <a
          href={`/cf/${encodeURIComponent(handle)}`}
          className="mt-6 px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium rounded-lg transition-colors inline-block"
        >
          Try Again
        </a>
      </div>
    );
  }

  // Warm path: Single fast response with full data and zero skeletons
  if (p1.isFresh) {
    return (
      <AnalyzerClient
        initialCompact={p1.compact}
        initialUrlState={initialUrlState}
        handle={handle}
        isCold={false}
        currentUser={currentUser}
      />
    );
  }

  // Cold path: Progressive two-phase streaming
  // Phase 1 renders immediately. Phase 2 streams in over Suspense!
  const phase2Promise = fetchAnalyzerPhase2(handle, p1.phase1Context, ip);

  return (
    <AnalyzerClient
      initialCompact={p1.compact}
      initialUrlState={initialUrlState}
      handle={handle}
      isCold={true}
      phase2Promise={phase2Promise}
      currentUser={currentUser}
    />
  );
}
