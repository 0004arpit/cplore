import { z } from "zod";

export const sheetFilterSchema = z.object({
  rating_min: z.number().int().min(800).max(3500).optional(),
  rating_max: z.number().int().min(800).max(3500).optional(),
  max_age_years: z.number().int().min(1).max(30).optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
  tag_mode: z.enum(["any", "all"]).optional(),
  solved_min: z.number().int().min(0).optional(),
  solved_max: z.number().int().min(0).optional(),
});
export type SheetFilterInput = z.infer<typeof sheetFilterSchema>;

export const sheetCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name must be at least 1 character")
    .max(80, "Name must be at most 80 characters"),
  problems_per_day: z
    .number()
    .int()
    .min(1, "Problems per day must be between 1 and 30")
    .max(30, "Problems per day must be between 1 and 30")
    .default(10),
  filters: sheetFilterSchema.refine(
    (obj) => {
      const text = JSON.stringify(obj);
      return new TextEncoder().encode(text).length <= 8000;
    },
    { message: "Filters JSON must not exceed 8000 bytes" }
  ),
  paused: z.boolean().optional().default(false),
  archived: z.boolean().optional().default(false),
});
export type SheetCreateInput = z.infer<typeof sheetCreateSchema>;

export const sheetUpdateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name must be at least 1 character")
    .max(80, "Name must be at most 80 characters")
    .optional(),
  problems_per_day: z
    .number()
    .int()
    .min(1, "Problems per day must be between 1 and 30")
    .max(30, "Problems per day must be between 1 and 30")
    .optional(),
  filters: sheetFilterSchema
    .refine(
      (obj) => {
        const text = JSON.stringify(obj);
        return new TextEncoder().encode(text).length <= 8000;
      },
      { message: "Filters JSON must not exceed 8000 bytes" }
    )
    .optional(),
  paused: z.boolean().optional(),
  archived: z.boolean().optional(),
});
export type SheetUpdateInput = z.infer<typeof sheetUpdateSchema>;

export const itemNoteSchema = z.object({
  note: z
    .string()
    .max(2000, "Note must not exceed 2000 characters")
    .nullable()
    .optional(),
});
export type ItemNoteInput = z.infer<typeof itemNoteSchema>;

export const swapItemSchema = z.object({
  // A positive safe integer, as a number or a plain decimal string ("12abc", "0",
  // "1e3" and leading zeros are rejected).
  itemId: z.union([
    z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    z.string().regex(/^[1-9][0-9]{0,15}$/),
  ]),
});
export type SwapItemInput = z.infer<typeof swapItemSchema>;


/**
 * sheets.filters is writable through direct PostgREST (column grant in 0005), which
 * skips the zod checks above. Every server read re-validates it; anything malformed is
 * treated as "no filters" instead of crashing /daily, /swap or the sheet pages.
 */
export function parseStoredSheetFilters(raw: unknown): SheetFilterInput {
  const parsed = sheetFilterSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : {};
}

/** Returns the sheet row with its filters replaced by the re-validated value. */
export function withValidatedFilters<T extends { filters?: unknown }>(
  sheet: T
): T & { filters: SheetFilterInput } {
  return { ...sheet, filters: parseStoredSheetFilters(sheet.filters) };
}

/**
 * Body of POST /api/sheets/pool. A missing or null body means "no filters"; the
 * optional sheetId must be a positive integer and is ownership-checked before use.
 */
export const poolRequestSchema = z.object({
  filters: sheetFilterSchema.optional(),
  sheetId: z.number().int().positive().optional(),
});
export type PoolRequestInput = z.infer<typeof poolRequestSchema>;

export function parsePoolRequest(rawBody: unknown) {
  return poolRequestSchema.safeParse(rawBody ?? {});
}
