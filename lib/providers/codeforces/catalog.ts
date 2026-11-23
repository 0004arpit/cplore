import { SupabaseClient } from "@supabase/supabase-js";
import { cfFetch, CfFetchOptions } from "./client";
import { parseDivision } from "./division";
import { NormalizedContest, NormalizedProblem } from "../types";

export interface RawCfContest {
  id: number;
  name: string;
  type?: string;
  phase: string;
  frozen: boolean;
  durationSeconds: number;
  startTimeSeconds?: number;
  relativeTimeSeconds?: number;
}

export interface RawCfProblem {
  contestId?: number;
  problemsetName?: string;
  index: string;
  name: string;
  type: string;
  points?: number;
  rating?: number;
  tags: string[];
}

export interface RawCfProblemStatistic {
  contestId?: number;
  index: string;
  solvedCount: number;
}

export interface RawCfProblemsetResponse {
  problems: RawCfProblem[];
  problemStatistics: RawCfProblemStatistic[];
}

/**
 * Pure helper to calculate position integer from problem index.
 * B1 and B2 share position 2.
 * 'A' -> 1, 'B' -> 2, 'B1' -> 2, 'B2' -> 2, 'C' -> 3, etc.
 */
export function calculatePosition(index: string): number {
  if (!index) return 1;
  const match = index.trim().match(/^[A-Za-z]+/);
  if (!match) return 1;
  const letter = match[0].toUpperCase();
  // Support multi-letter or single letter:
  let pos = 0;
  for (let i = 0; i < letter.length; i++) {
    pos = pos * 26 + (letter.charCodeAt(i) - 64);
  }
  return pos > 0 ? pos : 1;
}

/**
 * Pure helper to extract the group label for B1/B2 problems.
 * 'B1' -> 'B', 'B2' -> 'B', 'C' -> 'C'
 */
export function calculateGroup(index: string): string {
  if (!index) return "";
  const match = index.trim().match(/^[A-Za-z]+/);
  return match ? match[0].toUpperCase() : index;
}

/**
 * Sync contests and problems from Codeforces into Supabase.
 */
export async function syncCatalog(
  supabase: SupabaseClient,
  fetchOptions?: CfFetchOptions
): Promise<{ contestsSynced: number; problemsSynced: number }> {
  // 1. Fetch contest.list (gym=false)
  const rawContests = await cfFetch<RawCfContest[]>(
    "https://codeforces.com/api/contest.list?gym=false",
    fetchOptions
  );

  const contestMap = new Map<number, NormalizedContest>();
  const contestsToUpsert: NormalizedContest[] = [];

  for (const c of rawContests) {
    const startTime = c.startTimeSeconds
      ? new Date(c.startTimeSeconds * 1000).toISOString()
      : null;
    const division = parseDivision(c.name);
    const contest: NormalizedContest = {
      id: `cf:${c.id}`,
      platform: "codeforces",
      name: c.name,
      type: c.type ?? null,
      division,
      phase: c.phase as NormalizedContest["phase"],
      start_time: startTime,
      duration_seconds: c.durationSeconds ?? null,
      url: `https://codeforces.com/contest/${c.id}`,
      revision: 0,
      updated_at: new Date().toISOString(),
    };
    contestMap.set(c.id, contest);
    contestsToUpsert.push(contest);
  }

  // 2. Fetch problemset.problems
  const problemsetData = await cfFetch<RawCfProblemsetResponse>(
    "https://codeforces.com/api/problemset.problems",
    fetchOptions
  );

  const solvedMap = new Map<string, number>();
  for (const stat of problemsetData.problemStatistics) {
    if (stat.contestId) {
      solvedMap.set(`${stat.contestId}:${stat.index}`, stat.solvedCount);
    }
  }

  const problemsToUpsert: NormalizedProblem[] = [];
  for (const p of problemsetData.problems) {
    if (!p.contestId) continue;
    const contest = contestMap.get(p.contestId);
    if (!contest) {
      // Missing contest is skipped, not fatal per spec
      continue;
    }

    const problemKey = `${p.contestId}:${p.index}`;
    const id = `cf:${p.contestId}:${p.index}`;
    const position = calculatePosition(p.index);
    const solvedCount = solvedMap.get(problemKey) ?? 0;

    problemsToUpsert.push({
      id,
      platform: "codeforces",
      contest_id: contest.id,
      problem_index: p.index,
      position,
      name: p.name,
      rating: p.rating ?? null,
      tags: p.tags ?? [],
      solved_count: solvedCount,
      contest_start: contest.start_time,
      division: contest.division,
      canonical_id: id, // Initial insert assigns canonical_id = id
      url: `https://codeforces.com/contest/${p.contestId}/problem/${p.index}`,
      updated_at: new Date().toISOString(),
    });
  }

  // 3. Upsert contests in chunks of ~1000
  const CHUNK_SIZE = 1000;
  for (let i = 0; i < contestsToUpsert.length; i += CHUNK_SIZE) {
    const chunk = contestsToUpsert.slice(i, i + CHUNK_SIZE);
    const { error } = await supabase.from("contests").upsert(
      chunk.map((c) => ({
        id: c.id,
        platform: c.platform,
        name: c.name,
        type: c.type,
        division: c.division,
        phase: c.phase,
        start_time: c.start_time,
        duration_seconds: c.duration_seconds,
        url: c.url,
      })),
      { onConflict: "id" }
    );
    if (error) {
      throw new Error(`Failed to upsert contests chunk ${i}: ${error.message}`);
    }
  }

  // 4. Upsert problems in chunks of ~1000 without touching canonical_id
  for (let i = 0; i < problemsToUpsert.length; i += CHUNK_SIZE) {
    const chunk = problemsToUpsert.slice(i, i + CHUNK_SIZE);
    const { error } = await supabase.from("problems").upsert(
      chunk.map((p) => ({
        id: p.id,
        platform: p.platform,
        contest_id: p.contest_id,
        problem_index: p.problem_index,
        position: p.position,
        name: p.name,
        rating: p.rating,
        tags: p.tags,
        solved_count: p.solved_count,
        contest_start: p.contest_start,
        division: p.division,
        canonical_id: p.id, // Ignored on conflict if not updated or preserved
        url: p.url,
      })),
      { onConflict: "id", ignoreDuplicates: false }
    );
    if (error) {
      throw new Error(`Failed to upsert problems chunk ${i}: ${error.message}`);
    }
  }

  // 5. Call recompute_canonical_ids()
  const { error: rpcError } = await supabase.rpc("recompute_canonical_ids");
  if (rpcError) {
    throw new Error(`Failed to recompute canonical IDs: ${rpcError.message}`);
  }

  // 6. Record run in sync_state
  const now = new Date().toISOString();
  await supabase.from("sync_state").upsert({
    key: "cf_catalog_last_run",
    value: {
      contests: contestsToUpsert.length,
      problems: problemsToUpsert.length,
      timestamp: now,
    },
    updated_at: now,
  });

  return {
    contestsSynced: contestsToUpsert.length,
    problemsSynced: problemsToUpsert.length,
  };
}
