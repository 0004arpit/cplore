/**
 * Handle validation regex per spec: ^[A-Za-z0-9_.-]{3,24}$
 */
export const HANDLE_REGEX = /^[A-Za-z0-9_.-]{3,24}$/;

export interface ParsedHandle {
  valid: boolean;
  raw: string;
  normalized: string; // lowercased for cache keys
  error?: string;
}

/**
 * Pure function to validate and normalize a Codeforces handle.
 */
export function parseHandle(input: string | null | undefined): ParsedHandle {
  if (!input || typeof input !== "string") {
    return {
      valid: false,
      raw: "",
      normalized: "",
      error: "Handle is required.",
    };
  }

  const trimmed = input.trim();
  if (trimmed.length < 3) {
    return {
      valid: false,
      raw: trimmed,
      normalized: trimmed.toLowerCase(),
      error: "Handle must be at least 3 characters long.",
    };
  }

  if (trimmed.length > 24) {
    return {
      valid: false,
      raw: trimmed,
      normalized: trimmed.toLowerCase(),
      error: "Handle cannot exceed 24 characters.",
    };
  }

  if (!HANDLE_REGEX.test(trimmed)) {
    return {
      valid: false,
      raw: trimmed,
      normalized: trimmed.toLowerCase(),
      error: "Handle contains invalid characters (allowed: alphanumeric, underscore, dot, hyphen).",
    };
  }

  return {
    valid: true,
    raw: trimmed,
    normalized: trimmed.toLowerCase(),
  };
}

