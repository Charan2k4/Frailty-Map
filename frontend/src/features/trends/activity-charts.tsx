"use client";

import { Bar, BarChart, CartesianGrid, LabelList, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress-bar";
import type { ExerciseTrend, Trends } from "@/types/api";
import { ChartCard, ChartTooltip } from "./chart-card";
import { bucketName, bucketTick, chart, chartMargin, gapNote, timeAxis, useChartText } from "./chart-theme";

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
  const font = useChartText();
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
        <XAxis {...timeAxis(rows.length, font.tick)} />
        <YAxis tick={font.tick} tickLine={false} axisLine={false} width={font.width(44)} allowDecimals={false} />
        <Tooltip
          cursor={hover}
          content={
            <ChartTooltip<(typeof rows)[number]>
              describe={(r) => ({ title: r.name, lines: [{ value: text(r), color: r.repetitions === null ? undefined : chart.series }] })}
            />
          }
        />
        <Bar dataKey="repetitions" fill={chart.series} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
          {rows.length <= 7 && <LabelList dataKey="repetitions" position="top" {...font.label} />}
        </Bar>
      </BarChart>
    </ChartCard>
  );
}

export function MedicineChart({ trends }: { trends: Trends }) {
  const font = useChartText();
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
          <XAxis {...timeAxis(rows.length, font.tick)} />
          <YAxis tick={font.tick} tickLine={false} axisLine={false} width={font.width(44)} allowDecimals={false} />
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
