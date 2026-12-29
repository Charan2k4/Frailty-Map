/** Dates travel as "YYYY-MM-DD" text. These helpers never shift them between time zones. */

export type IsoDate = string;

export function toDate(iso: IsoDate): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function toIso(date: Date): IsoDate {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(iso: IsoDate, days: number): IsoDate {
  const date = toDate(iso);
  date.setDate(date.getDate() + days);
  return toIso(date);
}

const formatters = {
  full: new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
  long: new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }),
  plain: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }),
  short: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }),
  weekday: new Intl.DateTimeFormat("en-GB", { weekday: "short" }),
  month: new Intl.DateTimeFormat("en-GB", { month: "short" }),
  monthYear: new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }),
};

export function formatDate(iso: IsoDate, style: keyof typeof formatters = "long"): string {
  return formatters[style].format(toDate(iso));
}

/** "Today", "Yesterday", "Tomorrow", or the date. */
export function relativeDay(iso: IsoDate, today: IsoDate): string {
  if (iso === today) return "Today";
  if (iso === addDays(today, -1)) return "Yesterday";
  if (iso === addDays(today, 1)) return "Tomorrow";
  return formatDate(iso);
}

/** "14:30:00" to "2:30 pm" */
export function formatTime(time: string): string {
  const [hours, minutes] = time.split(":").map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "am" : "pm"}`;
}

export function formatTimestamp(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true }).format(
    new Date(iso),
  );
}

/** Weeks (Monday first) covering a month. Days outside the month are null. */
export function monthGrid(year: number, month: number): (IsoDate | null)[][] {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const cells: (IsoDate | null)[] = Array(lead).fill(null);
  for (let day = 1; day <= count; day++) cells.push(toIso(new Date(year, month, day)));
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

export function browserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

/** Reads a date from the address bar. Anything that is not a real date is ignored. */
export function parseDateParam(value: string | string[] | undefined): IsoDate | undefined {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  return toIso(toDate(value)) === value ? value : undefined;
}
