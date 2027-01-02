"use client";

import { CalendarDays, Check, ClipboardCheck, FlaskConical, HeartHandshake, Pill, UsersRound, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { QueryView, SaveError } from "@/components/ui/feedback";
import { useNotificationChanges, useNotifications } from "@/hooks/queries";
import { cx } from "@/lib/cx";
import { formatTimestamp } from "@/lib/dates";
import type { Notification } from "@/types/api";

const icons: Record<Notification["kind"], LucideIcon> = {
  medicine: Pill,
  schedule: CalendarDays,
  medical_test: FlaskConical,
  checkin: ClipboardCheck,
  health_alert: HeartHandshake,
  access: UsersRound,
};

const endings: Partial<Record<Notification["status"], string>> = { done: "Done", expired: "No longer needed" };

export function NotificationsPage() {
  const notifications = useNotifications();
  const { read } = useNotificationChanges();
  return (
    <>
      <PageHeader title="Reminders">Things to do, and news about the people you are linked with.</PageHeader>
      <QueryView query={notifications} loadingLabel="Looking for reminders…">
        {({ items, unread }) => {
          const isNow = (n: Notification) => n.status === "active" || (n.status === "info" && !n.read_at);
          const now = items.filter(isNow);
          const earlier = items.filter((n) => !isNow(n));
          return (
            <div className="space-y-5">
              <Card
                title="Now"
                aside={
                  unread > 0 && (
                    <Button variant="quiet" busy={read.isPending} onClick={() => read.mutate(undefined)}>
                      Mark all as read
                    </Button>
                  )
                }
              >
                {now.length > 0 ? <List items={now} /> : <p className="text-lg text-muted">Nothing to do right now.</p>}
                <SaveError error={read.error} />
              </Card>
              {earlier.length > 0 && (
                <Card title="Earlier">
                  <List items={earlier} />
                </Card>
              )}
              <p className="text-muted">Reminders appear here while FrailtyMap is open. It does not send texts, emails or phone alerts.</p>
            </div>
          );
        }}
      </QueryView>
    </>
  );
}

function List({ items }: { items: Notification[] }) {
  return (
    <ul className="space-y-3">
      {items.map((n) => (
        <Item key={n.id} notification={n} />
      ))}
    </ul>
  );
}

function Item({ notification: n }: { notification: Notification }) {
  const router = useRouter();
  const { read, done } = useNotificationChanges();
  const Icon = icons[n.kind];
  const unread = !n.read_at && !endings[n.status];
  const open = () => {
    if (unread) read.mutate([n.id]);
    if (n.link) router.push(n.link);
  };
  return (
    <li className={cx("rounded-xl border-2 p-4", unread ? "border-primary bg-primary-soft" : "border-line")}>
      <div className="flex items-start gap-3">
        <Icon aria-hidden className="mt-0.5 size-7 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-bold">
            {unread && <span className="mr-2 rounded-full bg-primary px-2 py-0.5 text-base text-white">New</span>}
            {n.title}
          </h3>
          {n.body && <p className="text-lg">{n.body}</p>}
          <p className="text-muted">
            {endings[n.status] && <strong>{endings[n.status]}. </strong>}
            {formatTimestamp(n.created_at)}
          </p>
        </div>
      </div>
      <SaveError error={done.error} />
      <div className="mt-2 flex flex-wrap gap-3">
        {n.can_complete && (
          <Button busy={done.isPending} aria-label={`Mark as done: ${n.title}`} onClick={() => done.mutate(n.id)}>
            <Check aria-hidden className="size-6" /> Mark as done
          </Button>
        )}
        {n.link && (
          <Button variant="secondary" aria-label={`Open: ${n.title}`} onClick={open}>
            Open
          </Button>
        )}
      </div>
    </li>
  );
}
