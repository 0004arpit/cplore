import type { NextConfig } from "next";
import { PERMISSIONS_POLICY, HSTS_VALUE } from "./lib/security-headers";

/**
 * Security headers for EVERY route, pages and /api/* alike. The CSP (nonce) and
 * the page-level copies of these headers are set in middleware.ts, whose matcher skips /api.
 */
const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Permissions-Policy",
            value: PERMISSIONS_POLICY,
          },
        ],
      },
      {
        // HSTS only over HTTPS (Vercel sets x-forwarded-proto: https); never on plain-HTTP
        // local runs, where it would pin localhost to HTTPS in the browser.
        source: "/(.*)",
        has: [{ type: "header", key: "x-forwarded-proto", value: "https" }],
        headers: [
          {
            key: "Strict-Transport-Security",
            value: HSTS_VALUE,
          },
        ],
      },
    ];
  },
};

export default nextConfig;
