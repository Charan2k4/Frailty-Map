"use client";

import { Dumbbell, History, Pill } from "lucide-react";
import { useState } from "react";
import { LinkButton } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { QueryView } from "@/components/ui/feedback";
import { SectionIcon } from "@/features/checkin/section-icon";
import { useQuestionnaire, useTrends } from "@/hooks/queries";
import { firstName, usePerson } from "@/hooks/use-person";
import { cx } from "@/lib/cx";
import { formatDate } from "@/lib/dates";
import type { Period, Trends } from "@/types/api";
import { ExerciseChart, MedicineChart } from "./activity-charts";
import { NeedsAttention } from "./needs-attention";
import { QuestionChart } from "./question-chart";

const periods: { value: Period; label: string }[] = [
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "six_months", label: "6 months" },
  { value: "year", label: "Year" },
];

/** Charts for the signed-in person, or for the person a caregiver is looking at. */
export function TrendsPage({ area: initialArea }: { area?: string }) {
  const [period, setPeriod] = useState<Period>("week");
  const [area, setArea] = useState(initialArea ?? "mobility");
  const trends = useTrends(period);
  const questionnaire = useQuestionnaire();
  const person = usePerson();
  const showMedicines = !person || person.sharing.share_medicines;

  const areas: { key: string; title: string; icon: React.ReactNode }[] = [
    ...(questionnaire.data?.sections ?? []).map((s) => ({ key: s.key, title: s.title, icon: <SectionIcon section={s.key} className="size-6" /> })),
    { key: "exercises", title: "Exercises", icon: <Dumbbell aria-hidden className="size-6" /> },
    ...(showMedicines ? [{ key: "medicines", title: "Medicines", icon: <Pill aria-hidden className="size-6" /> }] : []),
  ];

  return (
    <>
      <PageHeader title="Health trends">See how {person ? `${firstName(person.full_name)}’s` : "your"} answers have changed over time.</PageHeader>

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

      <QueryView query={trends} loadingLabel="Loading the trends…">
        {(data) => (
          <>
            <p role="status" className="mb-5 text-lg text-muted">
              {trends.isPlaceholderData ? "Loading…" : `${formatDate(data.start, "plain")} to ${formatDate(data.end, "plain")}`}
            </p>
            <div className={cx("space-y-5 transition-opacity", trends.isPlaceholderData && "opacity-50")} aria-busy={trends.isPlaceholderData}>
              <Overview trends={data} showMedicines={showMedicines} />
              <NeedsAttention attention={data.attention} />

              <nav aria-label="Choose what to see">
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-2 sm:flex sm:flex-wrap">
                  {areas.map(({ key, title, icon }) => (
                    <li key={key}>
                      <button
                        type="button"
                        aria-pressed={area === key}
                        onClick={() => setArea(key)}
                        className={cx(
                          "flex size-full min-h-14 items-center gap-2 rounded-xl border-2 px-3 text-left leading-tight font-semibold sm:px-4 sm:text-lg [&>svg]:shrink-0",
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

              <LinkButton variant="secondary" href={person ? `/caregiver/${person.id}/check-ins` : "/history"} className="w-full">
                <History aria-hidden className="size-6" /> See the answers day by day
              </LinkButton>
              <p className="text-muted">
                These charts show only what was recorded. They are not medical advice. If something worries you, talk to a
                doctor.
              </p>
            </div>
          </>
        )}
      </QueryView>
    </>
  );
}

function AreaCharts({ area, trends }: { area: string; trends: Trends }) {
  if (area === "medicines") return <MedicineChart trends={trends} />;
  if (area === "exercises") {
    return trends.exercises.map((e) => <ExerciseChart key={e.exercise_id} exercise={e} trends={trends} />);
  }
  return trends.questions
    .filter((q) => q.section_key === area)
    .map((q) => <QuestionChart key={q.key} trend={q} frame={trends} />);
}

function Overview({ trends, showMedicines }: { trends: Trends; showMedicines: boolean }) {
  const { completion, exercises, medication } = trends;
  const sessions = exercises.reduce((sum, e) => sum + e.days_done, 0);
  const tiles = [
    {
      label: "Check-ins",
      value: completion.counted_days ? `${completion.completed} of ${completion.counted_days}` : "–",
      note: completion.counted_days ? "days completed" : "nothing yet",
    },
    { label: "Exercises", value: sessions || "–", note: sessions ? "times marked done" : "nothing recorded" },
    showMedicines && {
      label: "Medicines",
      value: medication.totals.total ? `${medication.totals.taken} of ${medication.totals.total}` : "–",
      note: medication.totals.total ? "doses taken" : "none due",
    },
  ].filter((tile) => tile !== false);
  return (
    <dl className={cx("grid gap-3", showMedicines ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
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

