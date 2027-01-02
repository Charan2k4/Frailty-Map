"use client";

import {
  Bell,
  CalendarDays,
  ClipboardCheck,
  Dumbbell,
  House,
  LogOut,
  TrendingUp,
  UserRound,
  UserRoundCheck,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { LinkButton } from "@/components/ui/button";
import { Loading } from "@/components/ui/feedback";
import { useNotifications, useSession, useUpdateProfile } from "@/hooks/queries";
import { useTextSizeSync } from "@/hooks/use-text-size";
import { signOut } from "@/lib/api-client";
import { cx } from "@/lib/cx";
import { browserTimezone } from "@/lib/dates";
import { Brand } from "./brand";
import { TextSizeControl } from "./text-size-control";

interface NavPage {
  href: string;
  label: string;
  short: string;
  icon: LucideIcon;
  /** Left out of the bar on phones, where only five fit. Home links to these instead. */
  wideOnly?: boolean;
}

const ownPages: NavPage[] = [
  { href: "/", label: "Home", short: "Home", icon: House },
  { href: "/check-in", label: "Daily check-in", short: "Check-in", icon: ClipboardCheck },
  { href: "/exercises", label: "My exercises", short: "Exercises", icon: Dumbbell },
  { href: "/schedule", label: "My schedule", short: "Schedule", icon: CalendarDays, wideOnly: true },
  { href: "/trends", label: "Health trends", short: "Trends", icon: TrendingUp },
  { href: "/caregivers", label: "My caregivers", short: "Caregivers", icon: UserRoundCheck, wideOnly: true },
  { href: "/profile", label: "My profile", short: "Profile", icon: UserRound },
];

const people: NavPage = { href: "/caregiver", label: "People I care for", short: "People", icon: UsersRound };
const account: NavPage = { href: "/caregiver/account", label: "My account", short: "Account", icon: UserRound };
const ownHome: NavPage = { href: "/", label: "My own page", short: "My own page", icon: House };

const isInside = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/** Keeps "today" right when the person travels or changes device. */
function useTimezoneSync() {
  const { data: session } = useSession();
  const { mutate } = useUpdateProfile();
  const sent = useRef(false);
  const saved = session?.profile.timezone;
  useEffect(() => {
    const timezone = browserTimezone();
    if (!saved || sent.current || saved === timezone) return;
    sent.current = true;
    mutate({ timezone });
  }, [saved, mutate]);
}

function Reminders() {
  const { data } = useNotifications();
  const unread = data?.unread ?? 0;
  return (
    <Link
      href="/notifications"
      className="flex min-h-13 items-center gap-1.5 rounded-xl border-2 border-primary bg-surface px-2 font-semibold text-primary hover:bg-primary-soft sm:order-1 sm:px-3"
    >
      {/* On a phone, the number takes the place of the bell. */}
      <Bell aria-hidden className={cx("size-6", unread > 0 && "max-sm:hidden")} />
      Reminders
      {unread > 0 && (
        <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-danger px-1.5 text-base text-white">
          {unread}
          <span className="sr-only"> new</span>
        </span>
      )}
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  useTimezoneSync();
  useTextSizeSync();
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();

  const inCareArea = isInside(pathname, "/caregiver");
  const onlyCares = session?.profile.role === "caregiver";
  const caring = inCareArea || onlyCares;
  // Caregiver accounts have no check-in of their own. The API refuses it; this avoids a dead end.
  const misplaced = onlyCares && !inCareArea && !isInside(pathname, "/notifications");
  useEffect(() => {
    if (misplaced) router.replace("/caregiver");
  }, [misplaced, router]);

  const pages = !caring ? ownPages : onlyCares ? [people, account] : [people, ownHome];
  const current = pages
    .map((page) => page.href)
    .filter((href) => isInside(pathname, href))
    .sort((a, b) => b.length - a.length)[0];

  return (
    <div className="lg:grid lg:grid-cols-[15rem_1fr]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-xl focus:bg-surface focus:p-4"
      >
        Skip to main content
      </a>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:sticky lg:top-0 lg:row-span-2 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto lg:border-t-0 lg:border-r lg:p-4"
      >
        <div className="mb-6 hidden lg:block">
          <Brand />
        </div>
        <ul className="flex lg:flex-col lg:gap-2">
          {pages.map(({ href, label, short, icon: Icon, wideOnly }) => (
            <li key={href} className={cx("min-w-0 flex-1 lg:block lg:flex-none", wideOnly && "hidden")}>
              <Link
                href={href}
                aria-current={href === current ? "page" : undefined}
                className={cx(
                  "flex min-h-16 flex-col items-center justify-center gap-0.5 border-t-4 text-[min(0.8rem,3.9vw)] font-semibold lg:min-h-14 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-xl lg:border-t-0 lg:px-4 lg:text-lg",
                  href === current ? "border-primary bg-primary-soft text-primary" : "border-transparent text-muted hover:bg-page",
                )}
              >
                <Icon aria-hidden className="size-7 shrink-0" />
                <span className="lg:hidden">{short}</span>
                <span className="hidden lg:inline">{label}</span>
              </Link>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => void signOut()}
          className="mt-auto hidden min-h-14 shrink-0 items-center gap-3 rounded-xl px-4 text-lg font-semibold text-muted hover:bg-page lg:flex"
        >
          <LogOut aria-hidden className="size-7" /> Sign out
        </button>
      </nav>

      {/* Two rows on a phone: brand and reminders, then text size and caregiver view. */}
      <header className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2 sm:px-4 lg:justify-end lg:gap-3 lg:px-6">
        <div className="mr-auto lg:hidden">
          <Brand />
        </div>
        <Reminders />
        <TextSizeControl />
        {!caring && (
          <LinkButton variant="secondary" size="small" href="/caregiver" className="max-sm:flex-1 sm:order-2">
            <UsersRound aria-hidden className="hidden size-6 lg:block" /> Caregiver view
          </LinkButton>
        )}
      </header>

      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-4xl px-4 pt-6 pb-28 outline-none sm:px-6 lg:pb-12">
        {misplaced ? <Loading /> : children}
      </main>
    </div>
  );
}
