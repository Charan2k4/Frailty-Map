/**
 * Which questions to show, given the answers so far. Mirrors
 * backend/app/services/questionnaire.py, which has the final say when saving.
 */
import type { Answers, AnswerValue, Question } from "@/types/api";
import { singular } from "./summaries";

export function visibleQuestions(questions: Question[], answers: Answers): Question[] {
  const shown = new Set<string>();
  return questions.filter((question) => {
    const rule = question.show_when;
    if (rule) {
      const answer = answers[rule.question];
      if (!shown.has(rule.question) || answer === undefined) return false;
      const matches = rule.in
        ? rule.in.includes(String(answer))
        : rule.min !== null && typeof answer === "number" && answer >= rule.min;
      if (!matches) return false;
    }
    shown.add(question.key);
    return true;
  });
}

/** Sets or clears (null) one answer, and drops answers to questions that no longer apply. */
export function applyAnswer(questions: Question[], answers: Answers, key: string, value: AnswerValue | null): Answers {
  const next = { ...answers };
  if (value === null) delete next[key];
  else next[key] = value;
  const visible = new Set(visibleQuestions(questions, next).map((q) => q.key));
  return Object.fromEntries(Object.entries(next).filter(([k]) => visible.has(k)));
}

export function missingRequired(questions: Question[], answers: Answers): Question[] {
  return visibleQuestions(questions, answers).filter((q) => q.is_required && answers[q.key] === undefined);
}

export function answerLabel(question: Question, value: AnswerValue): string {
  if (question.input_type === "number") return singular(`${value} ${question.unit ?? ""}`.trim());
  return question.options.find((o) => o.value === value)?.label ?? String(value);
}
