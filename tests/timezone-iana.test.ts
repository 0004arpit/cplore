import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

const tables: Record<string, unknown> = {};
const touched: string[] = [];
vi.mock("@/lib/supabase/admin", () => ({
  getAdminClient: () => ({
    from: (table: string) => {
      touched.push(table);
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "is", "order", "limit"]) b[m] = () => b;
      b.single = async () => ({ data: tables[table] ?? null, error: null });
      b.maybeSingle = async () => ({ data: tables[table] ?? null, error: null });
      return b;
    },
  }),
}));

import { isIanaTimeZone, profileUpdateSchema } from "../lib/account/schemas";
import { swapItem } from "../lib/sheets/service";
import { getLocalDate } from "../lib/sheets/timezone";
import { getAdminClient } from "../lib/supabase/admin";

// The exact options offered by the Settings page (components/SettingsClient.tsx).
const SETTINGS_ZONES = [
  "UTC", "Asia/Kolkata", "America/New_York", "America/Los_Angeles", "America/Chicago",
  "Europe/London", "Europe/Paris", "Europe/Berlin", "Asia/Tokyo", "Asia/Shanghai",
  "Asia/Singapore", "Australia/Sydney",
];

describe("only IANA timezone names are accepted", () => {
  it("accepts every zone the Settings page offers (incl. UTC and Asia/Kolkata)", () => {
    for (const tz of SETTINGS_ZONES) {
      expect(isIanaTimeZone(tz), tz).toBe(true);
      expect(profileUpdateSchema.safeParse({ timezone: tz }).success, tz).toBe(true);
    }
  });

  it("accepts aliases through their canonical name", () => {
    expect(isIanaTimeZone("Asia/Calcutta")).toBe(true);
    expect(isIanaTimeZone("Etc/UTC")).toBe(true);
  });

  it("rejects offsets and POSIX-style strings that JS and Postgres read differently", () => {
    for (const tz of ["+05:30", "-03:00", "UTC+5", "utc-3", "GMT+1", "Etc/GMT+5", "Mars/Olympus_Mons", "InvalidTimezone"]) {
      expect(isIanaTimeZone(tz), tz).toBe(false);
      expect(profileUpdateSchema.safeParse({ timezone: tz }).success, tz).toBe(false);
    }
  });
});

describe("swapItem decides 'today' in the set's own timezone", () => {
  it("uses daily_sets.tz, not the (changed) profile timezone", async () => {
    const setTz = "Pacific/Kiritimati"; // UTC+14
    tables.sheets = { id: 1, user_id: "u", filters: {} };
    tables.daily_sets = { id: 9, sheet_id: 1, set_date: getLocalDate(new Date(), setTz), tz: setTz, swaps_used: 0 };
    tables.profiles = { timezone: "Pacific/Pago_Pago" }; // UTC-11: always a different date
    tables.daily_set_items = null;

    // Passing the date check means the next step (item lookup) is reached.
    await expect(swapItem(getAdminClient(), 1, "u", 5)).rejects.toThrow(/Item not found/);
    expect(touched).not.toContain("profiles");
  });
});
