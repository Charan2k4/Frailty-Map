import type { Metadata } from "next";
import { CaregiversPage } from "@/features/caregivers/caregivers-page";

export const metadata: Metadata = { title: "My caregivers" };

export default function Page() {
  return <CaregiversPage />;
}
