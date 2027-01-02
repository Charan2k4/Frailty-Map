import type { Metadata } from "next";
import { PeoplePage } from "@/features/care/people-page";

export const metadata: Metadata = { title: "People I care for" };

export default function Page() {
  return <PeoplePage />;
}
