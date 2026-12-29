import Link from "next/link";
import type { ComponentProps } from "react";
import { cx } from "@/lib/cx";

const base =
  "inline-flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 py-2 text-center text-lg font-semibold leading-tight transition-colors disabled:cursor-not-allowed disabled:opacity-60";

const variants = {
  primary: "px-6 border-primary bg-primary text-white hover:border-primary-dark hover:bg-primary-dark",
  secondary: "px-6 border-primary bg-surface text-primary hover:bg-primary-soft",
  quiet: "border-transparent bg-transparent px-2 text-primary underline underline-offset-4 hover:bg-primary-soft",
  danger: "px-6 border-danger bg-surface text-danger hover:bg-danger-soft",
  onPrimary: "px-6 border-white bg-white text-primary hover:bg-primary-soft",
};

type Variant = keyof typeof variants;

export function Button({
  variant = "primary",
  busy = false,
  className,
  disabled,
  children,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; busy?: boolean }) {
  return (
    <button
      type="button"
      className={cx(base, variants[variant], className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...props}
    >
      {busy ? "Please wait…" : children}
    </button>
  );
}

export function LinkButton({
  variant = "primary",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={cx(base, variants[variant], className)} {...props} />;
}
