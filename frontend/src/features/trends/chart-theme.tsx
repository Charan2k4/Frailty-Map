import { formatDate } from "@/lib/dates";
import type { Bucket, BucketSize } from "@/types/api";

/** Chart colours. Checked for colour-blind safety; every chart also has a table view. */
export const chart = {
  series: "#257de0",
  skipped: "#f47230",
  missing: "#c2c8d0",
  grid: "#e3e8ee",
  axis: "#b3bdca",
  text: "#44526a",
  surface: "#ffffff",
};

const ramps: Record<number, string[]> = {
  1: ["#257de0"],
  2: ["#84b9f3", "#0e3d7e"],
  3: ["#84b9f3", "#257de0", "#0e3d7e"],
  4: ["#84b9f3", "#338ced", "#1b64be", "#0e3d7e"],
};

/** One hue, light to dark, following the order of the answers. */
export function orderedColors(count: number): string[] {
  return ramps[count] ?? Array.from({ length: count }, (_, i) => ramps[4][Math.min(3, Math.floor((i * 4) / count))]);
}

export const tick = { fill: chart.text, fontSize: 15 };

/** "Tue" on wide screens and "Tu" on phones, where seven full names would touch. */
function WeekdayTick({ x, y, payload }: { x?: number | string; y?: number | string; payload?: { value: string } }) {
  const name = payload?.value ?? "";
  return (
    <text x={x} y={y} dy="0.71em" textAnchor="middle" fill={chart.text} fontSize={tick.fontSize}>
      {name.slice(0, 2)}
      <tspan className="max-sm:hidden">{name.slice(2)}</tspan>
    </text>
  );
}

/** Seven days show every weekday; longer periods skip some so that labels never touch. */
export const timeAxis = (count: number) => ({
  dataKey: "tick",
  tickLine: false,
  axisLine: { stroke: chart.axis },
  ...(count <= 7 ? { tick: <WeekdayTick />, interval: 0 } : { tick, minTickGap: 16 }),
});

export const gapNote = (size: BucketSize) => `Gaps are ${size}s with nothing recorded.`;

export const chartMargin = { top: 20, right: 12, bottom: 4, left: 0 };

export function bucketTick(bucket: Bucket, size: BucketSize, count: number): string {
  if (size === "month") return formatDate(bucket.start, "month");
  if (size === "day" && count <= 7) return formatDate(bucket.start, "weekday");
  return formatDate(bucket.start, "short");
}

export function bucketName(bucket: Bucket, size: BucketSize): string {
  if (size === "month") return formatDate(bucket.start, "monthYear");
  if (size === "day") return formatDate(bucket.start);
  return `${formatDate(bucket.start, "short")} to ${formatDate(bucket.end, "short")}`;
}
