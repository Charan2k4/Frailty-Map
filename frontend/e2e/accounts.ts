/**
 * Temporary accounts for the browser tests, made with the secret key in backend/.env.
 * The key stays in this Node process. It is never given to a browser page.
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, type Browser, type Page } from "@playwright/test";

const DOMAIN = "frailtymap-tests.example.com"; // the backend tests use it too

function backendSettings(): Record<string, string> {
  const lines = readFileSync("../backend/.env", "utf8").split(/\r?\n/);
  return Object.fromEntries(lines.filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
}

const settings = backendSettings();
const url = settings.SUPABASE_URL.replace(/\/$/, "");

async function supabase(method: string, path: string, key: string, token: string | null, body?: unknown) {
  const response = await fetch(url + path, {
    method,
    headers: { apikey: key, "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

const asAdmin = (method: string, path: string, body?: unknown) => {
  if (!settings.SUPABASE_SECRET_KEY) throw new Error("SUPABASE_SECRET_KEY is not set in backend/.env. The browser tests need it.");
  return supabase(method, path, settings.SUPABASE_SECRET_KEY, null, body);
};

export interface Account {
  id: string;
  name: string;
  email: string;
  password: string;
  token: string;
}

const made: string[] = [];

export async function makeAccount(name: string, role: "elderly" | "caregiver" = "elderly"): Promise<Account> {
  const email = `${randomBytes(8).toString("hex")}@${DOMAIN}`;
  const password = randomBytes(12).toString("base64url");
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { id } = await asAdmin("POST", "/auth/v1/admin/users", {
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name, timezone, role },
  });
  made.push(id);
  const session = await supabase("POST", "/auth/v1/token?grant_type=password", settings.SUPABASE_PUBLISHABLE_KEY, null, { email, password });
  return { id, name, email, password, token: session.access_token };
}

/** Deletes the accounts made in this file, and with them everything they recorded. */
export async function removeAccounts(): Promise<void> {
  await Promise.all(made.splice(0).map((id) => asAdmin("DELETE", `/auth/v1/admin/users/${id}`)));
}

/** The API, as this person. Used to set the scene quickly. */
export async function call<T>(account: Account, method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`http://127.0.0.1:8000/api/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${account.token}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
  return (text ? JSON.parse(text) : null) as T;
}

export const usualAnswers: Record<string, string | number> = {
  mobility_walking: "10_20",
  mobility_balance: "independent",
  mobility_movement: "some",
  mobility_independence: "few_tasks",
  fatigue_level: "not_tired",
  appetite_level: "usual",
  appetite_meals: 3,
  sleep_wakings: 1,
  hydration_glasses: 6,
  wellbeing_mood: "good",
};

export function dayBefore(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Writes a finished check-in for an earlier day, which the app itself does not allow after three days. */
export const recordPastDay = (account: Account, day: string, answers: Record<string, string | number>) =>
  supabase("POST", "/rest/v1/rpc/save_checkin", settings.SUPABASE_PUBLISHABLE_KEY, account.token, {
    p_checkin_date: day,
    p_answers: Object.entries(answers).map(([key, value]) => ({ key, value: String(value) })),
    p_submit: true,
  });

export async function signIn(page: Page, account: Account): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/login/);
}

/** A second device: its own cookies and storage, same screen size. */
export async function openDevice(browser: Browser, from: Page, account: Account): Promise<Page> {
  const context = await browser.newContext({ viewport: from.viewportSize() });
  const page = await context.newPage();
  await signIn(page, account);
  return page;
}
