import { z } from "zod";
import { Division } from "../providers/types";
import { DIVISION_ORDER } from "../providers/codeforces/division";

const DivisionEnum = z.enum([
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
]);

/**
 * Validates and parses the ?types query parameter for the /api/ics/all.ics feed.
 * Returns Division array or validation error string.
 */
export function parseTypesParam(
  typesParam: string | null
): { success: true; divisions?: Division[] } | { success: false; error: string } {
  if (!typesParam || typesParam.trim() === "") {
    return { success: true };
  }

  const rawKeys = typesParam
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);

  if (rawKeys.length === 0) {
    return { success: true };
  }

  const validDivisions: Division[] = [];
  for (const key of rawKeys) {
    const parseResult = DivisionEnum.safeParse(key);
    if (!parseResult.success) {
      return {
        success: false,
        error: `Invalid division type '${key}' in ?types parameter. Allowed values: ${DIVISION_ORDER.join(", ")}`,
      };
    }
    validDivisions.push(parseResult.data);
  }

  return { success: true, divisions: validDivisions };
}
