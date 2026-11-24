import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

/**
 * Pure test enforcing that every state-changing HTTP route (POST, PUT, DELETE, PATCH)
 * verifies the client's Origin/Referer header against CSRF attacks & B6.
 */
describe("CSRF Protection Static Coverage (B6 & )", () => {
  const EXEMPT_ROUTES = new Set([
    "app/api/telegram/route.ts", // Webhook authenticated via X-Telegram-Bot-Api-Secret-Token
    "app/api/cron/tick/route.ts", // Automated Cron authenticated via Bearer CRON_SECRET
    "app/api/cron/sync-problems/route.ts", // Automated Cron authenticated via Bearer CRON_SECRET
    "app/auth/callback/route.ts", // OAuth callback redirect
    "app/auth/login/route.ts", // OAuth initiation
    "app/auth/signout/route.ts", // Server redirect
  ]);

  function findRoutes(dir: string, baseDir: string = dir): string[] {
    const results: string[] = [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...findRoutes(fullPath, baseDir));
      } else if (entry.name === "route.ts") {
        results.push(path.relative(process.cwd(), fullPath));
      }
    }

    return results;
  }

  it("ensures all state-changing API routes enforce verifyCsrfOrigin or are explicitly exempted", () => {
    const appDir = path.join(process.cwd(), "app");
    const routes = findRoutes(appDir);
    const STATE_CHANGING_METHODS = ["POST", "PUT", "DELETE", "PATCH"];

    expect(routes.length).toBeGreaterThanOrEqual(15);

    const unprotected: string[] = [];

    for (const routePath of routes) {
      if (EXEMPT_ROUTES.has(routePath)) {
        continue;
      }

      const content = fs.readFileSync(routePath, "utf-8");
      const hasStateChangingMethod = STATE_CHANGING_METHODS.some((m) =>
        new RegExp(`export\\s+(async\\s+)?function\\s+${m}\\b`).test(content)
      );

      if (hasStateChangingMethod) {
        const callsVerifyCsrf = content.includes("verifyCsrfOrigin");
        if (!callsVerifyCsrf) {
          unprotected.push(routePath);
        }
      }
    }

    expect(unprotected).toEqual([]);
  });
});
