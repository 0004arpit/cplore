export const FLAGS = {
  PLATFORM_CODEFORCES: process.env.PLATFORM_CODEFORCES !== "off",
  FEATURE_SHEETS: process.env.FEATURE_SHEETS === "true",
  FEATURE_SOCIAL: process.env.FEATURE_SOCIAL === "true",
} as const;

export function isSheetsEnabled(): boolean {
  return process.env.FEATURE_SHEETS === "true";
}

export function isSocialEnabled(): boolean {
  return process.env.FEATURE_SOCIAL === "true";
}
