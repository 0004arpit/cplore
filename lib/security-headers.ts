/**
 * Shared security header values, used by next.config.ts (all routes, incl. /api)
 * and middleware.ts (pages). Kept dependency-free so next.config.ts can import it.
 */
export const PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=(), usb=()";
export const HSTS_VALUE = "max-age=63072000; includeSubDomains; preload";
