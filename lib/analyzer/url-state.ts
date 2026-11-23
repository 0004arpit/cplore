import { ProblemStatus } from "../providers/codeforces/classify";
import { ContestSortField, ProblemSortField, SortDirection } from "./sort";
import { UnsolvedMode } from "./contest-boxes";

export type AnalyzerView = "contest" | "problems" | "failed" | "analytics";

export interface AnalyzerUrlState {
  view: AnalyzerView;
  sort: string;
  dir: SortDirection;
  status: ProblemStatus[];
  div: string[];
  rmin: number | null;
  rmax: number | null;
  tags: string[];
  tagMode?: "or" | "and";
  exTags?: string[];
  from?: string | null;
  to?: string | null;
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
  tagMode: "or",
  exTags: [],
  from: null,
  to: null,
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
  const validViews: AnalyzerView[] = ["contest", "problems", "failed", "analytics"];
  const view: AnalyzerView = validViews.includes(viewParam as AnalyzerView) ? (viewParam as AnalyzerView) : "contest";

  const defaultSort = view === "contest" ? "date" : view === "failed" ? "failed" : "rating";
  const sort = searchParams.get("sort") || defaultSort;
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

  const tagModeParam = searchParams.get("tagMode");
  const tagMode: "or" | "and" = tagModeParam === "and" ? "and" : "or";

  const exTagsParam = searchParams.get("exTags");
  const exTags = exTagsParam ? exTagsParam.split(",").filter(Boolean) : [];

  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  const fromParam = searchParams.get("from");
  const from = fromParam && dateRegex.test(fromParam) ? fromParam : null;

  const toParam = searchParams.get("to");
  const to = toParam && dateRegex.test(toParam) ? toParam : null;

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
    tagMode,
    exTags,
    from,
    to,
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
  if (state.tagMode === "and") params.set("tagMode", "and");
  if (state.exTags && state.exTags.length > 0) params.set("exTags", state.exTags.join(","));
  if (state.from) params.set("from", state.from);
  if (state.to) params.set("to", state.to);
  if (state.hide) params.set("hide", "1");
  if (state.page > 1) params.set("page", state.page.toString());
  if (state.unsolved && state.unsolved !== "both") params.set("unsolved", state.unsolved);

  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

