"use client";

import { Activity, ClipboardCheck, Dumbbell, House, LogOut, TrendingUp, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useProfile, useUpdateProfile } from "@/hooks/queries";
import { signOut } from "@/lib/api-client";
import { cx } from "@/lib/cx";
import { browserTimezone } from "@/lib/dates";

const pages = [
  { href: "/", label: "Home", short: "Home", icon: House },
  { href: "/check-in", label: "Daily check-in", short: "Check-in", icon: ClipboardCheck },
  { href: "/exercises", label: "My exercises", short: "Exercises", icon: Dumbbell },
  { href: "/trends", label: "Health trends", short: "Trends", icon: TrendingUp },
  { href: "/profile", label: "My profile", short: "Profile", icon: UserRound },
];

/** Keeps "today" right when the person travels or changes device. */
function useTimezoneSync() {
  const { data: profile } = useProfile();
  const { mutate } = useUpdateProfile();
  const sent = useRef(false);
  useEffect(() => {
    const timezone = browserTimezone();
    if (!profile || sent.current || profile.timezone === timezone) return;
    sent.current = true;
    mutate({ timezone });
  }, [profile, mutate]);
}

export function Brand() {
  return (
    <span className="flex items-center gap-2 text-2xl font-bold text-primary">
      <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-white">
        <Activity aria-hidden className="size-6" />
      </span>
      FrailtyMap
    </span>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  useTimezoneSync();
  const pathname = usePathname();
  const isCurrent = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <div className="lg:grid lg:grid-cols-[15rem_1fr]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-xl focus:bg-surface focus:p-4"
      >
        Skip to main content
      </a>

      <header className="flex items-center border-b border-line bg-surface px-4 py-2 lg:hidden">
        <Brand />
      </header>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:border-t-0 lg:border-r lg:p-4"
      >
        <div className="mb-6 hidden lg:block">
          <Brand />
        </div>
        <ul className="grid grid-cols-5 lg:flex lg:flex-col lg:gap-2">
          {pages.map(({ href, label, short, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={isCurrent(href) ? "page" : undefined}
                className={cx(
                  "flex min-h-16 flex-col items-center justify-center gap-0.5 border-t-4 text-[0.8rem] font-semibold lg:min-h-14 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-xl lg:border-t-0 lg:px-4 lg:text-lg",
                  isCurrent(href)
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-transparent text-muted hover:bg-page",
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
          className="mt-auto hidden min-h-14 items-center gap-3 rounded-xl px-4 text-lg font-semibold text-muted hover:bg-page lg:flex"
        >
          <LogOut aria-hidden className="size-7" /> Sign out
        </button>
      </nav>

      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-4xl px-4 pt-6 pb-28 outline-none sm:px-6 lg:pb-12">
        {children}
      </main>
    </div>
  );
}
