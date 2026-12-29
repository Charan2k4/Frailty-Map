import type { LucideIcon } from "lucide-react";
import { useId } from "react";
import { cx } from "@/lib/cx";

/** A titled panel. The heading names the region for screen readers. */
export function Card({
  title,
  icon: Icon,
  aside,
  className,
  children,
}: {
  title?: string;
  icon?: LucideIcon;
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={title ? id : undefined}
      className={cx("rounded-2xl border border-line bg-surface p-4 sm:p-6", className)}
    >
      {title && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 id={id} className="flex items-center gap-3 text-xl font-bold">
            {Icon && <Icon aria-hidden className="size-7 shrink-0 text-primary" />}
            {title}
          </h2>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="text-3xl font-bold leading-tight">{title}</h1>
      {children && <div className="mt-1 text-lg text-muted">{children}</div>}
    </header>
  );
}
