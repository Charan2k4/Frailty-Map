"use client";

import { CircleCheck, Eye, HeartHandshake } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { QueryView, SaveError } from "@/components/ui/feedback";
import { TextArea } from "@/components/ui/field";
import { LazyDetails } from "@/components/ui/lazy-details";
import { useAlertHistory, useReviewAlert } from "@/hooks/queries";
import { usePerson } from "@/hooks/use-person";
import { formatDate, formatTimestamp } from "@/lib/dates";
import { singular, trimStop } from "@/lib/summaries";
import type { Attention, HealthAlert, IndicatorCheck } from "@/types/api";

/**
 * Lasting changes in what was recorded, and which areas do not have enough check-ins to tell.
 * The rules are in the database (alert_rules). This is not a diagnosis.
 */
export function NeedsAttention({ attention }: { attention: Attention }) {
  const { alerts, checks, pending_validation } = attention;
  const box = useRef<HTMLDivElement>(null);
  // Links from reminders end in #needs-attention, but the browser looks for it before the page has loaded.
  useEffect(() => {
    if (window.location.hash === "#needs-attention") box.current?.scrollIntoView();
  }, []);

  const steady = checks.filter((c) => c.status === "steady" || c.status === "reviewed");
  const unknown = checks.filter((c) => c.status === "insufficient");
  return (
    <div id="needs-attention" ref={box}>
      <Card title="Needs attention" icon={HeartHandshake}>
        {alerts.length > 0 ? (
          <ul className="space-y-4">
            {alerts.map((alert) => (
              <AlertItem key={alert.id} alert={alert} />
            ))}
          </ul>
        ) : (
          <p className="text-lg">
            {steady.length > 0 ? "Nothing stands out in the last 7 days." : "There are not enough check-ins yet to tell."}
          </p>
        )}

        <dl className="mt-4 space-y-4 text-lg">
          {steady.length > 0 && (
            <div>
              <dt className="flex items-center gap-2 font-semibold">
                <CircleCheck aria-hidden className="size-6 shrink-0 text-good" /> No lasting change
              </dt>
              <dd className="text-muted">{steady.map((c) => c.title).join(", ")}</dd>
            </div>
          )}
          {unknown.length > 0 && (
            <div>
              <dt className="font-semibold">Not enough check-ins to tell yet</dt>
              <dd>
                <ul className="flex flex-wrap gap-2 pt-1">
                  {unknown.map((c) => (
                    <li key={c.key} className="rounded-lg border border-line bg-page px-3 py-1 text-base">
                      <span className="font-semibold">{c.title}</span>: {stillNeeded(c)}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          )}
        </dl>

        <LazyDetails title="How is this worked out?">
          {() => (
            <div className="space-y-2 text-lg">
              <p>
                The app compares the answers from the last {checks[0]?.recent_days ?? 7} days with the{" "}
                {checks.find((c) => c.usual_days)?.usual_days ?? 28} days before them. An area is listed when most of the
                recent answers have changed in the same direction. An area is also listed when most
                recent answers say very tired, little appetite, lonely or dull, or no time with others. Days without a check-in
                are left out. They are never counted as a problem.
              </p>
              <p>There can be many reasons for a change. This is not a diagnosis and does not replace a doctor.</p>
              {pending_validation && <p className="font-semibold">These rules have not been checked by a health professional yet.</p>}
            </div>
          )}
        </LazyDetails>
        <LazyDetails title="Earlier items">{() => <EarlierItems />}</LazyDetails>
      </Card>
    </div>
  );
}

function stillNeeded(check: IndicatorCheck): string {
  if (check.recorded_days < check.needed_days) return `${check.recorded_days} of ${check.needed_days} days this week`;
  return `${check.usual_recorded_days ?? 0} of ${check.usual_needed_days ?? 0} earlier days`;
}

/** One lasting change: what it is, over which days, and what could be done next. */
export function AlertItem({ alert }: { alert: HealthAlert }) {
  const person = usePerson(); // set on a caregiver's pages only
  const review = useReviewAlert(alert.id);
  const [closing, setClosing] = useState(false);
  const [note, setNote] = useState("");

  return (
    <li className="rounded-xl border-l-8 border-notice bg-notice-soft p-4 text-lg">
      <h3 className="text-xl font-bold">{alert.title}</h3>
      <p>{alert.message}</p>
      <dl className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {alert.usual_text && <Fact name="Usually" value={singular(trimStop(alert.usual_text))} />}
        <Fact name="Lately" value={singular(trimStop(alert.recent_text))} />
        <Fact name="Days looked at" value={`${formatDate(alert.observed_from, "short")} to ${formatDate(alert.observed_to, "short")}`} />
        <Fact name="How often" value={`On ${alert.matching_days} of the ${alert.recorded_days} days recorded`} />
        <Fact name="What you could do" value={person ? alert.suggestion : alert.own_suggestion} wide />
      </dl>

      {alert.status === "acknowledged" && (
        <p className="mt-3 flex items-center gap-2 font-semibold">
          <Eye aria-hidden className="size-6 shrink-0" />
          Seen by {alert.reviewed_by_name ?? "someone"}
          {alert.note && `: “${alert.note}”`}
        </p>
      )}
      <SaveError error={review.error} />
      {closing ? (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            review.mutate({ status: "resolved", note: note.trim() || null });
          }}
        >
          <TextArea
            label="What was done?"
            hint="For example: talked to the doctor."
            optional
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex flex-wrap gap-3">
            <Button type="submit" busy={review.isPending}>
              Mark as dealt with
            </Button>
            <Button variant="secondary" disabled={review.isPending} onClick={() => setClosing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-3">
          {alert.status === "open" && (
            <Button
              variant="secondary"
              busy={review.isPending}
              aria-label={`I have seen this: ${alert.title}`}
              onClick={() => review.mutate({ status: "acknowledged", note: null })}
            >
              I have seen this
            </Button>
          )}
          <Button variant="secondary" disabled={review.isPending} aria-label={`Dealt with: ${alert.title}`} onClick={() => setClosing(true)}>
            Dealt with
          </Button>
        </div>
      )}
    </li>
  );
}

function Fact({ name, value, wide }: { name: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <dt className="text-base text-muted">{name}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

function EarlierItems() {
  const history = useAlertHistory();
  return (
    <QueryView query={history}>
      {(alerts) => {
        const past = alerts.filter((a) => a.status === "resolved");
        if (past.length === 0) return <p className="text-lg text-muted">Nothing here yet.</p>;
        return (
          <ul className="divide-y divide-line">
            {past.map((a) => (
              <li key={a.id} className="py-3 text-lg">
                <p className="font-semibold">
                  {a.title}: {trimStop(a.message)}
                </p>
                <p className="text-muted">
                  {formatDate(a.observed_from, "short")} to {formatDate(a.observed_to, "short")}.{" "}
                  {a.resolution === "back_to_usual"
                    ? "It went back to usual."
                    : `Dealt with by ${a.reviewed_by_name ?? "someone"}${a.resolved_at ? ` on ${formatTimestamp(a.resolved_at)}` : ""}.`}
                  {a.note && ` “${a.note}”`}
                </p>
              </li>
            ))}
          </ul>
        );
      }}
    </QueryView>
  );
}
