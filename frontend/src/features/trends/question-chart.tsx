"use client";

import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import type { AnswerOption, QuestionTrend, Trends } from "@/types/api";
import { singular, summaryText } from "@/lib/summaries";
import { ChartCard, ChartTooltip } from "./chart-card";
import { bucketName, bucketTick, chart, chartMargin, gapNote, orderedColors, timeAxis, useChartText } from "./chart-theme";

const NOT_RECORDED = "Not recorded";
type Frame = Pick<Trends, "buckets" | "bucket_size" | "minimum_records">;

/** Picks the right chart for a question: answers by day, answers counted, or amounts. */
export function QuestionChart({ trend, frame }: { trend: QuestionTrend; frame: Frame }) {
  const font = useChartText();
  const options = trend.options
    .filter((o): o is AnswerOption & { rank: number } => o.rank !== null)
    .sort((a, b) => a.rank - b.rank);
  const colors = orderedColors(options.length);
  const short = (o: AnswerOption) => o.short_label ?? o.label;
  const daily = frame.bucket_size === "day";
  const isNumber = trend.input_type === "number";
  const unit = trend.unit ?? "";

  const rows = frame.buckets.map((bucket, i) => {
    const value = trend.values[i];
    return {
      tick: bucketTick(bucket, frame.bucket_size, frame.buckets.length),
      name: bucketName(bucket, frame.bucket_size),
      days: value?.recorded_days ?? 0,
      label: value?.label ?? null,
      rank: value?.rank ?? null,
      average: value?.average ?? null,
      ...Object.fromEntries(options.map((o) => [`count_${o.value}`, value?.counts?.[o.value] ?? 0])),
    };
  });
  type Row = (typeof rows)[number];
  const count = (row: Row, o: AnswerOption) => (row as unknown as Record<string, number>)[`count_${o.value}`];

  const axis = <XAxis {...timeAxis(rows.length, font.tick)} />;
  const grid = <CartesianGrid vertical={false} stroke={chart.grid} syncWithTicks />;
  const amount = (n: number) => singular(`${n} ${unit}`.trim());

  let body: React.ReactElement;
  let table: { headers: string[]; cells: (row: Row) => string[] };
  let legend: { label: string; color: string }[] | undefined;
  let note = gapNote(frame.bucket_size);

  if (isNumber) {
    table = daily
      ? { headers: ["Day", trend.short_title], cells: (r) => [r.average === null ? NOT_RECORDED : amount(r.average)] }
      : {
          headers: ["Time", "Average", "Days recorded"],
          cells: (r) => [r.average === null ? NOT_RECORDED : amount(r.average), String(r.days)],
        };
    body = (
      <BarChart data={rows} margin={chartMargin} accessibilityLayer>
        {grid}
        {axis}
        <YAxis tick={font.tick} tickLine={false} axisLine={false} width={font.width(36)} allowDecimals={false} domain={[0, (max: number) => Math.max(4, Math.ceil(max))]} />
        <Tooltip
          cursor={{ fill: "#eef3f9" }}
          content={
            <ChartTooltip<Row>
              describe={(r) => ({
                title: r.name,
                lines: [
                  r.average === null
                    ? { value: NOT_RECORDED }
                    : { value: amount(r.average), label: daily ? undefined : `average over ${r.days} days`, color: chart.series },
                ],
              })}
            />
          }
        />
        <Bar dataKey="average" fill={chart.series} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
          {/* With seven days there is room to label each one, which also tells 0 apart from a gap. */}
          {rows.length <= 7 && <LabelList dataKey="average" position="top" {...font.label} />}
        </Bar>
      </BarChart>
    );
  } else if (daily) {
    table = { headers: ["Day", "Answer"], cells: (r) => [r.label ?? NOT_RECORDED] };
    body = (
      <LineChart data={rows} margin={chartMargin} accessibilityLayer>
        {grid}
        {axis}
        <YAxis
          type="number"
          domain={[options[0]?.rank ?? 1, options.at(-1)?.rank ?? 1]}
          ticks={options.map((o) => o.rank)}
          interval={0}
          padding={{ top: 14, bottom: 14 }}
          tickFormatter={(rank: number) => {
            const option = options.find((o) => o.rank === rank);
            return option ? short(option) : "";
          }}
          tick={font.tick}
          tickLine={false}
          axisLine={false}
          width={font.width(128)}
        />
        <Tooltip
          cursor={{ stroke: chart.axis }}
          content={
            <ChartTooltip<Row>
              describe={(r) => ({ title: r.name, lines: [{ value: r.label ?? NOT_RECORDED, color: r.label ? chart.series : undefined }] })}
            />
          }
        />
        {/* The line joins neighbouring days only: a missing day leaves a gap. */}
        <Line
          dataKey="rank"
          type="linear"
          connectNulls={false}
          stroke={chart.series}
          strokeWidth={2}
          dot={{ r: rows.length <= 7 ? 7 : 5, fill: chart.series, stroke: chart.surface, strokeWidth: 2 }}
          activeDot={{ r: 9, fill: chart.series, stroke: chart.surface, strokeWidth: 2 }}
          isAnimationActive={false}
        />
      </LineChart>
    );
  } else {
    note = `Each bar shows how many days had each answer in one ${frame.bucket_size}.`;
    legend = options.map((o, i) => ({ label: short(o), color: colors[i] }));
    table = {
      headers: ["Time", ...options.map(short)],
      cells: (r) => options.map((o) => (r.days === 0 ? "–" : String(count(r, o)))),
    };
    body = (
      <BarChart data={rows} margin={chartMargin} accessibilityLayer>
        {grid}
        {axis}
        <YAxis tick={font.tick} tickLine={false} axisLine={false} width={font.width(36)} allowDecimals={false} />
        <Tooltip
          cursor={{ fill: "#eef3f9" }}
          content={
            <ChartTooltip<Row>
              describe={(r) => ({
                title: r.name,
                lines:
                  r.days === 0
                    ? [{ value: NOT_RECORDED }]
                    : options
                        .map((o, i) => ({ value: `${count(r, o)} days`, label: short(o), color: colors[i], n: count(r, o) }))
                        .filter((x) => x.n > 0),
              })}
            />
          }
        />
        {options.map((o, i) => (
          <Bar key={o.value} dataKey={`count_${o.value}`} stackId="answers" fill={colors[i]} stroke={chart.surface} strokeWidth={1} maxBarSize={24} isAnimationActive={false} />
        ))}
      </BarChart>
    );
  }

  const { summary } = trend;
  return (
    <ChartCard
      title={trend.short_title}
      question={trend.question_text}
      isEmpty={summary.recorded_days === 0}
      legend={legend}
      note={note}
      table={{ headers: table.headers, rows: rows.map((r) => ({ name: r.name, cells: table.cells(r) })) }}
      summary={
        <>
          <p>
            <strong>{summaryText(trend)}</strong> (recorded on {summary.recorded_days}{" "}
            {summary.recorded_days === 1 ? "day" : "days"}
            {isNumber && summary.lowest !== summary.highest && `, from ${summary.lowest} to ${summary.highest}`})
          </p>
          <p className="text-muted">
            {trend.comparison ??
              `Not enough days recorded to compare with the time before. ${frame.minimum_records} days are needed in each.`}
          </p>
        </>
      }
    >
      {body}
    </ChartCard>
  );
}
