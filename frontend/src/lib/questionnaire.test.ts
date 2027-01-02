import { describe, expect, it } from "vitest";
import type { Question } from "@/types/api";
import { answerLabel, applyAnswer, missingRequired, visibleQuestions } from "./questionnaire";

function question(key: string, extra: Partial<Question> = {}): Question {
  return {
    key,
    section_key: "mobility",
    question_text: key,
    short_title: key,
    help_text: null,
    input_type: "single_choice",
    options: [{ value: "a", label: "Answer A.", short_label: null, hint: null, rank: 1 }],
    min_value: null,
    max_value: null,
    unit: null,
    is_required: true,
    show_when: null,
    show_in_trends: true,
    review_status: "agreed",
    ...extra,
  };
}

const questions = [
  question("walk"),
  question("balance", { show_when: { question: "walk", in: ["short"], min: null } }),
  question("stick", { is_required: false, show_when: { question: "balance", in: ["stick"], min: null } }),
  question("wakings", { input_type: "number", unit: "times" }),
  question("reason", { is_required: false, show_when: { question: "wakings", in: null, min: 1 } }),
];
const keys = (list: Question[]) => list.map((q) => q.key);

describe("questionnaire", () => {
  it("shows follow-up questions only when they apply", () => {
    expect(keys(visibleQuestions(questions, {}))).toEqual(["walk", "wakings"]);
    expect(keys(visibleQuestions(questions, { walk: "short", wakings: 0 }))).toEqual(["walk", "balance", "wakings"]);
    expect(keys(visibleQuestions(questions, { wakings: 1 }))).toContain("reason");
  });

  it("does not let a hidden question reveal another", () => {
    expect(keys(visibleQuestions(questions, { walk: "none", balance: "stick" }))).not.toContain("stick");
  });

  it("drops answers that no longer apply", () => {
    const before = { walk: "short", balance: "stick", stick: "a", wakings: 2 };
    expect(applyAnswer(questions, before, "walk", "none")).toEqual({ walk: "none", wakings: 2 });
  });

  it("clears an answer, and keeps zero as an answer", () => {
    expect(applyAnswer(questions, { walk: "none", wakings: 2 }, "wakings", null)).toEqual({ walk: "none" });
    expect(missingRequired(questions, { walk: "none", wakings: 0 })).toEqual([]);
    expect(keys(missingRequired(questions, { walk: "none" }))).toEqual(["wakings"]);
  });

  it("labels answers", () => {
    expect(answerLabel(questions[0], "a")).toBe("Answer A.");
    expect(answerLabel(questions[3], 0)).toBe("0 times");
    expect(answerLabel(questions[3], 1)).toBe("1 time");
  });
});
