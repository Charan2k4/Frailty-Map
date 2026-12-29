import type { QuestionTrend } from "@/types/api";

const trimStop = (text: string) => text.replace(/\.$/, "");

/** Short summary of recorded answers, or "Nothing recorded". Never treats a missing day as zero. */
export function summaryText({ summary, unit }: Pick<QuestionTrend, "summary" | "unit">): string {
  if (summary.recorded_days === 0) return "Nothing recorded";
  if (summary.average !== null) return `Average ${summary.average} ${unit ?? ""}`.trim();
  const labels = summary.most_common.map((a) => trimStop(a.label));
  if (labels.length > 2) return "Answers varied";
  return `Mostly: ${labels.join(" / ")}`;
}
