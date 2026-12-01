/**
 * Safe Auth Error Message Allowlist.
 * Strictly maps known authentication error codes to static user-friendly messages.
 * Prevents text injection and phishing via unvalidated ?error=... parameters.
 */

const KNOWN_AUTH_ERRORS: Record<string, string> = {
  access_denied:
    "Google sign-in was cancelled or access was denied. If testing, please ensure your email is added to the Google OAuth consent test users.",
  auth_exchange_failed:
    "Could not complete sign-in. Your session code may have expired. Please try again.",
  missing_code:
    "Sign-in could not be completed because no authorization code was received.",
  auth_error: "Authentication service error. Please try again shortly.",
  auth_callback_error:
    "An unexpected error occurred during sign-in. Please try again.",
  auth_required: "Please sign in to access this feature.",
};

export const GENERIC_FALLBACK_ERROR = "Authentication error occurred. Please try again.";

/**
 * Returns a safe, static user-friendly error message for a given error code.
 * For unknown or arbitrary inputs, returns a generic fallback with zero input reflection.
 */
export function getSafeAuthErrorMessage(
  code: string | null | undefined
): string | null {
  if (!code || typeof code !== "string" || !code.trim()) {
    return null;
  }
  const cleanCode = code.trim();
  return KNOWN_AUTH_ERRORS[cleanCode] || GENERIC_FALLBACK_ERROR;
}
