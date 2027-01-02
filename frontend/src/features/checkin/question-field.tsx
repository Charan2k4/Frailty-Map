"use client";

import { GlassWater } from "lucide-react";
import { useId } from "react";
import { inputClass, RadioCard } from "@/components/ui/field";
import { Stepper } from "@/components/ui/stepper";
import { cx } from "@/lib/cx";
import type { AnswerValue, Question } from "@/types/api";

/** One question with large answers. Mandatory and optional questions are labelled in words. */
export function QuestionField({
  question,
  value,
  onChange,
}: {
  question: Question;
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue | null) => void;
}) {
  const id = useId();
  const answered = value !== undefined;
  return (
    <fieldset
      aria-describedby={question.help_text ? `${id}-help` : undefined}
      className="rounded-2xl border border-line bg-surface p-4 sm:p-6"
    >
      <legend className="sr-only">
        {question.question_text} {question.is_required ? "Must answer." : "You can skip this."}
      </legend>
      <div aria-hidden className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 basis-64 text-xl font-bold leading-snug">{question.question_text}</p>
        <span
          className={cx(
            "rounded-full px-3 py-0.5 font-semibold",
            question.is_required ? "bg-primary-soft text-primary" : "border border-control text-muted",
          )}
        >
          {question.is_required ? "Must answer" : "You can skip this"}
        </span>
      </div>
      {question.help_text && (
        <p id={`${id}-help`} className="-mt-2 mb-4 text-lg text-muted">
          {question.help_text}
        </p>
      )}

      {question.input_type === "single_choice" ? (
        <div className="grid gap-3">
          {question.options.map((option) => (
            <RadioCard
              key={option.value}
              name={question.key}
              value={option.value}
              label={option.label}
              hint={option.hint}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
          ))}
        </div>
      ) : question.input_type === "text" ? (
        <TextAnswer question={question} value={typeof value === "string" ? value : ""} onChange={onChange} />
      ) : (
        <NumberAnswer question={question} value={typeof value === "number" ? value : null} onChange={onChange} />
      )}

      {answered && !question.is_required && question.input_type !== "text" && (
        <button
          type="button"
          className="mt-3 min-h-12 px-2 text-lg font-semibold text-primary underline underline-offset-4"
          onClick={() => onChange(null)}
        >
          Clear this answer
        </button>
      )}
    </fieldset>
  );
}

function TextAnswer({
  question,
  value,
  onChange,
}: {
  question: Question;
  value: string;
  onChange: (value: string | null) => void;
}) {
  const id = useId();
  const max = question.max_value ?? 500;
  return (
    <div>
      <textarea
        aria-label={question.question_text}
        aria-describedby={id}
        rows={4}
        maxLength={max}
        value={value}
        onChange={(e) => onChange(e.target.value.trim() ? e.target.value : null)}
        className={inputClass}
      />
      <p id={id} className="text-muted">
        {value.length} of {max} letters used
      </p>
    </div>
  );
}

function NumberAnswer({
  question,
  value,
  onChange,
}: {
  question: Question;
  value: number | null;
  onChange: (value: number) => void;
}) {
  const min = question.min_value ?? 0;
  const max = question.max_value ?? 99;
  return (
    <div className="space-y-4">
      <Stepper label={question.question_text} value={value} min={min} max={max} unit={question.unit ?? ""} onChange={onChange} />
      {question.unit === "glasses" && value !== null && value > 0 && (
        <div aria-hidden className="flex flex-wrap gap-1 text-primary">
          {Array.from({ length: value }, (_, i) => (
            <GlassWater key={i} className="size-8 fill-primary-soft" />
          ))}
        </div>
      )}
      {value === null && min === 0 && (
        <button
          type="button"
          className="min-h-14 rounded-xl border-2 border-control bg-surface px-5 text-lg font-semibold hover:bg-primary-soft"
          onClick={() => onChange(0)}
        >
          None
        </button>
      )}
    </div>
  );
}
