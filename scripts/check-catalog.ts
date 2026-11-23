import { getAdminClient } from "../lib/supabase/admin";

async function main() {
  const admin = getAdminClient();

  // 1. Count contests
  const res = await admin
    .from("contests")
    .select("*", { count: "exact", head: true });
  
  if (res.error) {
    console.error("Contests query error status:", res.status, res.statusText);
    console.error("Contests error code:", res.error.code);
    console.error("Contests error message:", res.error.message);
    console.error("Contests error details:", res.error.details);
    console.error("Contests error hint:", res.error.hint);
    return;
  }
  const contestCount = res.count;

  // 2. Count problems
  const { count: problemCount, error: pErr } = await admin
    .from("problems")
    .select("*", { count: "exact", head: true });
  if (pErr) throw pErr;

  console.log(`Contests count: ${contestCount}`);
  console.log(`Problems count: ${problemCount}`);

  // 3. Find one known Div1/Div2 twin pair sharing a canonical_id
  type ProblemSummary = { id: string; contest_id: string; problem_index: string; name: string; canonical_id: string; division: string | null };
  let sampleTwin1: ProblemSummary | null = null;
  let sampleTwin2: ProblemSummary | null = null;
  let page = 0;
  while (!sampleTwin2 && page < 12) {
    const { data: pageProblems, error: pageErr } = await admin
      .from("problems")
      .select("id, contest_id, problem_index, name, canonical_id, division")
      .range(page * 1000, (page + 1) * 1000 - 1);
    if (pageErr) throw pageErr;
    if (!pageProblems || pageProblems.length === 0) break;

    for (const p of pageProblems) {
      if (p.id !== p.canonical_id) {
        const { data: canon } = await admin
          .from("problems")
          .select("id, contest_id, problem_index, name, canonical_id, division")
          .eq("id", p.canonical_id)
          .single();
        if (canon && canon.contest_id !== p.contest_id) {
          sampleTwin1 = canon;
          sampleTwin2 = p;
          break;
        }
      }
    }
    page++;
  }

  if (sampleTwin2 && sampleTwin1) {
    console.log("Found Div1/Div2 twin pair sharing canonical_id:");
    console.log(` - Twin 1: ID: ${sampleTwin1.id}, Contest: ${sampleTwin1.contest_id}, Index: ${sampleTwin1.problem_index}, Name: "${sampleTwin1.name}", Canonical: ${sampleTwin1.canonical_id}, Div: ${sampleTwin1.division}`);
    console.log(` - Twin 2: ID: ${sampleTwin2.id}, Contest: ${sampleTwin2.contest_id}, Index: ${sampleTwin2.problem_index}, Name: "${sampleTwin2.name}", Canonical: ${sampleTwin2.canonical_id}, Div: ${sampleTwin2.division}`);
  } else {
    console.log("No cross-contest twin pair found!");
  }

  // 4. Max updated_at
  const { data: maxContest } = await admin
    .from("contests")
    .select("updated_at, revision")
    .order("updated_at", { ascending: false })
    .limit(1);

  const { data: maxProblem } = await admin
    .from("problems")
    .select("updated_at")
    .order("updated_at", { ascending: false })
    .limit(1);

  console.log(`Contest max updated_at: ${maxContest?.[0]?.updated_at}, revision: ${maxContest?.[0]?.revision}`);
  console.log(`Problem max updated_at: ${maxProblem?.[0]?.updated_at}`);

  const { count: bumpedContests } = await admin
    .from("contests")
    .select("*", { count: "exact", head: true })
    .gt("revision", 0);
  console.log(`Contests with revision > 0: ${bumpedContests ?? 0}`);
}

main().catch(console.error);

