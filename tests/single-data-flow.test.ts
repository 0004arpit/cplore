import { describe, it, expect } from "vitest";
import { parseUrlState, serializeUrlState, AnalyzerUrlState } from "../lib/analyzer/url-state";

describe("Single Data Flow URL State encoding and decoding", () => {
  it("encodes and decodes full URL filter and sort state round-trip without loss", () => {
    const originalState: AnalyzerUrlState = {
      view: "contest",
      sort: "ratingChange",
      dir: "asc",
      page: 3,
      status: ["solved_in_contest", "upsolved"],
      div: ["div1", "div2"],
      rmin: 1400,
      rmax: 2600,
      tags: ["dp", "greedy"],
      hide: true,
      unsolved: "attempted_only",
    };

    const qs = serializeUrlState(originalState);
    const params = new URLSearchParams(qs.startsWith("?") ? qs.slice(1) : qs);
    const parsedState = parseUrlState(params);

    expect(parsedState.view).toBe(originalState.view);
    expect(parsedState.sort).toBe(originalState.sort);
    expect(parsedState.dir).toBe(originalState.dir);
    expect(parsedState.page).toBe(originalState.page);
    expect(parsedState.status).toEqual(originalState.status);
    expect(parsedState.div).toEqual(originalState.div);
    expect(parsedState.rmin).toBe(originalState.rmin);
    expect(parsedState.rmax).toBe(originalState.rmax);
    expect(parsedState.tags).toEqual(originalState.tags);
    expect(parsedState.hide).toBe(originalState.hide);
    expect(parsedState.unsolved).toBe(originalState.unsolved);
  });

  it("handles empty parameters falling back to default view and sort", () => {
    const params = new URLSearchParams("");
    const parsedState = parseUrlState(params);

    expect(parsedState.view).toBe("contest");
    expect(parsedState.page).toBe(1);
    expect(parsedState.status).toEqual([]);
    expect(parsedState.tags).toEqual([]);
  });
});
