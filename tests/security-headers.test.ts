import { describe, it, expect } from "vitest";
import nextConfig from "../next.config";
import { PERMISSIONS_POLICY, HSTS_VALUE } from "../lib/security-headers";

describe("security headers on every route, including /api", () => {
  it("sets Permissions-Policy for all paths", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((r) => r.source === "/(.*)" && !r.has);
    expect(all?.headers).toContainEqual({ key: "Permissions-Policy", value: PERMISSIONS_POLICY });
    expect(PERMISSIONS_POLICY).not.toMatch(/interest-cohort/);
  });

  it("sets HSTS only when the request arrived over HTTPS", async () => {
    const rules = await nextConfig.headers!();
    const hsts = rules.find((r) => r.headers.some((h) => h.key === "Strict-Transport-Security"));
    expect(hsts?.source).toBe("/(.*)");
    expect(hsts?.has).toEqual([{ type: "header", key: "x-forwarded-proto", value: "https" }]);
    expect(hsts?.headers).toEqual([{ key: "Strict-Transport-Security", value: HSTS_VALUE }]);
  });
});
