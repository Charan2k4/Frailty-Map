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

export function CheckboxGroup({
  legend,
  hint,
  options,
  value,
  onChange,
}: {
  legend: string;
  hint?: string;
  options: { value: string; label: string }[];
  value: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1 text-lg font-semibold">{legend}</legend>
      {hint && <p className="mb-2 text-muted">{hint}</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {options.map((o) => (
          <label
            key={o.value}
            className="flex min-h-14 items-center gap-3 rounded-xl border-2 border-control bg-surface px-3 has-checked:border-primary has-checked:bg-primary-soft"
          >
            <input
              type="checkbox"
              className="size-6 accent-primary"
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
