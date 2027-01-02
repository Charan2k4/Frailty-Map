import type { Metadata } from "next";
import { CareDetailsPage } from "@/features/care/person-pages";

export const metadata: Metadata = { title: "Details" };

export default function Page() {
  return <CareDetailsPage />;
}
