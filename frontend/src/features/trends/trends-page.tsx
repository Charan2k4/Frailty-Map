"use client";

import { ClipboardCheck, Dumbbell, History, Pill } from "lucide-react";
import { useState } from "react";
import { LinkButton } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { QueryView } from "@/components/ui/feedback";
import { SectionIcon } from "@/features/checkin/section-icon";
import { useQuestionnaire, useTrends } from "@/hooks/queries";
import { cx } from "@/lib/cx";
import { formatDate } from "@/lib/dates";
import type { Period, Trends } from "@/types/api";
import { CheckinCompletion, ExerciseChart, MedicineChart } from "./activity-charts";
import { QuestionChart } from "./question-chart";

const periods: { value: Period; label: string }[] = [
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "six_months", label: "6 months" },
  { value: "year", label: "Year" },
];

export function TrendsPage({ area: initialArea }: { area?: string }) {
  const [period, setPeriod] = useState<Period>("week");
  const [area, setArea] = useState(initialArea ?? "mobility");
  const trends = useTrends(period);
  const questionnaire = useQuestionnaire();

  const areas: { key: string; title: string; icon: React.ReactNode }[] = [
    ...(questionnaire.data?.sections ?? []).map((s) => ({ key: s.key, title: s.title, icon: <SectionIcon section={s.key} className="size-6" /> })),
    { key: "exercises", title: "Exercises", icon: <Dumbbell aria-hidden className="size-6" /> },
    { key: "medicines", title: "Medicines", icon: <Pill aria-hidden className="size-6" /> },
    { key: "checkins", title: "Check-ins", icon: <ClipboardCheck aria-hidden className="size-6" /> },
  ];

  return (
    <>
      <PageHeader title="Health trends">See how your answers have changed over time.</PageHeader>

      <fieldset className="mb-5">
        <legend className="sr-only">Show the last</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {periods.map(({ value, label }) => (
            <label
              key={value}
              className="flex min-h-14 items-center justify-center rounded-xl border-2 border-primary bg-surface text-lg font-semibold text-primary has-checked:bg-primary has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink"
            >
              <input
                type="radio"
                name="period"
                className="sr-only"
                checked={period === value}
                onChange={() => setPeriod(value)}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <QueryView query={trends} loadingLabel="Loading your trends…">
        {(data) => (
          <div className={cx("space-y-5 transition-opacity", trends.isPlaceholderData && "opacity-50")} aria-busy={trends.isPlaceholderData}>
            <p role="status" className="text-lg text-muted">
              {formatDate(data.start, "plain")} to {formatDate(data.end, "plain")}
            </p>
            <Overview trends={data} />
            <NoticedChanges trends={data} />

            <nav aria-label="Choose what to see">
              <ul className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                {areas.map(({ key, title, icon }) => (
                  <li key={key}>
                    <button
                      type="button"
                      aria-pressed={area === key}
                      onClick={() => setArea(key)}
                      className={cx(
                        "flex size-full min-h-14 items-center gap-2 rounded-xl border-2 px-3 text-left leading-tight font-semibold sm:px-4 sm:text-lg",
                        area === key ? "border-primary bg-primary-soft text-primary" : "border-line bg-surface text-muted hover:border-control",
                      )}
                    >
                      {icon} {title}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>

            <AreaCharts area={areas.some((a) => a.key === area) ? area : "mobility"} trends={data} />

            <LinkButton variant="secondary" href="/history" className="w-full">
              <History aria-hidden className="size-6" /> See my answers day by day
            </LinkButton>
            <p className="text-muted">
              These charts show only what you recorded. They are not medical advice. If something worries you, talk to your
              doctor.
            </p>
          </div>
        )}
      </QueryView>
    </>
  );
}

function AreaCharts({ area, trends }: { area: string; trends: Trends }) {
  if (area === "checkins") return <CheckinCompletion trends={trends} />;
  if (area === "medicines") return <MedicineChart trends={trends} />;
  if (area === "exercises") {
    return trends.exercises.map((e) => <ExerciseChart key={e.exercise_id} exercise={e} trends={trends} />);
  }
  return trends.questions
    .filter((q) => q.section_key === area)
    .map((q) => <QuestionChart key={q.key} trend={q} frame={trends} />);
}

function Overview({ trends }: { trends: Trends }) {
  const { completion, exercises, medication } = trends;
  const sessions = exercises.reduce((sum, e) => sum + e.days_done, 0);
  const tiles = [
    {
      label: "Check-ins",
      value: completion.counted_days ? `${completion.completed} of ${completion.counted_days}` : "–",
      note: completion.counted_days ? "days completed" : "nothing yet",
    },
    { label: "Exercises", value: sessions || "–", note: sessions ? "times marked done" : "nothing recorded" },
    {
      label: "Medicines",
      value: medication.totals.total ? `${medication.totals.taken} of ${medication.totals.total}` : "–",
      note: medication.totals.total ? "doses taken" : "none due",
    },
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-3">
      {tiles.map((t) => (
        <div key={t.label} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4 sm:block">
          <dt className="text-lg font-semibold text-muted">{t.label}</dt>
          <dd className="text-right sm:text-left">
            <span className="block text-3xl font-bold">{t.value}</span>
            <span className="text-muted">{t.note}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

const trimStop = (text: string) => text.replace(/\.$/, "");

function NoticedChanges({ trends }: { trends: Trends }) {
  const { changes, checked, rule } = trends.noticed;
  return (
    <Card title="Changes in the last 7 days">
      {changes.length > 0 ? (
        <ul className="space-y-3">
          {changes.map((c) => (
            <li key={c.key} className="rounded-xl border-l-8 border-notice bg-notice-soft p-4 text-lg">
              <p className="font-bold">{c.short_title}</p>
              <p>
                Usually: {trimStop(c.usual)}. <span className="font-semibold">Lately: {trimStop(c.recent)}.</span>
              </p>
              <p className="text-muted">
                Different on {c.different_days} of the {c.recorded_days} days you recorded.
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-lg text-muted">
          {checked > 0 ? "Your answers are much the same as usual." : "Not enough check-ins yet. Keep going, and this will fill in."}
        </p>
      )}
      {changes.length > 0 && (
        <p className="mt-3 text-lg">There can be many reasons for a change. If it worries you, talk to your doctor.</p>
      )}
      <details className="mt-3">
        <summary className="min-h-12 py-2 text-lg font-semibold text-primary underline underline-offset-4">How is this worked out?</summary>
        <p className="text-lg">{rule} This rule has not been reviewed by a health professional yet.</p>
      </details>
    </Card>
  );
}
