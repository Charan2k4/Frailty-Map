import { expect, test } from "@playwright/test";
import { makeAccount, removeAccounts, signIn, type Account } from "./accounts";

let elder: Account;
let caregiver: Account;
test.beforeAll(async () => {
  [elder, caregiver] = await Promise.all([makeAccount("Meena Test"), makeAccount("Arun Test", "caregiver")]);
});
test.afterAll(removeAccounts);

test("signed-out visitors are sent to the login page", async ({ page }) => {
  for (const path of ["/", "/trends", "/caregiver", "/notifications"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("a wrong password is explained, the right one works, and signing out ends the session", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(elder.email);
  await page.getByLabel("Password", { exact: true }).fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "not right" })).toBeVisible();

  await signIn(page, elder);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Meena");

  // On phones Sign out is on the profile page; on wide screens it is in the menu too.
  await page.getByRole("link", { name: /Profile|My profile/ }).click();
  await page.getByRole("main").getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/login$/);
});

test("registration checks the details and sends who the account is for", async ({ page }) => {
  // Real sign-ups send an email, so Supabase's answer is imitated here. Nothing is created.
  let sent: { email: string; data: Record<string, string> } | null = null;
  await page.route("**/auth/v1/signup**", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ json: { id: "00000000-0000-0000-0000-000000000000", aud: "authenticated", email: sent!.email, identities: [] } });
  });
  await page.goto("/register");
  const create = page.getByRole("button", { name: "Create account" });
  await create.click();
  await expect(page.getByLabel("Your name")).toBeFocused(); // the browser points at the first empty field
  expect(sent).toBeNull();

  await page.getByLabel("I care for someone").check();
  await page.getByLabel("Your name").fill("Arun Test");
  await page.getByLabel("Email").fill("arun@example.com");
  await page.getByLabel("Password", { exact: true }).fill("short");
  await create.click();
  expect(sent).toBeNull();
  await page.getByLabel("Password", { exact: true }).fill("a-longer-password");
  await create.click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  expect(sent!.data).toMatchObject({ full_name: "Arun Test", role: "caregiver" });
});

test("caregiver accounts have their own area only", async ({ page }) => {
  await signIn(page, caregiver);
  await expect(page).toHaveURL(/\/caregiver$/);
  for (const path of ["/", "/check-in", "/profile", "/caregivers"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/caregiver$/);
  }
  await page.goto(`/caregiver/${elder.id}`);
  await expect(page.getByRole("heading", { name: "You cannot see this person’s records" })).toBeVisible();
  await expect(page.getByText("Meena")).toHaveCount(0);
});

test("the text size stays after moving around, reloading and signing in on another device", async ({ page, browser }) => {
  const fontSize = () => page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
  await signIn(page, elder);
  const group = page.getByRole("group", { name: "Text size" });
  await expect(group).toContainText("Medium");
  const medium = parseFloat(await fontSize());

  const saved = page.waitForResponse((r) => r.url().endsWith("/preferences") && r.request().method() === "PUT");
  await group.getByRole("button", { name: "Larger text" }).click();
  await expect(group).toContainText("Large");
  expect(parseFloat(await fontSize())).toBeGreaterThan(medium);
  expect((await saved).ok()).toBe(true);

  await page.reload();
  expect(parseFloat(await fontSize())).toBeGreaterThan(medium);
  await page.goto("/exercises");
  expect(parseFloat(await fontSize())).toBeGreaterThan(medium);

  const other = await browser.newContext();
  const second = await other.newPage();
  await signIn(second, elder);
  await expect(second.getByRole("group", { name: "Text size" })).toContainText("Large");
  await other.close();
});
