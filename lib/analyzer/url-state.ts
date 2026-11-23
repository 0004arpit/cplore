import { ProblemStatus } from "../providers/codeforces/classify";
import { ContestSortField, ProblemSortField, SortDirection } from "./sort";
import { UnsolvedMode } from "./contest-boxes";

export interface AnalyzerUrlState {
  view: "contest" | "problems";
  sort: string;
  dir: SortDirection;
  status: ProblemStatus[];
  div: string[];
  rmin: number | null;
  rmax: number | null;
  tags: string[];
  hide: boolean;
  page: number;
  unsolved: UnsolvedMode;
}

export const DEFAULT_URL_STATE: AnalyzerUrlState = {
  view: "contest",
  sort: "date",
  dir: "desc",
  status: [],
  div: [],
  rmin: null,
  rmax: null,
  tags: [],
  hide: false,
  page: 1,
  unsolved: "both",
};

/**
 * Pure URL state parser and validator.
 * Ensures malformed or invalid inputs fall back to safe defaults without crashing (spec 19.2 1c).
 */
export function parseUrlState(searchParams: URLSearchParams): AnalyzerUrlState {
  const viewParam = searchParams.get("view");
  const view: "contest" | "problems" = viewParam === "problems" ? "problems" : "contest";

  const sort = searchParams.get("sort") || (view === "contest" ? "date" : "rating");
  const dirParam = searchParams.get("dir");
  const dir: SortDirection = dirParam === "asc" ? "asc" : "desc";

  const statusParam = searchParams.get("status");
  const validStatuses: ProblemStatus[] = ["solved_in_contest", "upsolved", "attempted", "never"];
  const status = statusParam
    ? (statusParam.split(",").filter((s) => validStatuses.includes(s as ProblemStatus)) as ProblemStatus[])
    : [];

  const divParam = searchParams.get("div");
  const div = divParam ? divParam.split(",").filter(Boolean) : [];

  const rminParam = searchParams.get("rmin");
  const rmin = rminParam && !isNaN(parseInt(rminParam, 10)) ? parseInt(rminParam, 10) : null;

  const rmaxParam = searchParams.get("rmax");
  const rmax = rmaxParam && !isNaN(parseInt(rmaxParam, 10)) ? parseInt(rmaxParam, 10) : null;

  const tagsParam = searchParams.get("tags");
  const tags = tagsParam ? tagsParam.split(",").filter(Boolean) : [];

  const hide = searchParams.get("hide") === "1" || searchParams.get("hide") === "true";

  const pageParam = searchParams.get("page");
  const parsedPage = pageParam ? parseInt(pageParam, 10) : 1;
  const page = !isNaN(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const unsolvedParam = searchParams.get("unsolved");
  const unsolved: UnsolvedMode =
    unsolvedParam === "attempted_only" || unsolvedParam === "never_only" ? unsolvedParam : "both";

  return {
    view,
    sort,
    dir,
    status,
    div,
    rmin,
    rmax,
    tags,
    hide,
    page,
    unsolved,
  };
}

/**
 * Serializes AnalyzerUrlState into a URL query string (?view=...&page=...).
 */
export function serializeUrlState(state: AnalyzerUrlState): string {
  const params = new URLSearchParams();

  if (state.view !== "contest") params.set("view", state.view);
  if (state.sort) params.set("sort", state.sort);
  if (state.dir) params.set("dir", state.dir);

  if (state.status.length > 0) params.set("status", state.status.join(","));
  if (state.div.length > 0) params.set("div", state.div.join(","));
  if (state.rmin !== null) params.set("rmin", state.rmin.toString());
  if (state.rmax !== null) params.set("rmax", state.rmax.toString());
  if (state.tags.length > 0) params.set("tags", state.tags.join(","));
  if (state.hide) params.set("hide", "1");
  if (state.page > 1) params.set("page", state.page.toString());
  if (state.unsolved && state.unsolved !== "both") params.set("unsolved", state.unsolved);

  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

