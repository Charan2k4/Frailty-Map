import { useSyncExternalStore } from "react";
import { useTextSize } from "@/hooks/use-text-size";
import { formatDate } from "@/lib/dates";
import { textSizes } from "@/lib/text-size";
import type { Bucket, BucketSize } from "@/types/api";

/** Chart colours. Checked for contrast on white and for colour-blind safety. */
export const chart = {
  series: "#257de0",
  skipped: "#d9560f",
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

const wideScreen = {
  subscribe: (changed: () => void) => {
    window.addEventListener("resize", changed);
    return () => window.removeEventListener("resize", changed);
  },
  get: () => window.innerWidth >= 640,
};

/**
 * Charts are drawn in pixels, so their text has to follow the text size setting by itself.
 * On a phone it stays at the medium size, because larger labels would leave no room for the chart.
 */
export function useChartText() {
  const size = useTextSize();
  const wide = useSyncExternalStore(wideScreen.subscribe, wideScreen.get, () => true);
  const chosen = textSizes.find((s) => s.value === size)?.scale ?? 1;
  const scale = wide ? chosen : Math.min(1, chosen);
  const tick = { fill: chart.text, fontSize: Math.round(15 * scale) };
  return {
    tick,
    /** Text at the top of a bar. */
    label: { fill: chart.text, fontSize: tick.fontSize + 1, fontWeight: 700 },
    width: (normal: number) => Math.round(normal * scale),
  };
}
type Tick = ReturnType<typeof useChartText>["tick"];

/** "Tue" on wide screens and "Tu" on phones, where seven full names would touch. */
function WeekdayTick({ x, y, payload, font }: { x?: number | string; y?: number | string; payload?: { value: string }; font: Tick }) {
  const name = payload?.value ?? "";
  return (
    <text x={x} y={y} dy="0.71em" textAnchor="middle" {...font}>
      {name.slice(0, 2)}
      <tspan className="max-sm:hidden">{name.slice(2)}</tspan>
    </text>
  );
}

/** Seven days show every weekday; longer periods skip some so that labels never touch. */
export const timeAxis = (count: number, tick: Tick) => ({
  dataKey: "tick",
  tickLine: false,
  axisLine: { stroke: chart.axis },
  ...(count <= 7 ? { tick: <WeekdayTick font={tick} />, interval: 0 } : { tick, minTickGap: 16 }),
});

export const gapNote = (size: BucketSize) => `Gaps are ${size}s with nothing recorded.`;

export const chartMargin = { top: 20, right: 24, bottom: 4, left: 0 };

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
