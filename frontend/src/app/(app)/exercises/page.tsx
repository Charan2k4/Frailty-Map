import type { Metadata } from "next";
import { ExercisesPage } from "@/features/exercises/exercises-page";

export const metadata: Metadata = { title: "My exercises" };

export default function Page() {
  return <ExercisesPage />;
}
