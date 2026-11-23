import { Division } from "../types";

export const DIVISION_ORDER: Division[] = [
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

/**
 * Pure division parser converting contest names to canonical Division.
 * Exact value list: div1, div1_2, div2, div3, div4, edu, global, codeton, kotlin, april_fools, other.
 * Unknown or unclassified contest names return 'other'.
 */
export function parseDivision(contestName: string): Division {
  const lower = contestName.toLowerCase();

  // Named special contest series take precedence over rating annotations
  if (lower.includes("educational")) {
    return "edu";
  }

  if (lower.includes("global round")) {
    return "global";
  }

  if (lower.includes("codeton")) {
    return "codeton";
  }

  if (lower.includes("kotlin heroes")) {
    return "kotlin";
  }

  if (lower.includes("april fools")) {
    return "april_fools";
  }

  // Div 1 + Div 2 rounds
  if (
    lower.includes("div. 1 + div. 2") ||
    lower.includes("div.1 + div.2") ||
    lower.includes("div. 1 + 2") ||
    lower.includes("div.1 + 2") ||
    lower.includes("div. 1+2") ||
    lower.includes("div.1+2")
  ) {
    return "div1_2";
  }

  // Div 1
  if (
    lower.includes("div. 1") ||
    lower.includes("div.1") ||
    lower.includes("division 1")
  ) {
    return "div1";
  }

  // Div 2
  if (
    lower.includes("div. 2") ||
    lower.includes("div.2") ||
    lower.includes("division 2")
  ) {
    return "div2";
  }

  // Div 3
  if (
    lower.includes("div. 3") ||
    lower.includes("div.3") ||
    lower.includes("division 3")
  ) {
    return "div3";
  }

  // Div 4
  if (
    lower.includes("div. 4") ||
    lower.includes("div.4") ||
    lower.includes("division 4")
  ) {
    return "div4";
  }

  return "other";
}
