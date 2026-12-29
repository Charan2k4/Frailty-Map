import type { Metadata } from "next";
import { TrendsPage } from "@/features/trends/trends-page";

export const metadata: Metadata = { title: "Health trends" };

export default async function Page({ searchParams }: { searchParams: Promise<{ area?: string | string[] }> }) {
  const { area } = await searchParams;
  return <TrendsPage area={typeof area === "string" ? area : undefined} />;
}
