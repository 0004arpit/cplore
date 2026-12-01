import { describe, it, expect } from "vitest";
import {
  mapSheetActionError,
  SheetsRefreshRateLimitedError,
  LinkedHandleNotFoundError,
  SheetActionError,
  LINKED_HANDLE_NOT_FOUND_MESSAGE,
  CODEFORCES_UNAVAILABLE_MESSAGE,
} from "../lib/sheets/errors";
import { CodeforcesUnavailableError } from "../lib/providers/codeforces/client";

describe("mapSheetActionError", () => {
  it("maps a missing linked handle to 422 with the re-link message, for every action", () => {
    for (const action of ["daily", "swap", "verify"] as const) {
      const mapped = mapSheetActionError(new LinkedHandleNotFoundError(), action);
      expect(mapped?.status).toBe(422);
      expect(mapped?.body.error).toBe(LINKED_HANDLE_NOT_FOUND_MESSAGE);
    }
  });

  it("maps CodeforcesUnavailableError to 503 on swap as on daily and verify", () => {
    for (const action of ["daily", "swap", "verify"] as const) {
      const mapped = mapSheetActionError(new CodeforcesUnavailableError(), action);
      expect(mapped).toEqual({ status: 503, body: { error: CODEFORCES_UNAVAILABLE_MESSAGE } });
    }
  });

  it("maps the per-user refresh budget to 429 with a positive Retry-After", () => {
    const mapped = mapSheetActionError(new SheetsRefreshRateLimitedError(), "verify");
    expect(mapped?.status).toBe(429);
    expect(mapped?.headers?.["Retry-After"]).toBe("60");
  });

  it("passes SheetActionError status and message through", () => {
    const mapped = mapSheetActionError(new SheetActionError(404, "No active daily set found."), "verify");
    expect(mapped).toEqual({ status: 404, body: { error: "No active daily set found." } });
  });

  it("maps the swap_item SQL guards (P0001) to 400", () => {
    const notSwappable = { code: "P0001", message: "item not swappable" };
    const notToday = { code: "P0001", message: "swap only allowed on today's set" };
    expect(mapSheetActionError(notSwappable, "swap")?.status).toBe(400);
    expect(mapSheetActionError(notToday, "swap")?.status).toBe(400);
  });

  it("maps the swaps_used CHECK violation (23514) to 400", () => {
    expect(mapSheetActionError({ code: "23514", message: "violates check" }, "swap")?.status).toBe(400);
  });

  it("maps a concurrent-swap unique violation (23505) to 409 retry", () => {
    const mapped = mapSheetActionError({ code: "23505", message: "duplicate key" }, "swap");
    expect(mapped?.status).toBe(409);
    expect(mapped?.body.error).toMatch(/retry/i);
  });

  it("does not map unknown P0001 messages or Postgres codes outside swap", () => {
    expect(mapSheetActionError({ code: "P0001", message: "something else" }, "swap")).toBeNull();
    expect(mapSheetActionError({ code: "23505", message: "duplicate key" }, "daily")).toBeNull();
    expect(mapSheetActionError({ code: "23514", message: "check" }, "verify")).toBeNull();
  });

  it("returns null for unexpected errors so the route answers a generic 500", () => {
    expect(mapSheetActionError(new Error("boom"), "daily")).toBeNull();
    expect(mapSheetActionError("boom", "swap")).toBeNull();
    expect(mapSheetActionError(null, "verify")).toBeNull();
  });
});
