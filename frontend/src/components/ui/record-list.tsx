"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "./button";
import { Alert, QueryView, SaveError } from "./feedback";
import { CheckboxGroup, Field, SelectField } from "./field";

export type FormValues = Record<string, string | string[]>;

export interface FieldSpec {
  name: string;
  label: string;
  type?: "text" | "tel" | "date" | "time" | "number" | "select" | "checkboxes";
  hint?: string;
  required?: boolean;
  maxLength?: number;
  min?: string;
  max?: string;
  options?: { value: string; label: string }[];
  /** Used when adding only, for example the day a medicine starts. */
  newOnly?: boolean;
  /** Hides the field unless this returns true for the current values. */
  visible?: (values: FormValues) => boolean;
}

interface Mutation<Input> {
  mutateAsync: (input: Input) => Promise<unknown>;
  isPending: boolean;
  error: unknown;
  reset: () => void;
}

interface RecordListProps<Item extends { id: string }, Input> {
  /** Singular, lower case, for example "medicine". */
  noun: string;
  emptyText: string;
  fields: FieldSpec[];
  blank: FormValues;
  toForm: (item: Item) => FormValues;
  toInput: (values: FormValues) => Input;
  renderItem: (item: Item) => React.ReactNode;
  itemName: (item: Item) => string;
  removeWarning?: string;
  /** Shows the list without the buttons to add, change and remove. */
  readOnly?: boolean;
  query: { data: Item[] | undefined; error: unknown; refetch: () => unknown };
  create: Mutation<Input>;
  update: Mutation<{ id: string; item: Input }>;
  remove: Mutation<string>;
}

/** A list that can be added to, edited and removed from. Used across Profile and Schedule. */
export function RecordList<Item extends { id: string }, Input>(props: RecordListProps<Item, Input>) {
  const { noun, query, create, update, remove, renderItem, itemName } = props;
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const open = (id: string | null) => {
    [create, update, remove].forEach((m) => m.reset());
    setEditing(id);
    setRemoving(null);
  };

  const form = (item: Item | null) => (
    <RecordForm
      fields={props.fields.filter((f) => !item || !f.newOnly)}
      initial={item ? props.toForm(item) : props.blank}
      submitLabel={item ? "Save changes" : `Add ${noun}`}
      busy={create.isPending || update.isPending}
      error={create.error ?? update.error}
      onCancel={() => open(null)}
      onSubmit={async (values) => {
        const input = props.toInput(values);
        if (item) await update.mutateAsync({ id: item.id, item: input });
        else await create.mutateAsync(input);
        setEditing(null);
      }}
    />
  );

  return (
    <QueryView query={query}>
      {(items) => (
        <div className="space-y-4">
          {items.length === 0 && editing !== "new" && <p className="text-lg text-muted">{props.emptyText}</p>}
          <ul className="space-y-3">
            {items.map((item) => (
              <li key={item.id} className="rounded-xl border border-line p-4">
                {editing === item.id ? (
                  form(item)
                ) : (
                  <>
                    {renderItem(item)}
                    {props.readOnly ? null : removing === item.id ? (
                      <div className="mt-3 rounded-xl bg-danger-soft p-4" role="alertdialog" aria-label={`Remove ${noun}`}>
                        <p className="text-lg font-semibold">
                          Remove “{itemName(item)}”? {props.removeWarning}
                        </p>
                        <SaveError error={remove.error} />
                        <div className="mt-3 flex flex-wrap gap-3">
                          <Button
                            variant="danger"
                            busy={remove.isPending}
                            onClick={() => remove.mutateAsync(item.id).then(() => setRemoving(null), () => undefined)}
                          >
                            Yes, remove
                          </Button>
                          <Button variant="secondary" autoFocus onClick={() => open(null)}>
                            No, keep it
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2 -ml-2 flex flex-wrap">
                        <Button variant="quiet" size="small" aria-label={`Change ${itemName(item)}`} onClick={() => open(item.id)}>
                          <Pencil aria-hidden className="size-5" /> Change
                        </Button>
                        <Button
                          variant="quietDanger"
                          size="small"
                          aria-label={`Remove ${itemName(item)}`}
                          onClick={() => {
                            open(null);
                            setRemoving(item.id);
                          }}
                        >
                          <Trash2 aria-hidden className="size-5" /> Remove
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
          {props.readOnly ? null : editing === "new" ? (
            <div className="rounded-xl border-2 border-primary p-4">{form(null)}</div>
          ) : (
            <Button variant="secondary" onClick={() => open("new")}>
              <Plus aria-hidden className="size-6" /> Add {noun}
            </Button>
          )}
        </div>
      )}
    </QueryView>
  );
}

function RecordForm({
  fields,
  initial,
  submitLabel,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  fields: FieldSpec[];
  initial: FormValues;
  submitLabel: string;
  busy: boolean;
  error: unknown;
  onSubmit: (values: FormValues) => Promise<void>;
  onCancel: () => void;
}) {
  const [values, setValues] = useState(initial);
  const [missing, setMissing] = useState<string | null>(null);
  const shown = fields.filter((f) => f.visible?.(values) ?? true);
  const set = (name: string, value: string | string[]) => setValues((old) => ({ ...old, [name]: value }));

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        // The browser checks every other field, but has no rule for "at least one of these".
        const empty = shown.find((f) => f.type === "checkboxes" && f.required && values[f.name].length === 0);
        setMissing(empty ? empty.label : null);
        if (empty) return;
        onSubmit(values).catch(() => undefined); // the error is shown below
      }}
    >
      {shown.map((f, index) => {
          const value = values[f.name];
          if (f.type === "checkboxes") {
            return (
              <CheckboxGroup
                key={f.name}
                legend={f.label}
                hint={f.hint}
                options={f.options ?? []}
                value={value as string[]}
                onChange={(v) => set(f.name, v)}
              />
            );
          }
          if (f.type === "select") {
            return (
              <SelectField
                key={f.name}
                label={f.label}
                options={f.options ?? []}
                value={value as string}
                onChange={(e) => set(f.name, e.target.value)}
              />
            );
          }
          return (
            <Field
              key={f.name}
              label={f.label}
              hint={f.hint}
              type={f.type ?? "text"}
              inputMode={f.type === "number" ? "numeric" : undefined}
              optional={!f.required}
              required={f.required}
              pattern={f.required && !f.type ? ".*\\S.*" : undefined}
              maxLength={f.maxLength}
              min={f.min}
              max={f.max}
              autoFocus={index === 0}
              value={value as string}
              onChange={(e) => set(f.name, e.target.value)}
            />
          );
        })}
      {missing ? <Alert tone="danger">Please choose at least one: {missing}</Alert> : <SaveError error={error} />}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" busy={busy}>
          {submitLabel}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Reads a text field, turning blank into null. */
export function optionalText(values: FormValues, name: string): string | null {
  return (values[name] as string).trim() || null;
}
