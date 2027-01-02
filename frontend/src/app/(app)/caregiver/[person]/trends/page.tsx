import type { Metadata } from "next";
import { TrendsPage } from "@/features/trends/trends-page";

export const metadata: Metadata = { title: "Health trends" };

export default function Page() {
  return <TrendsPage />;
}
