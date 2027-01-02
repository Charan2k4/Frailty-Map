"use client";

import {
  CalendarDays,
  ClipboardCheck,
  FlaskConical,
  HandHelping,
  HeartHandshake,
  MessageCircle,
  Phone,
  Pill,
  RefreshCw,
  Stethoscope,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Button, LinkButton } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { Alert, QueryView } from "@/components/ui/feedback";
import { PhoneLink } from "@/components/ui/phone-link";
import { ProgressBar } from "@/components/ui/progress-bar";
import { ExerciseCard, MedicineCard, WeekCard } from "@/features/home/day-cards";
import { TestDetails } from "@/features/schedule/medical-tests";
import { OccurrenceList } from "@/features/schedule/occurrence-list";
import { AlertItem } from "@/features/trends/needs-attention";
import { useCareOverview } from "@/hooks/queries";
import { firstName } from "@/hooks/use-person";
import { formatDate, relativeDay } from "@/lib/dates";
import type { CareOverview, CarePerson, CheckinProgress, Prompt } from "@/types/api";

const promptIcons: Record<Prompt["kind"], LucideIcon> = {
  checkin: ClipboardCheck,
  medicine: Pill,
  help: HandHelping,
  health: HeartHandshake,
  company: UsersRound,
  appointment: Stethoscope,
  test: FlaskConical,
};

export function OverviewPage({ person }: { person: CarePerson }) {
  const overview = useCareOverview(person.id);
  const updated = new Date(overview.dataUpdatedAt).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-4">
        <PageHeader title="Overview">{formatDate(person.today, "full")}</PageHeader>
        {overview.data && (
          <div className="mb-6 flex items-center gap-3">
            <span className="text-muted">Updated at {updated}</span>
            <Button variant="secondary" size="small" disabled={overview.isFetching} onClick={() => void overview.refetch()}>
              <RefreshCw aria-hidden className="size-5" /> Refresh
            </Button>
          </div>
        )}
      </div>
      <QueryView query={overview} loadingLabel="Loading the latest records…">
        {(data) => <Overview data={data} />}
      </QueryView>
    </>
  );
}

function Overview({ data }: { data: CareOverview }) {
  const { person } = data;
  const name = firstName(person.full_name);
  const base = `/caregiver/${person.id}`;
  // Lasting changes have their own card below, with more detail.
  const prompts = data.prompts.filter((prompt) => prompt.kind !== "health");
  const missing = [
    !person.sharing.share_checkins && "check-ins and health trends",
    !person.sharing.share_medicines && "medicines",
    !person.sharing.share_schedule && "schedule, appointments and medical tests",
  ].filter(Boolean);

  return (
    <div className="space-y-5">
      {person.sharing.share_checkins && !person.is_recent && (
        <Alert tone="notice">
          <p className="text-lg font-semibold">These records are not recent</p>
          <p className="text-lg">
            {person.last_checkin
              ? `The last finished check-in was ${person.days_since_checkin} days ago, so it may not show how ${name} is now.`
              : `${name} has not finished a check-in yet.`}
          </p>
        </Alert>
      )}

      {prompts.length > 0 && (
        <Card
          title="Good to know"
          aside={
            person.phone && (
              <PhoneLink
                number={person.phone}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl border-2 border-primary px-4 font-semibold text-primary hover:bg-primary-soft"
              >
                <Phone aria-hidden className="size-5" /> Call {name}
              </PhoneLink>
            )
          }
        >
          <ul className="space-y-3">
            {prompts.map((prompt, i) => {
              const Icon = promptIcons[prompt.kind];
              return (
                <li key={i} className="flex gap-3 rounded-xl bg-page p-4 text-lg">
                  <Icon aria-hidden className="mt-0.5 size-7 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="font-bold">{prompt.title}</p>
                    <p>{prompt.detail}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {data.message && data.message_date && (
        <Card title={`A message from ${name}`} icon={MessageCircle}>
          <blockquote className="border-l-4 border-primary pl-4 text-xl break-words whitespace-pre-line">{data.message.answer_label}</blockquote>
          <p className="mt-2 text-muted">{relativeDay(data.message_date, person.today)}</p>
        </Card>
      )}

      {data.alerts && data.alerts.length > 0 && (
        <Card title="Needs attention" icon={HeartHandshake}>
          <ul className="space-y-4">
            {data.alerts.map((alert) => (
              <AlertItem key={alert.id} alert={alert} />
            ))}
          </ul>
          <LinkButton variant="quiet" className="mt-2" href={`${base}/trends#needs-attention`}>
            See how this is worked out
          </LinkButton>
        </Card>
      )}

      {data.checkin_progress && <TodaysCheckin person={person} progress={data.checkin_progress} />}
      {data.week && <WeekCard week={data.week} />}

      <div className="gap-5 md:columns-2 [&>*]:mb-5 [&>*]:break-inside-avoid [&>*:last-child]:mb-0">
        {data.medication && (
          <MedicineCard medication={data.medication}>
            <p className="text-lg text-muted">No medicines due today.</p>
          </MedicineCard>
        )}
        {data.exercises && <ExerciseCard exercises={data.exercises} />}
        {data.schedule_today && (
          <Card title="Today’s schedule" icon={CalendarDays}>
            {data.schedule_today.length > 0 ? (
              <OccurrenceList items={data.schedule_today} today={person.today} />
            ) : (
              <p className="text-lg text-muted">Nothing planned for today.</p>
            )}
          </Card>
        )}
        {data.upcoming_appointments && (
          <Card title="Upcoming appointments" icon={Stethoscope}>
            {data.upcoming_appointments.length > 0 ? (
              <OccurrenceList items={data.upcoming_appointments} today={person.today} showDay />
            ) : (
              <p className="text-lg text-muted">No appointments coming up.</p>
            )}
          </Card>
        )}
        {data.tests && data.tests.length > 0 && (
          <Card title="Medical tests" icon={FlaskConical}>
            <ul className="space-y-3">
              {data.tests.map((test) => (
                <li key={test.id} className="rounded-xl border-2 border-line p-3">
                  <TestDetails test={test} today={person.today} />
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      {missing.length > 0 && (
        <p className="text-lg text-muted">
          Not shared with you: {missing.join("; ")}. Only {name} can change this.
        </p>
      )}
    </div>
  );
}

function TodaysCheckin({ person, progress }: { person: CarePerson; progress: CheckinProgress }) {
  const texts = { completed: "Finished", in_progress: "Started, not finished yet", not_started: "Not started yet" };
  const status = person.checkin_status ?? "not_started";
  return (
    <Card title="Today’s check-in" icon={ClipboardCheck}>
      <p className="text-lg font-semibold">{texts[status]}</p>
      {status !== "not_started" && (
        <>
          <p className="mb-2 text-lg text-muted">
            {progress.answered} of {progress.total} questions answered
          </p>
          <ProgressBar value={progress.answered} max={progress.total} label="Questions answered today" />
        </>
      )}
      <LinkButton variant="secondary" className="mt-4" href={`/caregiver/${person.id}/check-ins`}>
        See the answers
      </LinkButton>
    </Card>
  );
}
