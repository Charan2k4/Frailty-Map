"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LinkButton } from "@/components/ui/button";
import { Alert, QueryView } from "@/components/ui/feedback";
import { useCarePeople } from "@/hooks/queries";
import { PersonContext } from "@/hooks/use-person";
import { cx } from "@/lib/cx";
import type { CarePerson } from "@/types/api";
import { LastCheckin } from "./last-checkin";

/** Header and tabs around every page about one person. When access ends, the records disappear from here at once. */
export function PersonFrame({ id, children }: { id: string; children: React.ReactNode }) {
  const people = useCarePeople();
  return (
    <QueryView query={people} loadingLabel="Loading…">
      {(data) => {
        const person = data.people.find((p) => p.id === id);
        if (!person) {
          return (
            <Alert tone="notice">
              <h1 className="text-xl font-bold">You cannot see this person’s records</h1>
              <p className="text-lg">They have not been shared with you, or the person has stopped sharing.</p>
              <LinkButton variant="secondary" className="mt-3" href="/caregiver">
                People I care for
              </LinkButton>
            </Alert>
          );
        }
        return (
          <PersonContext value={person}>
            <PersonHeader person={person} />
            {children}
          </PersonContext>
        );
      }}
    </QueryView>
  );
}

function PersonHeader({ person }: { person: CarePerson }) {
  const pathname = usePathname();
  const base = `/caregiver/${person.id}`;
  const { share_checkins, share_schedule } = person.sharing;
  const tabs = [
    { href: base, label: "Overview" },
    share_checkins && { href: `${base}/trends`, label: "Health trends" },
    share_checkins && { href: `${base}/check-ins`, label: "Check-ins" },
    share_schedule && { href: `${base}/schedule`, label: "Schedule" },
    { href: `${base}/details`, label: "Details" },
  ].filter((tab) => tab !== false);
  return (
    <div className="mb-6 rounded-2xl border border-line bg-surface p-4 sm:p-6">
      <Link href="/caregiver" className="inline-flex min-h-12 items-center gap-2 font-semibold text-primary underline underline-offset-4">
        <ArrowLeft aria-hidden className="size-5" /> All people
      </Link>
      <p className="text-2xl font-bold">
        {person.full_name}
        {person.relationship && <span className="text-lg font-normal text-muted"> · {person.relationship}</span>}
      </p>
      <LastCheckin person={person} />
      <nav aria-label={`Records of ${person.full_name}`} className="mt-4">
        <ul className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {tabs.map(({ href, label }) => {
            const current = pathname === href;
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={current ? "page" : undefined}
                  className={cx(
                    "flex min-h-13 items-center justify-center rounded-xl border-2 px-4 text-center font-semibold leading-tight",
                    current ? "border-primary bg-primary text-white" : "border-primary bg-surface text-primary hover:bg-primary-soft",
                  )}
                >
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
