/**
 * Server-side feature flags. Each read goes to process.env so a flag can be flipped in the
 * Vercel environment (plus a redeploy) and is honoured by every route the same way.
 */

/**
 * Codeforces code sits behind PLATFORM_CODEFORCES. Default on; only the
 * exact value "off" (any case, surrounding spaces ignored) turns the integration off, which
 * stops every outbound Codeforces call and makes Codeforces-backed routes answer 503.
 */
export function isCodeforcesEnabled(): boolean {
  return (process.env.PLATFORM_CODEFORCES ?? "on").trim().toLowerCase() !== "off";
}

export function isSheetsEnabled(): boolean {
  return process.env.FEATURE_SHEETS === "true";
}

export function isSocialEnabled(): boolean {
  return process.env.FEATURE_SOCIAL === "true";
}

export const FLAGS = {
  get PLATFORM_CODEFORCES(): boolean {
    return isCodeforcesEnabled();
  },
  get FEATURE_SHEETS(): boolean {
    return isSheetsEnabled();
  },
  get FEATURE_SOCIAL(): boolean {
    return isSocialEnabled();
  },
};
