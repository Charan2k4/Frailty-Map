import type { Metadata } from "next";
import { SchedulePage } from "@/features/schedule/schedule-page";

export const metadata: Metadata = { title: "My schedule" };

export default function Page() {
  return <SchedulePage />;
}
