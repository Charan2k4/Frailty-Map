"use client";

import { FileHeart, HeartPulse, LogOut, Phone, Pill, UserRound } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { QueryView, SaveError } from "@/components/ui/feedback";
import { Field, SelectField } from "@/components/ui/field";
import { optionalText, RecordList } from "@/components/ui/record-list";
import { timeSlots } from "@/features/medicines/medicine-checklist";
import { useMedicationChanges, useMedications, useProfile, useRecordList, useUpdateProfile } from "@/hooks/queries";
import { signOut } from "@/lib/api-client";
import { formatDate, toIso } from "@/lib/dates";
import { conditionService, contactService, historyService } from "@/services";
import type { Gender, HistoryType, Profile, TimeSlot } from "@/types/api";

const genders: { value: Gender; label: string }[] = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

const historyTypes: { value: HistoryType; label: string }[] = [
  { value: "surgery", label: "Operation" },
  { value: "hospital_stay", label: "Hospital stay" },
  { value: "fall", label: "Fall" },
  { value: "injury", label: "Injury" },
  { value: "allergy", label: "Allergy" },
  { value: "other", label: "Other" },
];

const labelOf = (options: { value: string; label: string }[], value: string | null) =>
  options.find((o) => o.value === value)?.label;

export function ProfilePage() {
  return (
    <>
      <PageHeader title="My profile" />
      <div className="space-y-5">
        <PersonalDetails />
        <Medicines />
        <Conditions />
        <MedicalHistory />
        <Contacts />
        <Button variant="secondary" className="w-full" onClick={() => void signOut()}>
          <LogOut aria-hidden className="size-6" /> Sign out
        </Button>
      </div>
    </>
  );
}

function PersonalDetails() {
  const profile = useProfile();
  const [editing, setEditing] = useState(false);
  return (
    <Card
      title="About me"
      icon={UserRound}
      aside={
        profile.data &&
        !editing && (
          <Button variant="quiet" aria-label="Change my details" onClick={() => setEditing(true)}>
            Change
          </Button>
        )
      }
    >
      <QueryView query={profile}>
        {(p) => (editing ? <DetailsForm profile={p} onClose={() => setEditing(false)} /> : <Details profile={p} />)}
      </QueryView>
    </Card>
  );
}

function Details({ profile }: { profile: Profile }) {
  const rows = [
    ["Name", profile.full_name],
    ["Age", profile.age],
    ["Date of birth", profile.date_of_birth && formatDate(profile.date_of_birth, "plain")],
    ["Gender", labelOf(genders, profile.gender)],
    ["Phone", profile.phone],
    ["Email", profile.email],
  ];
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-muted">{label}</dt>
          <dd className="text-lg font-semibold break-words">{value ?? <span className="font-normal text-muted">Not added</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

function DetailsForm({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const update = useUpdateProfile();
  const [name, setName] = useState(profile.full_name);
  const [born, setBorn] = useState(profile.date_of_birth ?? "");
  const [gender, setGender] = useState<string>(profile.gender ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        update.mutate(
          {
            full_name: name.trim(),
            date_of_birth: born || null,
            gender: (gender || null) as Gender | null,
            phone: phone.trim() || null,
          },
          { onSuccess: onClose },
        );
      }}
    >
      <Field label="Name" autoComplete="name" required pattern=".*\S.*" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      <Field label="Date of birth" type="date" optional min="1900-01-01" max={toIso(new Date())} value={born} onChange={(e) => setBorn(e.target.value)} />
      <SelectField
        label="Gender"
        optional
        options={[{ value: "", label: "Choose one" }, ...genders]}
        value={gender}
        onChange={(e) => setGender(e.target.value)}
      />
      <Field label="Phone" type="tel" autoComplete="tel" optional maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} />
      <SaveError error={update.error} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" busy={update.isPending}>
          Save changes
        </Button>
        <Button variant="secondary" disabled={update.isPending} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Medicines() {
  const query = useMedications();
  const changes = useMedicationChanges();
  return (
    <div id="medicines">
      <Card title="My medicines" icon={Pill}>
        <RecordList
          noun="medicine"
          emptyText="No medicines added yet."
          query={query}
          {...changes}
          fields={[
            { name: "name", label: "Name of medicine", required: true, maxLength: 160 },
            { name: "dosage", label: "Dose", hint: "For example: 1 tablet", maxLength: 80 },
            { name: "times", label: "When do you take it?", hint: "Leave empty if you take it only when needed.", type: "checkboxes", options: timeSlots },
            { name: "instructions", label: "Instructions", hint: "For example: after food", maxLength: 300 },
          ]}
          blank={{ name: "", dosage: "", times: [], instructions: "" }}
          toForm={(m) => ({ name: m.name, dosage: m.dosage ?? "", times: m.times, instructions: m.instructions ?? "" })}
          toInput={(v) => ({
            name: (v.name as string).trim(),
            dosage: optionalText(v, "dosage"),
            instructions: optionalText(v, "instructions"),
            times: v.times as TimeSlot[],
          })}
          itemName={(m) => m.name}
          removeWarning="It will leave your daily list. Past records are kept."
          renderItem={(m) => (
            <>
              <p className="text-lg font-bold">{m.name}</p>
              <p className="text-lg text-muted">
                {[
                  m.dosage,
                  m.times.length ? m.times.map((t) => labelOf(timeSlots, t)).join(", ") : "Only when needed",
                  m.instructions,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </>
          )}
        />
      </Card>
    </div>
  );
}

function Conditions() {
  const thisYear = String(new Date().getFullYear());
  return (
    <Card title="Medical conditions" icon={HeartPulse}>
      <RecordList
        noun="condition"
        emptyText="No conditions added yet."
        {...useRecordList(conditionService)}
        fields={[
          { name: "name", label: "Condition", required: true, maxLength: 160 },
          { name: "diagnosed_year", label: "Year it was found", type: "number", min: "1900", max: thisYear },
          { name: "notes", label: "Notes", maxLength: 1000 },
        ]}
        blank={{ name: "", diagnosed_year: "", notes: "" }}
        toForm={(c) => ({ name: c.name, diagnosed_year: c.diagnosed_year?.toString() ?? "", notes: c.notes ?? "" })}
        toInput={(v) => ({
          name: (v.name as string).trim(),
          diagnosed_year: v.diagnosed_year ? Number(v.diagnosed_year) : null,
          notes: optionalText(v, "notes"),
        })}
        itemName={(c) => c.name}
        renderItem={(c) => (
          <>
            <p className="text-lg font-bold">{c.name}</p>
            {c.diagnosed_year && <p className="text-lg text-muted">Since {c.diagnosed_year}</p>}
            {c.notes && <p className="text-lg text-muted">{c.notes}</p>}
          </>
        )}
      />
    </Card>
  );
}

function MedicalHistory() {
  return (
    <Card title="Medical history" icon={FileHeart}>
      <RecordList
        noun="event"
        emptyText="Add operations, hospital stays, falls or allergies."
        {...useRecordList(historyService)}
        fields={[
          { name: "event_type", label: "What kind?", type: "select", options: historyTypes },
          { name: "title", label: "What happened?", required: true, maxLength: 160 },
          { name: "event_date", label: "When?", type: "date", min: "1900-01-01", max: toIso(new Date()) },
          { name: "notes", label: "Notes", maxLength: 1000 },
        ]}
        blank={{ event_type: "surgery", title: "", event_date: "", notes: "" }}
        toForm={(h) => ({ event_type: h.event_type, title: h.title, event_date: h.event_date ?? "", notes: h.notes ?? "" })}
        toInput={(v) => ({
          event_type: v.event_type as HistoryType,
          title: (v.title as string).trim(),
          event_date: optionalText(v, "event_date"),
          notes: optionalText(v, "notes"),
        })}
        itemName={(h) => h.title}
        renderItem={(h) => (
          <>
            <p className="text-lg font-bold">{h.title}</p>
            <p className="text-lg text-muted">
              {[labelOf(historyTypes, h.event_type), h.event_date && formatDate(h.event_date, "plain")].filter(Boolean).join(" · ")}
            </p>
            {h.notes && <p className="text-lg text-muted">{h.notes}</p>}
          </>
        )}
      />
    </Card>
  );
}

function Contacts() {
  return (
    <Card title="Emergency contacts" icon={Phone}>
      <RecordList
        noun="contact"
        emptyText="No emergency contacts added yet."
        {...useRecordList(contactService)}
        fields={[
          { name: "name", label: "Name", required: true, maxLength: 120 },
          { name: "relationship", label: "Who are they?", hint: "For example: daughter", maxLength: 60 },
          { name: "phone", label: "Phone number", type: "tel", required: true, maxLength: 30 },
        ]}
        blank={{ name: "", relationship: "", phone: "" }}
        toForm={(c) => ({ name: c.name, relationship: c.relationship ?? "", phone: c.phone })}
        toInput={(v) => ({
          name: (v.name as string).trim(),
          relationship: optionalText(v, "relationship"),
          phone: (v.phone as string).trim(),
        })}
        itemName={(c) => c.name}
        renderItem={(c) => (
          <>
            <p className="text-lg font-bold">{c.name}</p>
            {c.relationship && <p className="text-lg text-muted">{c.relationship}</p>}
            <a className="text-lg font-semibold text-primary underline underline-offset-4" href={`tel:${c.phone.replace(/[^\d+]/g, "")}`}>
              {c.phone}
            </a>
          </>
        )}
      />
    </Card>
  );
}
