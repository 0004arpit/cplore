import { z } from "zod";

export const problemStatusEnum = z.enum(["todo", "done", "skipped"]);
export type ProblemNoteStatus = z.infer<typeof problemStatusEnum>;

/**
 * Canonical problem id, e.g. "cf:1850:C1" (platform:contest:index).
 * Bounded length + format: an unbounded id let one account store
 * arbitrarily large keys. Platform-neutral on purpose.
 */
export const PROBLEM_ID_REGEX = /^[a-z]{1,16}:[A-Za-z0-9_-]{1,24}:[A-Za-z0-9]{1,8}$/;

export const problemNoteSchema = z.object({
  problem_id: z
    .string()
    .min(1, "Problem ID is required")
    .max(64, "Problem ID must be at most 64 characters")
    .regex(PROBLEM_ID_REGEX, "Invalid problem ID format"),
  status: problemStatusEnum.nullable().optional(),
  note: z
    .string()
    .max(4000, "Note must be 4000 characters or fewer")
    .nullable()
    .optional(),
});
export type ProblemNoteInput = z.infer<typeof problemNoteSchema>;

export const filterPresetSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name must be at least 1 character")
    .max(60, "Name must be at most 60 characters"),
  filters: z.record(z.string(), z.unknown()).refine(
    (obj) => {
      const text = JSON.stringify(obj);
      return new TextEncoder().encode(text).length <= 8000;
    },
    { message: "Filters JSON must not exceed 8000 bytes" }
  ),
});
export type FilterPresetInput = z.infer<typeof filterPresetSchema>;

export const VALID_DIVISIONS = [
  "div1",
  "div1_2",
  "div2",
  "div3",
  "div4",
  "edu",
  "global",
  "codeton",
  "kotlin",
  "april_fools",
  "other",
] as const;

let supportedTimeZones: Set<string> | null = null;

function getSupportedTimeZones(): Set<string> | null {
  if (supportedTimeZones) return supportedTimeZones;
  if (typeof Intl.supportedValuesOf !== "function") return null;
  supportedTimeZones = new Set(Intl.supportedValuesOf("timeZone"));
  return supportedTimeZones;
}

/**
 * Only real IANA zone names. Offset strings such as "+05:30" or "UTC+5" are rejected:
 * JS reads "+05:30" as UTC+05:30 while Postgres reads it as a POSIX zone with the sign
 * inverted, so the two sides would disagree about "today". Aliases are accepted through
 * their ICU canonical name (e.g. "Asia/Kolkata" -> "Asia/Calcutta"; "UTC" is not in
 * Intl.supportedValuesOf, so it is allowed explicitly). Migration 0013 applies the matching
 * rule in Postgres (pg_timezone_names).
 */
export function isIanaTimeZone(tz: string): boolean {
  if (/^[+-]/.test(tz) || /^(utc|gmt)\s*[+-]/i.test(tz)) return false;
  let resolved: string;
  try {
    resolved = new Intl.DateTimeFormat("en-US", { timeZone: tz }).resolvedOptions().timeZone;
  } catch {
    return false;
  }
  if (resolved === "UTC") return true;
  const supported = getSupportedTimeZones();
  return supported ? supported.has(resolved) : true;
}

export const profileUpdateSchema = z.object({
  display_name: z
    .string()
    .trim()
    .max(80, "Display name must be at most 80 characters")
    .optional(),
  timezone: z
    .string()
    .min(1, "Timezone is required")
    .max(64, "Timezone must be at most 64 characters")
    .refine(isIanaTimeZone, { message: "Invalid IANA timezone" })
    .optional(),
  alerts_enabled: z.boolean().optional(),
  alert_hour: z.number().int().min(0).max(23).optional(),
  alert_one_hour_before: z.boolean().optional(),
  alert_divisions: z.array(z.enum(VALID_DIVISIONS)).optional(),
  is_public: z.boolean().optional(),
});
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
