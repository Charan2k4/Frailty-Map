"use client";

import { FileHeart, HeartPulse, Phone, Pill, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { QueryView, SaveError } from "@/components/ui/feedback";
import { PhoneLink } from "@/components/ui/phone-link";
import { MedicineDetails } from "@/features/medicines/my-medicines";
import { historyTypes } from "@/features/profile/profile-page";
import { useCareChanges, useCareMedicines, useMedicalDetails } from "@/hooks/queries";
import { firstName } from "@/hooks/use-person";
import { formatDate } from "@/lib/dates";
import { labelOf } from "@/lib/options";
import type { CarePerson } from "@/types/api";

export function DetailsPage({ person }: { person: CarePerson }) {
  const facts = [
    ["Name", person.full_name],
    ["Age", person.age],
    ["Phone", person.phone && <PhoneLink key="phone" number={person.phone} />],
    ["You are their", person.relationship],
    ["Sharing with you since", formatDate(person.approved_at.slice(0, 10), "plain")],
  ];
  return (
    <>
      <PageHeader title="Details" />
      <div className="space-y-5">
        <Card title="About" icon={UserRound}>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {facts.map(([label, value]) => (
              <div key={label as string}>
                <dt className="text-muted">{label}</dt>
                <dd className="text-lg font-semibold wrap-anywhere">{value ?? <span className="font-normal text-muted">Not added</span>}</dd>
              </div>
            ))}
          </dl>
        </Card>
        {person.sharing.share_medicines && <Medicines person={person} />}
        {person.sharing.share_medical ? (
          <Medical person={person} />
        ) : (
          <p className="text-lg text-muted">Medical conditions, history and emergency contacts are not shared with you.</p>
        )}
        <StopCaring person={person} />
      </div>
    </>
  );
}

function List<T extends { id: string }>({ items, empty, children }: { items: T[]; empty: string; children: (item: T) => React.ReactNode }) {
  if (items.length === 0) return <p className="text-lg text-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-line">
      {items.map((item) => (
        <li key={item.id} className="py-3">
          {children(item)}
        </li>
      ))}
    </ul>
  );
}

function Medicines({ person }: { person: CarePerson }) {
  const medicines = useCareMedicines(person.id);
  return (
    <Card title="Medicines" icon={Pill}>
      <QueryView query={medicines}>
        {(items) => (
          <List items={items} empty="No medicines added.">
            {(m) => <MedicineDetails medicine={m} />}
          </List>
        )}
      </QueryView>
    </Card>
  );
}

function Medical({ person }: { person: CarePerson }) {
  const details = useMedicalDetails(person.id);
  return (
    <QueryView query={details}>
      {({ conditions, history, emergency_contacts }) => (
        <>
          <Card title="Medical conditions" icon={HeartPulse}>
            <List items={conditions} empty="No conditions added.">
              {(c) => (
                <>
                  <p className="text-lg font-bold">{c.name}</p>
                  <p className="text-lg text-muted">{[c.diagnosed_year && `Since ${c.diagnosed_year}`, c.notes].filter(Boolean).join(" · ")}</p>
                </>
              )}
            </List>
          </Card>
          <Card title="Medical history" icon={FileHeart}>
            <List items={history} empty="Nothing added.">
              {(h) => (
                <>
                  <p className="text-lg font-bold">{h.title}</p>
                  <p className="text-lg text-muted">
                    {[labelOf(historyTypes, h.event_type), h.event_date && formatDate(h.event_date, "plain"), h.notes].filter(Boolean).join(" · ")}
                  </p>
                </>
              )}
            </List>
          </Card>
          <Card title="Emergency contacts" icon={Phone}>
            <List items={emergency_contacts} empty="No contacts added.">
              {(c) => (
                <>
                  <p className="text-lg font-bold">{c.name}</p>
                  {c.relationship && <p className="text-lg text-muted">{c.relationship}</p>}
                  <PhoneLink number={c.phone} />
                </>
              )}
            </List>
          </Card>
        </>
      )}
    </QueryView>
  );
}

function StopCaring({ person }: { person: CarePerson }) {
  const { leave } = useCareChanges();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const name = firstName(person.full_name);
  if (!asking) {
    return (
      <Button variant="danger" onClick={() => setAsking(true)}>
        Stop seeing {name}’s records
      </Button>
    );
  }
  return (
    <div role="alertdialog" aria-label="Stop seeing these records" className="rounded-xl bg-danger-soft p-4">
      <p className="text-lg font-semibold">Stop seeing {name}’s records? You would need a new code to see them again.</p>
      <SaveError error={leave.error} />
      <div className="mt-3 flex flex-wrap gap-3">
        <Button variant="danger" busy={leave.isPending} onClick={() => leave.mutate(person.id, { onSuccess: () => router.replace("/caregiver") })}>
          Yes, stop
        </Button>
        <Button variant="secondary" autoFocus onClick={() => setAsking(false)}>
          No, go back
        </Button>
      </div>
    </div>
  );
}
