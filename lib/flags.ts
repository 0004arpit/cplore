export const FLAGS = {
  PLATFORM_CODEFORCES: process.env.PLATFORM_CODEFORCES !== "off",
  FEATURE_SHEETS: process.env.FEATURE_SHEETS === "true",
} as const;

export function isSheetsEnabled(): boolean {
  return process.env.FEATURE_SHEETS === "true";
}


