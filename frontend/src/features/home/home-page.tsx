"use client";

import {
  CalendarDays,
  CircleCheck,
  ClipboardCheck,
  FlaskConical,
  HandHeart,
  History,
  Stethoscope,
  TrendingUp,
  UserRoundCheck,
} from "lucide-react";
import Link from "next/link";
import { LinkButton } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { QueryView } from "@/components/ui/feedback";
import { SectionIcon } from "@/features/checkin/section-icon";
import { TestDetails } from "@/features/schedule/medical-tests";
import { OccurrenceList } from "@/features/schedule/occurrence-list";
import { useHome, useNotifications } from "@/hooks/queries";
import { formatDate, relativeDay } from "@/lib/dates";
import { summaryText } from "@/lib/summaries";
import type { Home } from "@/types/api";
import { ExerciseCard, MedicineCard, WeekCard } from "./day-cards";

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  return hour < 17 ? "Good afternoon" : "Good evening";
}

export function HomePage() {
  const home = useHome();
  return (
    <QueryView query={home} loadingLabel="Getting your day ready…">
      {(data) => {
        const firstName = data.full_name.split(" ")[0];
        return (
          <>
            <PageHeader title={firstName ? `${greeting()}, ${firstName}` : greeting()}>
              {formatDate(data.today, "full")}
            </PageHeader>
            <div className="space-y-5">
              <AccessRequests />
              <CheckinCard home={data} />
              <ThisWeek home={data} />
              {/* Columns fill evenly however many medicines there are. */}
              <div className="gap-5 md:columns-2 [&>*]:mb-5 [&>*]:break-inside-avoid [&>*:last-child]:mb-0">
                <MedicineCard medication={data.medication}>
                  <Empty text="No medicines on your list for today." href="/profile#medicines" action="Add a medicine" />
                </MedicineCard>
                <ExerciseCard exercises={data.exercises}>
                  <LinkButton variant="secondary" className="mt-4" href="/exercises">
                    Open my exercises
                  </LinkButton>
                </ExerciseCard>
                <ScheduleCard home={data} />
                <AppointmentsCard home={data} />
                {data.tests.length > 0 && <TestsCard home={data} />}
              </div>
              <GlanceCard home={data} />
              {/* On wide screens the menu has My schedule and My caregivers. On phones it has no room for them. */}
              <nav aria-label="More" className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
                <LinkButton variant="secondary" href="/history">
                  <History aria-hidden className="size-6" /> Past check-ins
                </LinkButton>
                <LinkButton variant="secondary" className="lg:hidden" href="/schedule">
                  <CalendarDays aria-hidden className="size-6" /> My schedule
                </LinkButton>
                <LinkButton variant="secondary" className="lg:hidden" href="/caregivers">
                  <UserRoundCheck aria-hidden className="size-6" /> My caregivers
                </LinkButton>
              </nav>
            </div>
          </>
        );
      }}
    </QueryView>
  );
}

function CheckinCard({ home }: { home: Home }) {
  const { answered, total } = home.checkin_progress;
  if (home.checkin_status === "completed") {
    return (
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-good bg-good-soft p-4 sm:p-6">
        <h2 className="flex items-center gap-3 text-xl font-bold">
          <CircleCheck aria-hidden className="size-10 shrink-0 text-good" />
          Today’s check-in is done
        </h2>
        <LinkButton variant="secondary" href={`/history?date=${home.today}`}>
          See my answers
        </LinkButton>
      </section>
    );
  }
  const started = home.checkin_status === "in_progress" && answered > 0;
  return (
    <section className="flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-primary p-5 text-white sm:p-6">
      <div className="flex items-center gap-4">
        <ClipboardCheck aria-hidden className="size-12 shrink-0" />
        <div>
          <h2 className="text-2xl font-bold">{started ? "Finish today’s check-in" : "How are you today?"}</h2>
          <p className="text-lg">
            {started ? `${answered} of ${total} questions answered` : "A few short questions about your day."}
          </p>
        </div>
      </div>
      <LinkButton variant="onPrimary" className="w-full sm:w-auto" href="/check-in">
        {started ? "Carry on" : "Start check-in"}
      </LinkButton>
    </section>
  );
}

function ThisWeek({ home }: { home: Home }) {
  // The most recent unfinished day that can still be filled in.
  const catchUp = home.week.days.findLast((d) => d.editable && !d.is_today && !d.before_joining && d.status !== "completed");
  return (
    <WeekCard week={home.week}>
      {catchUp && (
        <LinkButton variant="quiet" className="mt-3" href={`/check-in?date=${catchUp.date}`}>
          {catchUp.status === "in_progress" ? "Finish" : "Fill in"} {relativeDay(catchUp.date, home.today)}
        </LinkButton>
      )}
    </WeekCard>
  );
}

function ScheduleCard({ home }: { home: Home }) {
  return (
    <Card title="Today’s schedule" icon={CalendarDays}>
      {home.schedule_today.length > 0 ? (
        <>
          <OccurrenceList items={home.schedule_today} today={home.today} />
          <LinkButton variant="quiet" className="mt-2" href="/schedule">
            Open my schedule
          </LinkButton>
        </>
      ) : (
        <Empty text="Nothing planned for today." href="/schedule" action="Add to my schedule" />
      )}
    </Card>
  );
}

function AppointmentsCard({ home }: { home: Home }) {
  return (
    <Card title="Upcoming appointments" icon={Stethoscope}>
      {home.upcoming_appointments.length > 0 ? (
        <>
          <OccurrenceList items={home.upcoming_appointments} today={home.today} showDay />
          <LinkButton variant="quiet" className="mt-2" href="/schedule">
            See all
          </LinkButton>
        </>
      ) : (
        <Empty text="No appointments coming up." href="/schedule" action="Add an appointment" />
      )}
    </Card>
  );
}

function TestsCard({ home }: { home: Home }) {
  return (
    <Card title="Medical tests" icon={FlaskConical}>
      <ul className="space-y-3">
        {home.tests.map((test) => (
          <li key={test.id} className="rounded-xl border-2 border-line p-3">
            <TestDetails test={test} today={home.today} />
          </li>
        ))}
      </ul>
      <LinkButton variant="quiet" className="mt-2" href="/schedule">
        Mark a test as done
      </LinkButton>
    </Card>
  );
}

/** Somebody is waiting for an answer, so it goes at the top of the page. */
function AccessRequests() {
  const { data } = useNotifications();
  const requests = data?.items.filter((n) => n.kind === "access" && n.status === "active") ?? [];
  return requests.map((request) => (
    <section key={request.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-primary bg-primary-soft p-4 sm:p-6">
      <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
        <HandHeart aria-hidden className="size-10 shrink-0 text-primary" />
        <div>
          <h2 className="text-xl font-bold">{request.title}</h2>
          <p className="text-lg">{request.body}</p>
        </div>
      </div>
      <LinkButton href="/caregivers">Answer</LinkButton>
    </section>
  ));
}

function GlanceCard({ home }: { home: Home }) {
  return (
    <Card title="Your last 7 days" icon={TrendingUp}>
      <ul className="divide-y divide-line">
        {home.glance.map((trend) => (
            <li key={trend.key}>
              <Link href={`/trends?area=${trend.section_key}`} className="flex items-center gap-4 rounded-lg px-1 py-3 hover:bg-primary-soft">
                <SectionIcon section={trend.section_key} className="size-7 shrink-0 text-primary" />
                <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-4">
                  <span className="block text-muted sm:w-48">{trend.short_title}</span>
                  <span className="block text-lg font-semibold">{summaryText(trend)}</span>
                </span>
                {trend.summary.recorded_days > 0 && (
                  <span className="shrink-0 text-right text-muted">
                    {trend.summary.recorded_days} of 7<span className="block">days</span>
                  </span>
                )}
              </Link>
            </li>
        ))}
      </ul>
      <p className="mt-2 text-muted">Worked out from the days you recorded.</p>
    </Card>
  );
}

function Empty({ text, href, action }: { text: string; href: string; action: string }) {
  return (
    <>
      <p className="mb-2 text-lg text-muted">{text}</p>
      <LinkButton variant="secondary" href={href}>
        {action}
      </LinkButton>
    </>
  );
}
