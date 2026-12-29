"use client";

import { Minus, Plus } from "lucide-react";

const roundButton =
  "flex size-14 shrink-0 sm:size-16 items-center justify-center rounded-full border-2 border-primary bg-surface text-primary hover:bg-primary-soft disabled:cursor-not-allowed disabled:border-control disabled:text-control disabled:opacity-60";

/**
 * Large plus and minus buttons. null means "not answered", which is kept separate
 * from zero: from null, minus gives the lowest value and plus gives 1.
 */
export function Stepper({
  label,
  value,
  min,
  max,
  unit,
  bigStep,
  onChange,
}: {
  label: string;
  value: number | null;
  min: number;
  max: number;
  unit: string;
  /** Adds a second button for larger jumps, for example 5. */
  bigStep?: number;
  onChange: (value: number) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-x-2 gap-y-3 sm:gap-x-4">
      <button
        type="button"
        className={roundButton}
        aria-label={value === null ? `Set to ${min} ${unit}` : `One less (${unit})`}
        disabled={value !== null && value <= min}
        onClick={() => onChange(value === null ? min : value - 1)}
      >
        <Minus aria-hidden className="size-8" />
      </button>
      <output aria-live="polite" className="min-w-18 text-center sm:min-w-28">
        <span className="block text-4xl font-bold leading-none">{value ?? "–"}</span>
        <span className="text-muted">{value === null ? "not set" : unit}</span>
      </output>
      <button
        type="button"
        className={roundButton}
        aria-label={`One more (${unit})`}
        disabled={value !== null && value >= max}
        onClick={() => onChange(value === null ? Math.max(min, 1) : value + 1)}
      >
        <Plus aria-hidden className="size-8" />
      </button>
      {bigStep && (
        <button
          type="button"
          className="min-h-14 rounded-xl border-2 border-primary px-3 text-lg font-semibold text-primary hover:bg-primary-soft disabled:opacity-60"
          aria-label={`${bigStep} more (${unit})`}
          disabled={value !== null && value + bigStep > max}
          onClick={() => onChange((value ?? 0) + bigStep)}
        >
          +{bigStep}
        </button>
      )}
    </div>
  );
}
