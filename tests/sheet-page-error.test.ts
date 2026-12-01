import { describe, it, expect } from "vitest";
import {
  describeSheetPageError,
  LinkedHandleNotFoundError,
  SheetActionError,
  SheetsRefreshRateLimitedError,
  LINKED_HANDLE_NOT_FOUND_MESSAGE,
} from "../lib/sheets/errors";
import {
  CodeforcesUnavailableError,
  CodeforcesDisabledError,
  CODEFORCES_DISABLED_MESSAGE,
} from "../lib/providers/codeforces/client";

describe("the sheet page shows an explicit error instead of an old or fake set", () => {
  it("Codeforces down -> 'Codeforces Unavailable'", () => {
    const v = describeSheetPageError(new CodeforcesUnavailableError());
    expect(v).toMatchObject({ title: "Codeforces Unavailable", settingsLink: false });
  });

  it("kill-switch off -> the disabled message", () => {
    const v = describeSheetPageError(new CodeforcesDisabledError());
    expect(v).toMatchObject({ title: "Codeforces Unavailable", message: CODEFORCES_DISABLED_MESSAGE });
  });

  it("missing linked handle -> re-link message with a Settings link", () => {
    expect(describeSheetPageError(new LinkedHandleNotFoundError())).toEqual({
      title: "Linked Handle Not Found",
      message: LINKED_HANDLE_NOT_FOUND_MESSAGE,
      settingsLink: true,
    });
  });

  it("refresh budget exhausted -> rate limited", () => {
    expect(describeSheetPageError(new SheetsRefreshRateLimitedError())).toMatchObject({ title: "Rate Limited" });
  });

  it("sheet missing or foreign -> not_found", () => {
    expect(describeSheetPageError(new SheetActionError(404, "Sheet not found or unauthorized"))).toBe("not_found");
  });

  it("anything else -> generic error card (never a silent fallback)", () => {
    expect(describeSheetPageError(new Error("rpc failed"))).toMatchObject({ title: "Something went wrong" });
  });
});
