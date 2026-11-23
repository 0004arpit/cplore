import { AnalyzerFilters } from "./filter";
import { AnalyzerUrlState } from "./url-state";

export interface FilterPreset {
  id: string;
  name: string;
  description: string;
  filters: Partial<AnalyzerFilters>;
}

export const BUILTIN_PRESETS: FilterPreset[] = [
  {
    id: "unresolved-red",
    name: "Unresolved (Red)",
    description: "Problems attempted but not yet solved",
    filters: {
      status: ["attempted"],
    },
  },
  {
    id: "never-attempted",
    name: "Never Attempted",
    description: "Problems from attended contests never touched",
    filters: {
      status: ["never"],
    },
  },
  {
    id: "div2-practice",
    name: "Div. 2 Practice",
    description: "All Div. 2 contest problems",
    filters: {
      divisions: ["Div. 2"],
    },
  },
  {
    id: "recent-upsolves",
    name: "Recent Upsolves",
    description: "Problems solved after contest end",
    filters: {
      status: ["upsolved"],
    },
  },
  {
    id: "hard-unsolved-1800",
    name: "Hard Unsolved (1800+)",
    description: "Unsolved problems rated 1800 or above",
    filters: {
      ratingMin: 1800,
      status: ["attempted", "never"],
    },
  },
];

export function getPresetById(id: string): FilterPreset | undefined {
  return BUILTIN_PRESETS.find((p) => p.id === id);
}

export function applyPresetToUrlState(
  currentState: AnalyzerUrlState,
  preset: FilterPreset
): AnalyzerUrlState {
  return {
    ...currentState,
    page: 1,
    status: preset.filters.status ? [...preset.filters.status] : [],
    div: preset.filters.divisions ? [...preset.filters.divisions] : [],
    rmin: preset.filters.ratingMin !== undefined ? preset.filters.ratingMin : null,
    rmax: preset.filters.ratingMax !== undefined ? preset.filters.ratingMax : null,
    tags: preset.filters.tags ? [...preset.filters.tags] : [],
    tagMode: preset.filters.tagMode ?? "or",
    exTags: preset.filters.exTags ? [...preset.filters.exTags] : [],
    from: preset.filters.from ?? null,
    to: preset.filters.to ?? null,
    hide: preset.filters.hideSolved ?? false,
  };
}

export function presetMatchesFilters(preset: FilterPreset, filters: AnalyzerFilters): boolean {
  if (preset.filters.status) {
    if (!filters.status || filters.status.length !== preset.filters.status.length) return false;
    if (!preset.filters.status.every((s) => filters.status?.includes(s))) return false;
  } else if (filters.status && filters.status.length > 0) {
    return false;
  }

  if (preset.filters.divisions) {
    if (!filters.divisions || filters.divisions.length !== preset.filters.divisions.length) return false;
    if (!preset.filters.divisions.every((d) => filters.divisions?.includes(d))) return false;
  } else if (filters.divisions && filters.divisions.length > 0) {
    return false;
  }

  if (preset.filters.ratingMin !== undefined) {
    if (filters.ratingMin !== preset.filters.ratingMin) return false;
  } else if (filters.ratingMin !== null && filters.ratingMin !== undefined) {
    return false;
  }

  return true;
}
