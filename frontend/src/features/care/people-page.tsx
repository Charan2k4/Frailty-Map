"use client";

import { ArrowRight, HeartHandshake, KeyRound, UserRound } from "lucide-react";
import { useState } from "react";
import { Button, LinkButton } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { Alert, QueryView, SaveError } from "@/components/ui/feedback";
import { Field } from "@/components/ui/field";
import { useCareChanges, useCarePeople, useSession } from "@/hooks/queries";
import { formatDate } from "@/lib/dates";
import type { CarePerson, MyRequest } from "@/types/api";
import { LastCheckin } from "./last-checkin";

/** The caregiver's first page: everybody who shares records with this account. */
export function PeoplePage() {
  const people = useCarePeople();
  const { data: session } = useSession();
  return (
    <>
      <PageHeader title="People I care for">You see only what each person has chosen to share with you.</PageHeader>
      <QueryView query={people} loadingLabel="Loading…">
        {(data) => (
          <div className="space-y-5">
            {data.people.length > 0 ? (
              <ul className="space-y-4">
                {data.people.map((person) => (
                  <PersonCard key={person.id} person={person} />
                ))}
              </ul>
            ) : (
              <Alert>
                <p className="text-lg font-semibold">Nobody shares their records with you yet.</p>
                <p className="text-lg">Ask the person you care for to make a code, then type it in below.</p>
                {session?.profile.role === "elderly" && (
                  <LinkButton variant="secondary" className="mt-3" href="/caregivers">
                    I want to share my own records
                  </LinkButton>
                )}
              </Alert>
            )}
            <Requests requests={data.requests} />
            <AddPerson />
          </div>
        )}
      </QueryView>
    </>
  );
}

function PersonCard({ person }: { person: CarePerson }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-4 sm:p-6">
      <div className="flex min-w-0 flex-1 basis-64 items-start gap-4">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
          <UserRound aria-hidden className="size-8" />
        </span>
        <div className="min-w-0">
          <h2 className="text-xl font-bold">{person.full_name || "No name yet"}</h2>
          {person.relationship && <p className="text-lg text-muted">{person.relationship}</p>}
          <LastCheckin person={person} />
          {person.attention_count > 0 && (
            <p className="mt-1 flex items-center gap-2 text-lg font-semibold text-notice">
              <HeartHandshake aria-hidden className="size-6 shrink-0" />
              {person.attention_count === 1 ? "1 thing to look at" : `${person.attention_count} things to look at`}
            </p>
          )}
        </div>
      </div>
      <LinkButton href={`/caregiver/${person.id}`} aria-label={`Open ${person.full_name}`}>
        Open <ArrowRight aria-hidden className="size-6" />
      </LinkButton>
    </li>
  );
}

function Requests({ requests }: { requests: MyRequest[] }) {
  const { withdraw } = useCareChanges();
  const waiting = requests.filter((r) => r.status === "pending");
  const refused = requests.filter((r) => r.status === "rejected");
  if (waiting.length + refused.length === 0) return null;
  return (
    <Card title="My requests">
      <ul className="space-y-3 text-lg">
        {waiting.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-4">
            <span>
              <strong>Waiting for an answer.</strong> Sent on {formatDate(r.created_at.slice(0, 10))}.
            </span>
            <Button variant="secondary" busy={withdraw.isPending} onClick={() => withdraw.mutate(r.id)}>
              Take back
            </Button>
          </li>
        ))}
        {refused.map((r) => (
          <li key={r.id} className="rounded-xl border border-line p-4">
            Your request from {formatDate(r.created_at.slice(0, 10))} was not accepted.
          </li>
        ))}
      </ul>
      <SaveError error={withdraw.error} />
    </Card>
  );
}

function AddPerson() {
  const { ask } = useCareChanges();
  const [code, setCode] = useState("");
  const [relationship, setRelationship] = useState("");
  return (
    <Card title="Add someone" icon={KeyRound}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          ask.mutate(
            { code: code.trim(), relationship: relationship.trim() || null },
            {
              onSuccess: () => {
                setCode("");
                setRelationship("");
              },
            },
          );
        }}
      >
        <Field
          label="Their code"
          hint="They can make one under My caregivers."
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={40}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <Field
          label="How are you related?"
          hint="For example: daughter, neighbour, nurse"
          optional
          maxLength={60}
          value={relationship}
          onChange={(e) => setRelationship(e.target.value)}
        />
        <SaveError error={ask.error} />
        {ask.isSuccess && (
          <Alert tone="good">
            <p className="text-lg">Your request is sent. You can see their records once they say yes.</p>
          </Alert>
        )}
        <Button type="submit" busy={ask.isPending}>
          Send request
        </Button>
      </form>
    </Card>
  );
}
