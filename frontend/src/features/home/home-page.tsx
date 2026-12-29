"use client";

import {
  CalendarDays,
  Check,
  CircleCheck,
  ClipboardCheck,
  Dumbbell,
  History,
  Minus,
  Pill,
  Stethoscope,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { LinkButton } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { QueryView } from "@/components/ui/feedback";
import { ProgressBar } from "@/components/ui/progress-bar";
import { SectionIcon } from "@/features/checkin/section-icon";
import { MedicineChecklist } from "@/features/medicines/medicine-checklist";
import { useHome } from "@/hooks/queries";
import { cx } from "@/lib/cx";
import { formatDate, formatTime, relativeDay } from "@/lib/dates";
import { summaryText } from "@/lib/summaries";
import type { Home, Occurrence, WeekDay } from "@/types/api";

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
              <CheckinCard home={data} />
              <WeekCard home={data} />
              {/* Columns fill evenly however many medicines there are. */}
              <div className="gap-5 md:columns-2 [&>*]:mb-5 [&>*]:break-inside-avoid [&>*:last-child]:mb-0">
                <MedicineCard home={data} />
                <ExerciseCard home={data} />
                <ScheduleCard home={data} />
                <AppointmentsCard home={data} />
              </div>
              <GlanceCard home={data} />
              <nav aria-label="More" className="grid gap-3 sm:grid-cols-3">
                <LinkButton variant="secondary" href="/exercises">
                  <Dumbbell aria-hidden className="size-6" /> My exercises
                </LinkButton>
                <LinkButton variant="secondary" href="/trends">
                  <TrendingUp aria-hidden className="size-6" /> Health trends
                </LinkButton>
                <LinkButton variant="secondary" href="/history">
                  <History aria-hidden className="size-6" /> Past check-ins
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

function dayState(day: WeekDay): { text: string; mark: React.ReactNode; className: string } {
  if (day.status === "completed") {
    return { text: "done", mark: <Check className="size-5 sm:size-6" strokeWidth={3} />, className: "border-good bg-good text-white" };
  }
  if (day.status === "in_progress") {
    return { text: "started, not finished", mark: <Minus className="size-5 sm:size-6" strokeWidth={3} />, className: "border-notice bg-notice-soft text-notice" };
  }
  if (day.is_future || day.before_joining) return { text: "", mark: null, className: "border-line bg-page" };
  if (day.is_today) return { text: "not done yet", mark: null, className: "border-primary bg-surface" };
  return { text: "missed", mark: null, className: "border-control border-dashed bg-surface" };
}

function WeekCard({ home }: { home: Home }) {
  const { days, completed, days_so_far } = home.week;
  // The most recent unfinished day that can still be filled in.
  const catchUp = days.findLast((d) => d.editable && !d.is_today && !d.before_joining && d.status !== "completed");
  return (
    <Card title="This week" icon={CalendarDays} aside={<span className="text-lg text-muted">Check-ins</span>}>
      <p className="mb-3 text-lg">
        <strong>
          {completed} of {days_so_far}
        </strong>{" "}
        {days_so_far === 1 ? "day" : "days"} done so far
      </p>
      <ol className="grid grid-cols-7 gap-1 sm:gap-2">
        {days.map((day) => {
          const state = dayState(day);
          return (
            <li key={day.date} className="flex flex-col items-center gap-1">
              <span aria-hidden className={cx("text-sm sm:text-base", day.is_today ? "font-bold" : "text-muted")}>
                {formatDate(day.date, "weekday")}
              </span>
              <span aria-hidden className={cx("flex size-8 items-center justify-center rounded-full border-2 sm:size-12", state.className)}>
                {state.mark}
              </span>
              <span className="sr-only">
                {formatDate(day.date)}
                {state.text && `: ${state.text}`}
              </span>
            </li>
          );
        })}
      </ol>
      {catchUp && (
        <LinkButton variant="quiet" className="mt-3" href={`/check-in?date=${catchUp.date}`}>
          {catchUp.status === "in_progress" ? "Finish" : "Fill in"} {relativeDay(catchUp.date, home.today)}
        </LinkButton>
      )}
    </Card>
  );
}

function MedicineCard({ home }: { home: Home }) {
  const { medication } = home;
  return (
    <Card
      title="Medicines today"
      icon={Pill}
      aside={
        medication.total > 0 && (
          <span className="text-lg font-semibold">
            {medication.taken} of {medication.total} taken
          </span>
        )
      }
    >
      {medication.total > 0 ? (
        <MedicineChecklist checklist={medication} />
      ) : (
        <Empty text="No medicines on your list for today." href="/profile#medicines" action="Add a medicine" />
      )}
    </Card>
  );
}

function ExerciseCard({ home }: { home: Home }) {
  const done = home.exercises.filter((e) => e.completed).length;
  return (
    <Card
      title="Exercises today"
      icon={Dumbbell}
      aside={
        <span className="text-lg font-semibold">
          {done} of {home.exercises.length} done
        </span>
      }
    >
      <ProgressBar value={done} max={home.exercises.length} label="Exercises done today" />
      <ul className="my-4 space-y-2 text-lg">
        {home.exercises.map((e) => (
          <li key={e.exercise_id} className="flex items-center gap-3">
            <span
              aria-hidden
              className={cx(
                "flex size-7 shrink-0 items-center justify-center rounded-full border-2",
                e.completed ? "border-good bg-good text-white" : "border-control",
              )}
            >
              {e.completed && <Check className="size-4" strokeWidth={4} />}
            </span>
            <span>
              {e.name}
              {e.repetitions !== null && <span className="text-muted"> ({e.repetitions} times)</span>}
              <span className="sr-only">{e.completed ? ": done" : ": not done yet"}</span>
            </span>
          </li>
        ))}
      </ul>
      <LinkButton variant="secondary" href="/exercises">
        Open my exercises
      </LinkButton>
    </Card>
  );
}

function OccurrenceList({ items, today }: { items: Occurrence[]; today?: string }) {
  return (
    <ul className="mb-3 divide-y divide-line">
      {items.map((o) => (
        <li key={o.schedule_id} className="py-2">
          <p className="text-lg font-bold">{o.title}</p>
          <p className="text-lg text-muted">
            {[today && relativeDay(o.date, today), o.start_time && formatTime(o.start_time), o.location].filter(Boolean).join(", ") || "Any time"}
          </p>
        </li>
      ))}
    </ul>
  );
}

function ScheduleCard({ home }: { home: Home }) {
  return (
    <Card title="Today’s schedule" icon={CalendarDays}>
      {home.schedule_today.length > 0 ? (
        <>
          <OccurrenceList items={home.schedule_today} />
          <LinkButton variant="quiet" href="/schedule">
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
          <OccurrenceList items={home.upcoming_appointments} today={home.today} />
          <LinkButton variant="quiet" href="/schedule">
            See all
          </LinkButton>
        </>
      ) : (
        <Empty text="No appointments coming up." href="/schedule" action="Add an appointment" />
      )}
    </Card>
  );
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
