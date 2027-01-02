import Link from "next/link";
import type { ComponentProps } from "react";
import { cx } from "@/lib/cx";

const base =
  "inline-flex items-center justify-center gap-2 rounded-xl border-2 py-2 text-center font-semibold leading-tight transition-colors disabled:cursor-not-allowed disabled:opacity-60";

const variants = {
  primary: "border-primary bg-primary text-white hover:border-primary-dark hover:bg-primary-dark",
  secondary: "border-primary bg-surface text-primary hover:bg-primary-soft",
  quiet: "border-transparent bg-transparent text-primary underline underline-offset-4 hover:bg-primary-soft",
  quietDanger: "border-transparent bg-transparent text-danger underline underline-offset-4 hover:bg-danger-soft",
  danger: "border-danger bg-surface text-danger hover:bg-danger-soft",
  onPrimary: "border-white bg-white text-primary hover:bg-primary-soft",
};

type Variant = keyof typeof variants;
type Size = "normal" | "small";

function classes(variant: Variant, size: Size, className?: string): string {
  const small = size === "small";
  const sides = variant.startsWith("quiet") ? "px-2" : small ? "px-3" : "px-6";
  return cx(base, small ? "min-h-13 text-base" : "min-h-14 text-lg", sides, variants[variant], className);
}

export function Button({
  variant = "primary",
  size = "normal",
  busy = false,
  className,
  disabled,
  children,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: Size; busy?: boolean }) {
  return (
    <button
      type="button"
      className={classes(variant, size, className)}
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
  size = "normal",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={classes(variant, size, className)} {...props} />;
}
