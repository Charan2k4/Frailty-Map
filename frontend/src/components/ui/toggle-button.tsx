import { Check, X } from "lucide-react";
import { cx } from "@/lib/cx";

function ToggleButton({
  pressed,
  muted,
  label,
  ...props
}: React.ComponentProps<"button"> & { pressed: boolean; muted?: boolean; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      className={cx(
        "flex min-h-14 items-center justify-center gap-2 whitespace-nowrap rounded-xl border-2 px-3 text-lg font-semibold disabled:cursor-wait",
        pressed && muted && "border-notice bg-notice text-white",
        pressed && !muted && "border-good bg-good text-white",
        !pressed && muted && "border-control text-muted hover:bg-page",
        !pressed && !muted && "border-good text-good hover:bg-good-soft",
      )}
      {...props}
    />
  );
}

export type Mark = "yes" | "skipped" | null;

/**
 * One thing to tick off, such as a medicine or an appointment, with a large button for
 * each answer. Pressing the same button again takes the mark away.
 */
export function MarkRow({
  name,
  mark,
  words,
  editable,
  busy,
  saving,
  onMark,
  children,
}: {
  /** Says what the buttons are for, for example "Vitamin D, morning". */
  name: string;
  mark: Mark;
  /** For example { todo: "I took it", done: "Taken" }. */
  words: { todo: string; done: string };
  editable: boolean;
  busy?: boolean;
  saving?: boolean;
  onMark?: (mark: Mark) => void;
  children: React.ReactNode;
}) {
  const done = mark === "yes";
  const skipped = mark === "skipped";
  return (
    <li
      className={cx(
        "flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border-2 p-3",
        done ? "border-good bg-good-soft" : "border-line",
        saving && "opacity-60",
      )}
    >
      <div className="min-w-0 flex-1 basis-40">{children}</div>
      {editable ? (
        <div className="grid w-full gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <ToggleButton pressed={done} disabled={busy} label={`${done ? words.done : words.todo}: ${name}`} onClick={() => onMark?.(done ? null : "yes")}>
            <Check aria-hidden className="size-6" /> {done ? words.done : words.todo}
          </ToggleButton>
          <ToggleButton
            pressed={skipped}
            disabled={busy}
            label={`${skipped ? "Skipped" : "Skip"}: ${name}`}
            onClick={() => onMark?.(skipped ? null : "skipped")}
            muted
          >
            <X aria-hidden className="size-6" /> {skipped ? "Skipped" : "Skip"}
          </ToggleButton>
        </div>
      ) : (
        <p className="text-lg font-semibold">{done ? words.done : skipped ? "Skipped" : "Not marked"}</p>
      )}
    </li>
  );
}
