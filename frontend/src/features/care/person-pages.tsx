"use client";

import { CareHistoryPage } from "@/features/history/history-page";
import { usePerson } from "@/hooks/use-person";
import type { IsoDate } from "@/lib/dates";
import { DetailsPage } from "./details-page";
import { OverviewPage } from "./overview-page";

/** The pages that only caregivers have. PersonFrame has already found the person. */

export function CareOverviewPage() {
  const person = usePerson();
  return person && <OverviewPage person={person} />;
}

export function CareCheckinsPage({ date }: { date?: IsoDate }) {
  const person = usePerson();
  return person && <CareHistoryPage person={person} date={date} />;
}

export function CareDetailsPage() {
  const person = usePerson();
  return person && <DetailsPage person={person} />;
}
