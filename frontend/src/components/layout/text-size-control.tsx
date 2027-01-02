"use client";

import { AArrowDown, AArrowUp, type LucideIcon } from "lucide-react";
import { useChangeTextSize, useTextSize } from "@/hooks/use-text-size";
import { textSizes } from "@/lib/text-size";

/** Makes all text in the app smaller or larger, in three steps. */
export function TextSizeControl({ signedIn = true }: { signedIn?: boolean }) {
  const size = useTextSize();
  const change = useChangeTextSize(signedIn);
  const index = textSizes.findIndex((s) => s.value === size);

  const button = (step: -1 | 1, name: string, Icon: LucideIcon) => {
    const next = textSizes[index + step];
    return (
      // aria-disabled, not disabled, so the keyboard focus stays here at the smallest and largest size.
      <button
        type="button"
        aria-label={name}
        aria-disabled={!next}
        onClick={() => next && change(next.value)}
        className="flex min-h-12 min-w-12 items-center justify-center rounded-lg text-primary hover:bg-primary-soft aria-disabled:cursor-default aria-disabled:text-control aria-disabled:opacity-60"
      >
        <Icon aria-hidden className="size-8" />
      </button>
    );
  };

  return (
    <div role="group" aria-label="Text size" className="flex items-center rounded-xl border-2 border-primary bg-surface">
      {button(-1, "Smaller text", AArrowDown)}
      <span aria-live="polite" className="min-w-15 text-center text-base leading-tight">
        <span className="sr-only">Text size: </span>
        {textSizes[index].label}
      </span>
      {button(1, "Larger text", AArrowUp)}
    </div>
  );
}
