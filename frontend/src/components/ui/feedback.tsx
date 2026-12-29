import { CircleAlert, CircleCheck, Info, LoaderCircle } from "lucide-react";
import { errorMessage } from "@/lib/api-client";
import { cx } from "@/lib/cx";
import { Button } from "./button";

const tones = {
  info: { box: "border-primary bg-primary-soft", icon: Info, color: "text-primary" },
  good: { box: "border-good bg-good-soft", icon: CircleCheck, color: "text-good" },
  notice: { box: "border-notice bg-notice-soft", icon: CircleAlert, color: "text-notice" },
  danger: { box: "border-danger bg-danger-soft", icon: CircleAlert, color: "text-danger" },
};

export function Alert({
  tone = "info",
  className,
  children,
}: {
  tone?: keyof typeof tones;
  className?: string;
  children: React.ReactNode;
}) {
  const { box, icon: Icon, color } = tones[tone];
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cx("flex gap-3 rounded-xl border-l-8 p-4", box, className)}>
      <Icon aria-hidden className={cx("mt-0.5 size-6 shrink-0", color)} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <p role="status" className="flex items-center justify-center gap-3 py-12 text-lg text-muted">
      <LoaderCircle aria-hidden className="size-7 animate-spin" />
      {label}
    </p>
  );
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <Alert tone="danger">
      <p className="font-semibold">{errorMessage(error)}</p>
      <Button variant="secondary" className="mt-3" onClick={onRetry}>
        Try again
      </Button>
    </Alert>
  );
}

/** Shows an error from saving, if there is one. */
export function SaveError({ error }: { error: unknown }) {
  if (!error) return null;
  return <Alert tone="danger">{errorMessage(error)}</Alert>;
}

/** Loading and error states for a query, in one place. */
export function QueryView<T>({
  query,
  loadingLabel,
  children,
}: {
  query: { data: T | undefined; error: unknown; refetch: () => unknown };
  loadingLabel?: string;
  children: (data: T) => React.ReactNode;
}) {
  if (query.data !== undefined) return children(query.data);
  if (query.error) return <LoadError error={query.error} onRetry={() => void query.refetch()} />;
  return <Loading label={loadingLabel} />;
}
