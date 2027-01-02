import { useId, type ComponentProps } from "react";
import { cx } from "@/lib/cx";

export const inputClass =
  "min-h-14 w-full rounded-xl border-2 border-control bg-surface px-4 py-2 text-lg text-ink placeholder:text-muted";

export function Field({
  label,
  hint,
  optional,
  className,
  ...props
}: ComponentProps<"input"> & { label: string; hint?: string; optional?: boolean }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-lg font-semibold">
        {label} {optional && <span className="font-normal text-muted">(optional)</span>}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="mb-1 text-muted">
          {hint}
        </p>
      )}
      <input id={id} aria-describedby={hint ? `${id}-hint` : undefined} className={cx(inputClass, className)} {...props} />
    </div>
  );
}

export function TextArea({ label, hint, optional, ...props }: ComponentProps<"textarea"> & { label: string; hint?: string; optional?: boolean }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-lg font-semibold">
        {label} {optional && <span className="font-normal text-muted">(optional)</span>}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="mb-1 text-muted">
          {hint}
        </p>
      )}
      <textarea id={id} aria-describedby={hint ? `${id}-hint` : undefined} className={inputClass} {...props} />
    </div>
  );
}

export function SelectField({
  label,
  options,
  optional,
  ...props
}: ComponentProps<"select"> & { label: string; options: { value: string; label: string }[]; optional?: boolean }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-lg font-semibold">
        {label} {optional && <span className="font-normal text-muted">(optional)</span>}
      </label>
      <select id={id} className={inputClass} {...props}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** One choice in a group, as a large box that can be pressed anywhere. */
export function RadioCard({ label, hint, ...props }: ComponentProps<"input"> & { label: string; hint?: string | null }) {
  return (
    <label className="flex min-h-16 items-center gap-4 rounded-xl border-2 border-control bg-surface px-4 py-3 text-lg has-checked:border-primary has-checked:bg-primary-soft has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink">
      <input type="radio" className="peer size-7 shrink-0 accent-primary outline-none" {...props} />
      <span className="leading-snug peer-checked:font-semibold">
        {label}
        {hint && <span className="block text-base font-normal text-muted">{hint}</span>}
      </span>
    </label>
  );
}

export function CheckboxGroup({
  legend,
  hint,
  options,
  value,
  wide,
  onChange,
}: {
  legend: string;
  hint?: string;
  options: { value: string; label: string }[];
  value: string[];
  /** One choice per line, for longer labels. */
  wide?: boolean;
  onChange: (value: string[]) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1 text-lg font-semibold">{legend}</legend>
      {hint && <p className="mb-2 text-muted">{hint}</p>}
      <div className={cx("grid gap-2", !wide && "grid-cols-2 sm:grid-cols-4")}>
        {options.map((o) => (
          <label
            key={o.value}
            className="flex min-h-14 items-center gap-3 rounded-xl border-2 border-control bg-surface px-3 py-2 leading-tight has-checked:border-primary has-checked:bg-primary-soft"
          >
            <input
              type="checkbox"
              className="size-6 shrink-0 accent-primary"
              checked={value.includes(o.value)}
              onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((v) => v !== o.value))}
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
