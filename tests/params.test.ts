import { describe, it, expect } from "vitest";
import { parsePositiveIntParam } from "../lib/params";
import { swapItemSchema } from "../lib/sheets/schemas";

describe("strict positive-integer route params", () => {
  it("accepts plain positive integers", () => {
    expect(parsePositiveIntParam("1")).toBe(1);
    expect(parsePositiveIntParam("12")).toBe(12);
    expect(parsePositiveIntParam("9007199254740991")).toBe(9007199254740991);
  });

  it("rejects what parseInt would have accepted or mangled", () => {
    for (const raw of ["12abc", "1e3", " 12", "12 ", "+12", "-1", "0", "012", "1.5", "0x10", "", "9007199254740993"]) {
      expect(parsePositiveIntParam(raw)).toBeNull();
    }
    expect(parsePositiveIntParam(undefined)).toBeNull();
    expect(parsePositiveIntParam(12)).toBeNull();
  });

  it("swapItemSchema itemId is a positive safe integer (number or plain string)", () => {
    expect(swapItemSchema.safeParse({ itemId: 5 }).success).toBe(true);
    expect(swapItemSchema.safeParse({ itemId: "5" }).success).toBe(true);
    for (const itemId of [0, -1, 1.5, "0", "05", "12abc", "1e3", Number.MAX_SAFE_INTEGER + 2]) {
      expect(swapItemSchema.safeParse({ itemId }).success).toBe(false);
    }
  });
});
