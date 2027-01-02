import type { Metadata } from "next";
import { CareCheckinsPage } from "@/features/care/person-pages";
import { parseDateParam } from "@/lib/dates";

export const metadata: Metadata = { title: "Check-ins" };

export default async function Page({ searchParams }: { searchParams: Promise<{ date?: string | string[] }> }) {
  const date = parseDateParam((await searchParams).date);
  return <CareCheckinsPage key={date} date={date} />;
}
