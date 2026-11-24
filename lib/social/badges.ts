/**
 * Pure Badge Milestone Engine.
 *
 * Badges: 7 / 30 / 100 / 365 day streaks.
 * Evaluates milestones against user longestStreak and diffs new badges.
 */

export type BadgeKind = "streak_7" | "streak_30" | "streak_100" | "streak_365";

export interface BadgeDefinition {
  kind: BadgeKind;
  threshold: number;
  label: string;
  description: string;
  icon: string;
}

export const BADGE_DEFINITIONS: Record<BadgeKind, BadgeDefinition> = {
  streak_7: {
    kind: "streak_7",
    threshold: 7,
    label: "7-Day Streak",
    description: "Practiced consistently for 7 consecutive days.",
    icon: "🌱",
  },
  streak_30: {
    kind: "streak_30",
    threshold: 30,
    label: "30-Day Streak",
    description: "Completed daily practice sets for 30 consecutive days.",
    icon: "🔥",
  },
  streak_100: {
    kind: "streak_100",
    threshold: 100,
    label: "100-Day Streak",
    description: "Century of dedication: 100 consecutive days of verified practice.",
    icon: "⚡",
  },
  streak_365: {
    kind: "streak_365",
    threshold: 365,
    label: "365-Day Streak",
    description: "One full year of continuous problem solving.",
    icon: "👑",
  },
};

export const BADGE_ORDER: BadgeKind[] = ["streak_7", "streak_30", "streak_100", "streak_365"];

export interface EarnedBadge {
  kind: BadgeKind;
  earnedAt?: string;
  label: string;
  description: string;
  icon: string;
  threshold: number;
}

/**
 * Computes all milestone badges earned for a given longest streak length.
 */
export function computeEarnedBadges(longestStreak: number): EarnedBadge[] {
  const result: EarnedBadge[] = [];
  for (const kind of BADGE_ORDER) {
    const def = BADGE_DEFINITIONS[kind];
    if (longestStreak >= def.threshold) {
      result.push({
        kind: def.kind,
        label: def.label,
        description: def.description,
        icon: def.icon,
        threshold: def.threshold,
      });
    }
  }
  return result;
}

/**
 * Returns only newly earned badge kinds that are not already present in existing badges.
 */
export function diffNewBadges(
  computed: EarnedBadge[],
  existing: Array<{ kind: string }>
): BadgeKind[] {
  const existingSet = new Set(existing.map((b) => b.kind));
  return computed
    .filter((b) => !existingSet.has(b.kind))
    .map((b) => b.kind);
}
