"use client";

import { Check, Minus } from "lucide-react";
import { Bar, BarChart, CartesianGrid, LabelList, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress-bar";
import { cx } from "@/lib/cx";
import { formatDate, toDate } from "@/lib/dates";
import type { ExerciseTrend, Trends } from "@/types/api";
import { ChartCard, ChartTooltip } from "./chart-card";
import { bucketName, bucketTick, chart, chartMargin, gapNote, tick, timeAxis } from "./chart-theme";

const amounts = <YAxis tick={tick} tickLine={false} axisLine={false} width={44} allowDecimals={false} />;
const grid = <CartesianGrid vertical={false} stroke={chart.grid} syncWithTicks />;
const hover = { fill: "#eef3f9" };
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function baseRows(trends: Trends) {
  return trends.buckets.map((b) => ({
    tick: bucketTick(b, trends.bucket_size, trends.buckets.length),
    name: bucketName(b, trends.bucket_size),
  }));
}

export function ExerciseChart({ exercise, trends }: { exercise: ExerciseTrend; trends: Trends }) {
  const rows = baseRows(trends).map((row, i) => ({
    ...row,
    recorded: exercise.values[i] !== null,
    days: exercise.values[i]?.days_done ?? 0,
    repetitions: exercise.values[i]?.repetitions ?? null,
  }));
  const text = (r: (typeof rows)[number]) =>
    !r.recorded ? "Not recorded" : r.repetitions === null ? "Done, no number entered" : plural(r.repetitions, "time");
  const before = exercise.previous_days_done;
  return (
    <ChartCard
      title={exercise.name}
      question="How many did you do?"
      note={gapNote(trends.bucket_size)}
      isEmpty={!rows.some((r) => r.recorded)}
      table={{
        headers: ["Time", "How many", "Days done"],
        rows: rows.map((r) => ({ name: r.name, cells: [text(r), String(r.days)] })),
      }}
      summary={
        <>
          <p>
            <strong>Done on {plural(exercise.days_done, "day")}</strong>
            {exercise.total_repetitions !== null && `, ${plural(exercise.total_repetitions, "time")} in total`}
          </p>
          <p className="text-muted">
            {before > 0 ? `In the time before: done on ${plural(before, "day")}.` : "Nothing was recorded in the time before."}
          </p>
        </>
      }
    >
      <BarChart data={rows} margin={chartMargin} accessibilityLayer>
        {grid}
        <XAxis {...timeAxis(rows.length)} />
        {amounts}
        <Tooltip
          cursor={hover}
          content={
            <ChartTooltip<(typeof rows)[number]>
              describe={(r) => ({ title: r.name, lines: [{ value: text(r), color: r.repetitions === null ? undefined : chart.series }] })}
            />
          }
        />
        <Bar dataKey="repetitions" fill={chart.series} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
          {rows.length <= 7 && <LabelList dataKey="repetitions" position="top" fill={chart.text} fontSize={16} fontWeight={700} />}
        </Bar>
      </BarChart>
    </ChartCard>
  );
}

export function MedicineChart({ trends }: { trends: Trends }) {
  const { totals, previous, by_medicine, values } = trends.medication;
  const rows = baseRows(trends).map((row, i) => ({
    ...row,
    due: values[i]?.total ?? 0,
    taken: values[i]?.taken ?? 0,
    skipped: values[i]?.skipped ?? 0,
    not_recorded: values[i]?.not_recorded ?? 0,
  }));
  const series = [
    { key: "taken", label: "Taken", color: chart.series },
    { key: "skipped", label: "Skipped", color: chart.skipped },
    { key: "not_recorded", label: "Not recorded", color: chart.missing },
  ] as const;
  return (
    <>
      <ChartCard
        title="Medicines"
        note="Grey shows doses where nothing was marked."
        isEmpty={totals.total === 0}
        legend={series.map(({ label, color }) => ({ label, color }))}
        table={{
          headers: ["Time", ...series.map((s) => s.label)],
          rows: rows.map((r) => ({ name: r.name, cells: series.map((s) => (r.due === 0 ? "–" : String(r[s.key]))) })),
        }}
        summary={
          <>
            <p>
              <strong>
                {totals.taken} of {totals.total} doses marked as taken
              </strong>
              {totals.not_recorded > 0 && ` (${totals.not_recorded} not recorded)`}
            </p>
            {previous.total > 0 && (
              <p className="text-muted">
                In the time before: {previous.taken} of {previous.total}.
              </p>
            )}
          </>
        }
      >
        <BarChart data={rows} margin={chartMargin} accessibilityLayer>
          {grid}
          <XAxis {...timeAxis(rows.length)} />
          {amounts}
          <Tooltip
            cursor={hover}
            content={
              <ChartTooltip<(typeof rows)[number]>
                describe={(r) => ({
                  title: r.name,
                  lines:
                    r.due === 0
                      ? [{ value: "No medicines due" }]
                      : series.filter((s) => r[s.key] > 0).map((s) => ({ value: String(r[s.key]), label: s.label, color: s.color })),
                })}
              />
            }
          />
          {series.map((s) => (
            <Bar key={s.key} dataKey={s.key} stackId="doses" fill={s.color} stroke={chart.surface} strokeWidth={1} maxBarSize={24} isAnimationActive={false} />
          ))}
        </BarChart>
      </ChartCard>
      {by_medicine.length > 1 && (
        <Card title="Each medicine">
          <ul className="space-y-4">
            {by_medicine.map((m) => (
              <li key={m.name}>
                <p className="mb-1 flex justify-between gap-4 text-lg">
                  <span className="font-semibold">{m.name}</span>
                  <span>
                    {m.taken} of {m.total} taken
                  </span>
                </p>
                <ProgressBar value={m.taken} max={m.total} label={`${m.name} taken`} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

export function CheckinCompletion({ trends }: { trends: Trends }) {
  const { completion, buckets, bucket_size } = trends;
  const summary = (
    <>
      <p>
        <strong>
          {completion.completed} of {plural(completion.counted_days, "day")} completed
        </strong>
        {completion.partial > 0 && ` (${completion.partial} started but not finished)`}
      </p>
      {completion.previous_counted_days > 0 && (
        <p className="text-muted">
          In the time before: {completion.previous_completed} of {completion.previous_counted_days}.
        </p>
      )}
    </>
  );

  if (bucket_size !== "day") {
    const rows = baseRows(trends).map((row, i) => ({ ...row, ...completion.values[i] }));
    return (
      <ChartCard
        title="Check-ins"
        note={`Each bar shows how many days you completed in one ${trends.bucket_size}.`}
        isEmpty={completion.completed + completion.partial === 0}
        table={{
          headers: ["Time", "Completed", "Not finished"],
          rows: rows.map((r) => ({ name: r.name, cells: [`${r.completed} of ${r.counted_days}`, String(r.partial)] })),
        }}
        summary={summary}
      >
        <BarChart data={rows} margin={chartMargin} accessibilityLayer>
          {grid}
          <XAxis {...timeAxis(rows.length)} />
          {amounts}
          <Tooltip
            cursor={hover}
            content={
              <ChartTooltip<(typeof rows)[number]>
                describe={(r) => ({
                  title: r.name,
                  lines: [{ value: `${r.completed} of ${r.counted_days}`, label: "days completed", color: chart.series }],
                })}
              />
            }
          />
          <Bar dataKey="completed" fill={chart.series} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ChartCard>
    );
  }

  const lead = buckets.length > 7 ? (toDate(buckets[0].start).getDay() + 6) % 7 : 0;
  return (
    <Card title="Check-ins">
      <ol className="grid grid-cols-7 gap-1 sm:gap-2">
        {Array.from({ length: lead }, (_, i) => (
          <li key={`lead-${i}`} aria-hidden />
        ))}
        {buckets.map((b, i) => {
          const { completed, partial, counted_days } = completion.values[i];
          const state = completed ? "completed" : partial ? "not finished" : counted_days ? "missed" : "not counted";
          return (
            <li key={b.start} className="flex flex-col items-center">
              <span aria-hidden className="text-sm text-muted">
                {formatDate(b.start, buckets.length > 7 ? "short" : "weekday")}
              </span>
              <span
                aria-hidden
                className={cx(
                  "flex size-9 items-center justify-center rounded-lg border-2 sm:size-11",
                  completed > 0 && "border-good bg-good text-white",
                  partial > 0 && "border-notice bg-notice-soft text-notice",
                  !completed && !partial && (counted_days ? "border-dashed border-control" : "border-line bg-page"),
                )}
              >
                {completed > 0 && <Check className="size-5" strokeWidth={3} />}
                {partial > 0 && <Minus className="size-5" strokeWidth={3} />}
              </span>
              <span className="sr-only">
                {formatDate(b.start)}: {state}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="mt-4 rounded-xl bg-page p-4 text-lg">
        <p className="text-base font-semibold text-muted">Worked out from your check-ins</p>
        {summary}
      </div>
    </Card>
  );
}
