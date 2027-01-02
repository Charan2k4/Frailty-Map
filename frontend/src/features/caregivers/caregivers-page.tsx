"use client";

import { Check, Copy, HandHeart, KeyRound, UserRoundCheck } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { Alert, QueryView, SaveError } from "@/components/ui/feedback";
import { CheckboxGroup } from "@/components/ui/field";
import { useCaregiverChanges, useCaregivers } from "@/hooks/queries";
import { formatTimestamp } from "@/lib/dates";
import type { AccessRequest, Caregiver, Caregivers, Sharing } from "@/types/api";
import { sharingOptions, suggestedSharing, toList, toSharing } from "./sharing";

/** Where a person decides who may see their records, and what. */
export function CaregiversPage() {
  const caregivers = useCaregivers();
  return (
    <>
      <PageHeader title="My caregivers">You decide who can see your records. You can change your mind at any time.</PageHeader>
      <QueryView query={caregivers}>
        {(data) => (
          <div className="space-y-5">
            {data.requests.map((request) => (
              <RequestCard key={request.id} request={request} />
            ))}
            <Card title="People who can see my records" icon={UserRoundCheck}>
              {data.caregivers.length > 0 ? (
                <ul className="space-y-3">
                  {data.caregivers.map((caregiver) => (
                    <CaregiverItem key={caregiver.id} caregiver={caregiver} />
                  ))}
                </ul>
              ) : (
                <p className="text-lg text-muted">Nobody yet. Only you can see your records.</p>
              )}
            </Card>
            <InviteCard invitation={data.invitation} />
          </div>
        )}
      </QueryView>
    </>
  );
}

function SharingChoice({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) {
  return (
    <CheckboxGroup
      wide
      legend="What may they see?"
      options={sharingOptions.filter((o) => o.value !== "can_manage_schedule" || value.includes("share_schedule"))}
      value={value}
      onChange={onChange}
    />
  );
}

const who = (person: { caregiver_name: string; relationship: string | null }) =>
  person.relationship ? `${person.caregiver_name} (${person.relationship})` : person.caregiver_name;

function RequestCard({ request }: { request: AccessRequest }) {
  const { approve, reject } = useCaregiverChanges();
  const [chosen, setChosen] = useState<string[]>(suggestedSharing);
  const busy = approve.isPending || reject.isPending;
  return (
    <section aria-label={`Request from ${request.caregiver_name}`} className="space-y-4 rounded-2xl border-2 border-primary bg-primary-soft p-4 sm:p-6">
      <div className="flex items-start gap-3">
        <HandHeart aria-hidden className="mt-1 size-8 shrink-0 text-primary" />
        <div className="min-w-0">
          <h2 className="text-xl font-bold">{who(request)} would like to see your records</h2>
          {request.caregiver_email && <p className="text-lg wrap-anywhere">{request.caregiver_email}</p>}
          <p className="text-lg text-muted">Say yes only if you know this person.</p>
        </div>
      </div>
      <SharingChoice value={chosen} onChange={setChosen} />
      <SaveError error={approve.error ?? reject.error} />
      <div className="flex flex-wrap gap-3">
        <Button
          busy={approve.isPending}
          disabled={busy || chosen.length === 0}
          onClick={() => approve.mutate({ id: request.id, sharing: toSharing(chosen) })}
        >
          <Check aria-hidden className="size-6" /> Yes, share these
        </Button>
        <Button variant="danger" busy={reject.isPending} disabled={busy} onClick={() => reject.mutate(request.id)}>
          No
        </Button>
      </div>
    </section>
  );
}

function CaregiverItem({ caregiver }: { caregiver: Caregiver }) {
  const { share, end } = useCaregiverChanges();
  const [mode, setMode] = useState<"view" | "change" | "stop">("view");
  const [chosen, setChosen] = useState<string[]>([]);
  const name = caregiver.caregiver_name;
  const shared = toList(caregiver.sharing).map((key: keyof Sharing) => sharingOptions.find((o) => o.value === key)?.label);

  return (
    <li className="rounded-xl border border-line p-4">
      <h3 className="text-lg font-bold">{who(caregiver)}</h3>
      {caregiver.caregiver_email && <p className="text-lg text-muted wrap-anywhere">{caregiver.caregiver_email}</p>}

      {mode === "change" ? (
        <form
          className="mt-3 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            share.mutate({ id: caregiver.id, sharing: toSharing(chosen) }, { onSuccess: () => setMode("view") });
          }}
        >
          <SharingChoice value={chosen} onChange={setChosen} />
          <SaveError error={share.error} />
          <div className="flex flex-wrap gap-3">
            <Button type="submit" busy={share.isPending}>
              Save changes
            </Button>
            <Button variant="secondary" disabled={share.isPending} onClick={() => setMode("view")}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          <p className="mt-2 font-semibold">{shared.length > 0 ? "They can see:" : "Nothing is shared with them right now."}</p>
          <ul className="list-disc pl-6 text-lg">
            {shared.map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
        </>
      )}

      {mode === "view" && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            variant="quiet"
            aria-label={`Change what ${name} can see`}
            onClick={() => {
              setChosen(toList(caregiver.sharing));
              setMode("change");
            }}
          >
            Change
          </Button>
          <Button variant="quietDanger" aria-label={`Stop sharing with ${name}`} onClick={() => setMode("stop")}>
            Stop sharing
          </Button>
        </div>
      )}
      {mode === "stop" && (
        <div className="mt-3 rounded-xl bg-danger-soft p-4" role="alertdialog" aria-label={`Stop sharing with ${name}`}>
          <p className="text-lg font-semibold">Stop sharing with {name}? They will no longer see any of your records, starting now.</p>
          <SaveError error={end.error} />
          <div className="mt-3 flex flex-wrap gap-3">
            <Button variant="danger" busy={end.isPending} onClick={() => end.mutate(caregiver.id)}>
              Yes, stop sharing
            </Button>
            <Button variant="secondary" autoFocus onClick={() => setMode("view")}>
              No, keep sharing
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

function InviteCard({ invitation }: { invitation: Caregivers["invitation"] }) {
  const { invite, cancelInvitation } = useCaregiverChanges();
  const [copied, setCopied] = useState(false);
  // The code itself is only known right after it is made. Only a fingerprint of it is stored.
  const fresh = invitation && invite.data?.expires_at === invitation.expires_at ? invite.data : null;

  const make = () => {
    setCopied(false);
    invite.mutate();
  };
  return (
    <Card title="Let someone see my records" icon={KeyRound}>
      <ol className="mb-4 list-decimal space-y-1 pl-6 text-lg marker:font-bold">
        <li>Make a code and give it to one person you trust.</li>
        <li>They type it in on their own FrailtyMap account.</li>
        <li>You see their name here, and you say yes or no.</li>
      </ol>

      {fresh && (
        <div role="status" className="mb-4 rounded-xl border-2 border-primary bg-primary-soft p-4 text-center">
          <p className="text-lg">Your code</p>
          <p data-testid="invitation-code" className="my-1 text-3xl font-bold tracking-widest break-all">
            {fresh.code}
          </p>
          <p className="text-lg">
            It works once, until {formatTimestamp(fresh.expires_at)}. It is shown only now, so write it down.
          </p>
          <Button
            variant="secondary"
            className="mt-3"
            onClick={() => navigator.clipboard.writeText(fresh.code).then(() => setCopied(true), () => undefined)}
          >
            <Copy aria-hidden className="size-5" /> {copied ? "Copied" : "Copy the code"}
          </Button>
        </div>
      )}
      {invitation && !fresh && (
        <Alert className="mb-4">
          <p className="text-lg">
            A code you made is still waiting to be used. It works until {formatTimestamp(invitation.expires_at)}. If you lost it,
            make a new one and the old one stops working.
          </p>
        </Alert>
      )}
      <SaveError error={invite.error ?? cancelInvitation.error} />
      <div className="flex flex-wrap gap-3">
        <Button variant={fresh ? "secondary" : "primary"} busy={invite.isPending} onClick={make}>
          {invitation ? "Make a new code" : "Make a code"}
        </Button>
        {invitation && (
          <Button variant="secondary" busy={cancelInvitation.isPending} onClick={() => cancelInvitation.mutate()}>
            Cancel this code
          </Button>
        )}
      </div>
    </Card>
  );
}
