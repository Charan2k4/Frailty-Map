import type { Metadata } from "next";
import { CareOverviewPage } from "@/features/care/person-pages";

export const metadata: Metadata = { title: "Overview" };

export default function Page() {
  return <CareOverviewPage />;
}
