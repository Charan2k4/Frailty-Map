import type { Metadata } from "next";
import { HistoryPage } from "@/features/history/history-page";
import { parseDateParam } from "@/lib/dates";

export const metadata: Metadata = { title: "Past check-ins" };

export default async function Page({ searchParams }: { searchParams: Promise<{ date?: string | string[] }> }) {
  const date = parseDateParam((await searchParams).date);
  return <HistoryPage key={date} date={date} />;
}
