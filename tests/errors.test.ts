import { describe, it, expect, vi } from "vitest";
import {
  CodeforcesUnavailableError,
  CodeforcesUserNotFoundError,
  classifyApiError,
  logServerError,
} from "../lib/providers/codeforces/client";

describe("classifyApiError pure error classifier (Task 3 / Spec )", () => {
  it("classifies CodeforcesUnavailableError as 503 codeforces_unavailable", () => {
    const err = new CodeforcesUnavailableError("Network timeout to codeforces.com");
    const result = classifyApiError(err);
    expect(result.status).toBe(503);
    expect(result.body).toEqual({
      error: "codeforces_unavailable",
      message: "Codeforces is not responding.",
    });
  });

  it("classifies 50s deadline AbortError as 503 codeforces_unavailable", () => {
    const domAbort = new DOMException("The operation was aborted.", "AbortError");
    expect(classifyApiError(domAbort)).toEqual({
      status: 503,
      body: {
        error: "codeforces_unavailable",
        message: "Codeforces is not responding.",
      },
    });

    const standardAbort = new Error("AbortError");
    standardAbort.name = "AbortError";
    expect(classifyApiError(standardAbort)).toEqual({
      status: 503,
      body: {
        error: "codeforces_unavailable",
        message: "Codeforces is not responding.",
      },
    });
  });

  it("classifies CodeforcesUserNotFoundError as 404 not_found", () => {
    const err = new CodeforcesUserNotFoundError("User with handle foo not found");
    const result = classifyApiError(err);
    expect(result.status).toBe(404);
    expect(result.body).toEqual({
      error: "not_found",
      message: "Codeforces user not found.",
    });
  });

  it("classifies missing environment variables as 500 server_error", () => {
    const err = new Error("Missing Supabase credentials (NEXT_PUBLIC_SUPABASE_URL)");
    const result = classifyApiError(err);
    expect(result.status).toBe(500);
    expect(result.body).toEqual({
      error: "server_error",
      message: "Something went wrong.",
    });
  });

  it("classifies Supabase database connection errors as 500 server_error", () => {
    const err = new Error("Database error loading contests: connection terminated unexpectedly");
    const result = classifyApiError(err);
    expect(result.status).toBe(500);
    expect(result.body).toEqual({
      error: "server_error",
      message: "Something went wrong.",
    });
  });

  it("classifies unknown/non-Error objects or strings as 500 server_error", () => {
    expect(classifyApiError("unexpected failure string")).toEqual({
      status: 500,
      body: {
        error: "server_error",
        message: "Something went wrong.",
      },
    });

    expect(classifyApiError({ status: "FAILED" })).toEqual({
      status: 500,
      body: {
        error: "server_error",
        message: "Something went wrong.",
      },
    });
  });

  it("logServerError logs error name and message without throwing", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    logServerError(new Error("Database connection timed out"));
    expect(consoleSpy).toHaveBeenCalledWith(
      "[Server Error] Error: Database connection timed out"
    );
    consoleSpy.mockRestore();
  });
});

