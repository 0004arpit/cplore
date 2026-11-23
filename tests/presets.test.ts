import { describe, it, expect } from "vitest";
import {
  BUILTIN_PRESETS,
  getPresetById,
  applyPresetToUrlState,
  presetMatchesFilters,
} from "../lib/analyzer/presets";
import { DEFAULT_URL_STATE, AnalyzerUrlState } from "../lib/analyzer/url-state";

describe("Filter Presets Pure Logic", () => {
  it("defines all 5 built-in presets with valid properties", () => {
    expect(BUILTIN_PRESETS).toHaveLength(5);
    const ids = BUILTIN_PRESETS.map((p) => p.id);
    expect(ids).toContain("unresolved-red");
    expect(ids).toContain("never-attempted");
    expect(ids).toContain("div2-practice");
    expect(ids).toContain("recent-upsolves");
    expect(ids).toContain("hard-unsolved-1800");

    for (const p of BUILTIN_PRESETS) {
      expect(p.name).toBeTruthy();
      expect(p.description).toBeTruthy();
      expect(p.filters).toBeDefined();
    }
  });

  it("retrieves preset by ID", () => {
    const redPreset = getPresetById("unresolved-red");
    expect(redPreset).toBeDefined();
    expect(redPreset?.name).toBe("Unresolved (Red)");
    expect(redPreset?.filters.status).toEqual(["attempted"]);

    expect(getPresetById("non-existent")).toBeUndefined();
  });

  it("applies preset to AnalyzerUrlState and resets page to 1", () => {
    const initial: AnalyzerUrlState = {
      ...DEFAULT_URL_STATE,
      page: 4,
      status: ["never"],
      div: ["Div. 1"],
      rmin: 2000,
    };

    const redPreset = getPresetById("unresolved-red")!;
    const updated = applyPresetToUrlState(initial, redPreset);

    expect(updated.page).toBe(1);
    expect(updated.status).toEqual(["attempted"]);
    expect(updated.div).toEqual([]);
    expect(updated.rmin).toBeNull();

    const hardPreset = getPresetById("hard-unsolved-1800")!;
    const updatedHard = applyPresetToUrlState(initial, hardPreset);
    expect(updatedHard.rmin).toBe(1800);
    expect(updatedHard.status).toEqual(["attempted", "never"]);
  });

  it("detects whether current filters match a preset", () => {
    const redPreset = getPresetById("unresolved-red")!;
    expect(presetMatchesFilters(redPreset, { status: ["attempted"] })).toBe(true);
    expect(presetMatchesFilters(redPreset, { status: ["never"] })).toBe(false);
    expect(presetMatchesFilters(redPreset, { status: ["attempted"], ratingMin: 1500 })).toBe(false);
  });
});
