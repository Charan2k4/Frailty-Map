import type { Metadata } from "next";
import { CheckinPage } from "@/features/checkin/checkin-page";
import { parseDateParam } from "@/lib/dates";

export const metadata: Metadata = { title: "Daily check-in" };

export default async function Page({ searchParams }: { searchParams: Promise<{ date?: string | string[] }> }) {
  const date = parseDateParam((await searchParams).date);
  return <CheckinPage key={date} date={date} />;
}
