import { describe, it, expect } from "vitest";
import { parseDivision, DIVISION_ORDER } from "../lib/providers/codeforces/division";
import { Division } from "../lib/providers/types";

describe("parseDivision pure logic", () => {
  it("has exact division order per spec", () => {
    const expected: Division[] = [
      "div1",
      "div1_2",
      "div2",
      "div3",
      "div4",
      "edu",
      "global",
      "codeton",
      "kotlin",
      "april_fools",
      "other",
    ];
    expect(DIVISION_ORDER).toEqual(expected);
  });

  it("parses combined Div. 1 + Div. 2 rounds correctly", () => {
    expect(parseDivision("Codeforces Round 900 (Div. 1 + Div. 2)")).toBe("div1_2");
    expect(parseDivision("Round 100 (Div.1 + Div.2)")).toBe("div1_2");
    expect(parseDivision("Round 200 (Div. 1+2)")).toBe("div1_2");
  });

  it("parses Div. 1 rounds", () => {
    expect(parseDivision("Codeforces Round 850 (Div. 1)")).toBe("div1");
    expect(parseDivision("Round 800 (Div.1 only)")).toBe("div1");
    expect(parseDivision("Division 1 Championship")).toBe("div1");
  });

  it("parses Div. 2 rounds", () => {
    expect(parseDivision("Codeforces Round 851 (Div. 2)")).toBe("div2");
    expect(parseDivision("Round 801 (Div.2)")).toBe("div2");
  });

  it("parses Div. 3 rounds", () => {
    expect(parseDivision("Codeforces Round 852 (Div. 3)")).toBe("div3");
    expect(parseDivision("Round 802 (Div.3)")).toBe("div3");
  });

  it("parses Div. 4 rounds", () => {
    expect(parseDivision("Codeforces Round 853 (Div. 4)")).toBe("div4");
    expect(parseDivision("Round 803 (Div.4)")).toBe("div4");
  });

  it("parses Educational Codeforces Rounds", () => {
    expect(parseDivision("Educational Codeforces Round 150 (Rated for Div. 2)")).toBe("edu");
    expect(parseDivision("Educational Codeforces Round 1")).toBe("edu");
  });

  it("parses Global Rounds", () => {
    expect(parseDivision("Codeforces Global Round 25")).toBe("global");
  });

  it("parses CodeTON Rounds", () => {
    expect(parseDivision("CodeTON Round 8 (Div. 1 + Div. 2, Rated, Prizes!)")).toBe("codeton");
  });

  it("parses Kotlin Heroes", () => {
    expect(parseDivision("Kotlin Heroes: Episode 10")).toBe("kotlin");
  });

  it("parses April Fools Day contests", () => {
    expect(parseDivision("April Fools Day Contest 2024")).toBe("april_fools");
  });

  it("classifies unknown or unrated team contests as other", () => {
    expect(parseDivision("ICPC World Finals 2023")).toBe("other");
    expect(parseDivision("2024-2025 Winter Contest")).toBe("other");
    expect(parseDivision("Random Championship Round")).toBe("other");
  });
});

