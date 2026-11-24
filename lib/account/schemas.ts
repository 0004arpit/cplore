import { z } from "zod";

export const problemStatusEnum = z.enum(["todo", "done", "skipped"]);
export type ProblemNoteStatus = z.infer<typeof problemStatusEnum>;

export const problemNoteSchema = z.object({
  problem_id: z.string().min(1, "Problem ID is required"),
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
    .refine(
      (tz) => {
        try {
          Intl.DateTimeFormat(undefined, { timeZone: tz });
          return true;
        } catch {
          return false;
        }
      },
      { message: "Invalid IANA timezone" }
    )
    .optional(),
  alerts_enabled: z.boolean().optional(),
  alert_hour: z.number().int().min(0).max(23).optional(),
  alert_one_hour_before: z.boolean().optional(),
  alert_divisions: z.array(z.enum(VALID_DIVISIONS)).optional(),
  is_public: z.boolean().optional(),
});
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
