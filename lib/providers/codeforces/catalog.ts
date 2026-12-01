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
 * Check if incoming contest differs from existing row.
 */
export function isContestChanged(
  incoming: NormalizedContest,
  existing?: NormalizedContest | null
): boolean {
  if (!existing) return true;
  if (incoming.name !== existing.name) return true;
  if ((incoming.type ?? null) !== (existing.type ?? null)) return true;
  if ((incoming.division ?? null) !== (existing.division ?? null)) return true;
  if (incoming.phase !== existing.phase) return true;
  const inTime = incoming.start_time ? new Date(incoming.start_time).getTime() : null;
  const exTime = existing.start_time ? new Date(existing.start_time).getTime() : null;
  if (inTime !== exTime) return true;
  if ((incoming.duration_seconds ?? null) !== (existing.duration_seconds ?? null)) return true;
  if (incoming.url !== existing.url) return true;
  return false;
}

/**
 * Check if incoming problem differs from existing row.
 */
export function isProblemChanged(
  incoming: NormalizedProblem,
  existing?: NormalizedProblem | null
): boolean {
  if (!existing) return true;
  if (incoming.position !== existing.position) return true;
  if (incoming.name !== existing.name) return true;
  if ((incoming.rating ?? null) !== (existing.rating ?? null)) return true;
  if (incoming.solved_count !== existing.solved_count) return true;
  const inStart = incoming.contest_start ? new Date(incoming.contest_start).getTime() : null;
  const exStart = existing.contest_start ? new Date(existing.contest_start).getTime() : null;
  if (inStart !== exStart) return true;
  if ((incoming.division ?? null) !== (existing.division ?? null)) return true;
  if (incoming.url !== existing.url) return true;
  const inTags = incoming.tags || [];
  const exTags = existing.tags || [];
  if (inTags.length !== exTags.length) return true;
  for (let i = 0; i < inTags.length; i++) {
    if (inTags[i] !== exTags[i]) return true;
  }
  return false;
}

/**
 * Fetch all existing contests from database in parallel chunks.
 */
export async function fetchExistingContests(
  supabase: SupabaseClient
): Promise<Map<string, NormalizedContest>> {
  const { count } = await supabase
    .from("contests")
    .select("*", { count: "exact", head: true });

  const map = new Map<string, NormalizedContest>();
  if (!count || count === 0) return map;

  const CHUNK = 1000;
  const queries = [];
  for (let i = 0; i < count; i += CHUNK) {
    queries.push(
      supabase
        .from("contests")
        .select("id, platform, name, type, division, phase, start_time, duration_seconds, url, revision, updated_at")
        .order("id", { ascending: true }) // offset paging needs a stable order
        .range(i, i + CHUNK - 1)
    );
  }

  const results = await Promise.all(queries);
  for (const res of results) {
    // A missing page would make existing rows look new (and reset their canonical_id).
    if (res.error) throw new Error(`Failed to load existing contests: ${res.error.message}`);
    if (res.data) {
      for (const c of res.data) {
        map.set(c.id, c as NormalizedContest);
      }
    }
  }
  return map;
}

/**
 * Fetch all existing problems from database in parallel chunks.
 */
export async function fetchExistingProblems(
  supabase: SupabaseClient
): Promise<Map<string, NormalizedProblem>> {
  const { count } = await supabase
    .from("problems")
    .select("*", { count: "exact", head: true });

  const map = new Map<string, NormalizedProblem>();
  if (!count || count === 0) return map;

  const CHUNK = 1000;
  const queries = [];
  for (let i = 0; i < count; i += CHUNK) {
    queries.push(
      supabase
        .from("problems")
        .select("id, platform, contest_id, problem_index, position, name, rating, tags, solved_count, contest_start, division, canonical_id, url, updated_at")
        .order("id", { ascending: true }) // offset paging needs a stable order
        .range(i, i + CHUNK - 1)
    );
  }

  const results = await Promise.all(queries);
  for (const res of results) {
    if (res.error) throw new Error(`Failed to load existing problems: ${res.error.message}`);
    if (res.data) {
      for (const p of res.data) {
        map.set(p.id, p as NormalizedProblem);
      }
    }
  }
  return map;
}

/**
 * Sync contests and problems from Codeforces into Supabase.
 */
export async function syncCatalog(
  supabase: SupabaseClient,
  fetchOptions?: CfFetchOptions
): Promise<{ contestsSynced: number; problemsSynced: number }> {
  // 1. Fetch contest.list (gym=false) and existing contests concurrently
  const [rawContests, existingContests] = await Promise.all([
    cfFetch<RawCfContest[]>(
      "https://codeforces.com/api/contest.list?gym=false",
      fetchOptions
    ),
    fetchExistingContests(supabase),
  ]);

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

    const existing = existingContests.get(contest.id);
    if (isContestChanged(contest, existing)) {
      contestsToUpsert.push(contest);
    }
  }

  // 2. Fetch problemset.problems and existing problems concurrently
  const [problemsetData, existingProblems] = await Promise.all([
    cfFetch<RawCfProblemsetResponse>(
      "https://codeforces.com/api/problemset.problems",
      fetchOptions
    ),
    fetchExistingProblems(supabase),
  ]);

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
      // Missing contest is skipped, not fatal
      continue;
    }

    const problemKey = `${p.contestId}:${p.index}`;
    const id = `cf:${p.contestId}:${p.index}`;
    const position = calculatePosition(p.index);
    const solvedCount = solvedMap.get(problemKey) ?? 0;

    const existing = existingProblems.get(id);
    const canonicalId = existing ? existing.canonical_id : id;

    const problemCandidate: NormalizedProblem = {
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
      canonical_id: canonicalId,
      url: `https://codeforces.com/contest/${p.contestId}/problem/${p.index}`,
      updated_at: new Date().toISOString(),
    };

    if (isProblemChanged(problemCandidate, existing)) {
      problemsToUpsert.push(problemCandidate);
    }
  }

  // 3. Upsert changed contests in chunks of ~1000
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

  // 4. Upsert changed problems in chunks of ~1000, preserving canonical_id & setting updated_at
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
        canonical_id: p.canonical_id,
        url: p.url,
        updated_at: p.updated_at,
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
  const { error: syncStateErr } = await supabase.from("sync_state").upsert({
    key: "cf_catalog_last_run",
    value: {
      contests: rawContests.length,
      problems: problemsetData.problems.length,
      contestsUpserted: contestsToUpsert.length,
      problemsUpserted: problemsToUpsert.length,
      timestamp: now,
    },
    updated_at: now,
  });
  if (syncStateErr) {
    // The catalogue itself is synced; only the run record (and catalogue version) is stale.
    console.error("sync_state upsert failed:", syncStateErr.message);
  }

  return {
    contestsSynced: rawContests.length,
    problemsSynced: problemsetData.problems.length,
  };
}

