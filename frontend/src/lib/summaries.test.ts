import { describe, expect, it } from "vitest";
import type { QuestionSummary } from "@/types/api";
import { summaryText } from "./summaries";

const summary = (extra: Partial<QuestionSummary>): QuestionSummary => ({
  recorded_days: 3,
  most_common: [],
  average: null,
  lowest: null,
  highest: null,
  ...extra,
});

describe("summaryText", () => {
  it("does not turn missing records into zero", () => {
    expect(summaryText({ summary: summary({ recorded_days: 0 }), unit: "glasses" })).toBe("Nothing recorded");
    expect(summaryText({ summary: summary({ average: 0 }), unit: "glasses" })).toBe("Average 0 glasses");
  });

  it("shows ties, and gives up when there is no clear answer", () => {
    const tie = (...labels: string[]) => summary({ most_common: labels.map((label) => ({ label, days: 1 })) });
    expect(summaryText({ summary: tie("Steady."), unit: null })).toBe("Mostly: Steady");
    expect(summaryText({ summary: tie("A", "B"), unit: null })).toBe("Mostly: A / B");
    expect(summaryText({ summary: tie("A", "B", "C"), unit: null })).toBe("Answers varied");
  });
});
