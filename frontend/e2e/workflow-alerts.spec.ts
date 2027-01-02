import { expect, test } from "@playwright/test";
import { call, makeAccount, removeAccounts, signIn, type Account } from "./accounts";
import { everythingShared, link, recordShorterWalks } from "./scene";

/** Workflow 4: a lasting change in the history becomes an alert, and the caregiver reviews it. */

let elder: Account;
let caregiver: Account;
let steady: Account;
test.beforeAll(async () => {
  [elder, caregiver, steady] = await Promise.all([
    makeAccount("Kamala Test"),
    makeAccount("Ravi Test", "caregiver"),
    makeAccount("Leela Test"),
  ]);
  await Promise.all([recordShorterWalks(elder), link(elder, caregiver, everythingShared)]);
});
test.afterAll(removeAccounts);

test("a caregiver sees a lasting change, acknowledges it and closes it", async ({ page }) => {
  await signIn(page, caregiver);
  await expect(page.getByText("1 thing to look at")).toBeVisible();

  await page.goto(`/caregiver/${elder.id}/trends#needs-attention`);
  const box = page.getByRole("region", { name: "Needs attention" });
  const item = box.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Walking" }) });
  await expect(item.getByText("Walking has been shorter than usual for several days.")).toBeVisible();
  await expect(item.getByText("More than 40 minutes")).toBeVisible(); // usually
  await expect(item.getByText("Around 10–20 minutes")).toBeVisible(); // lately
  await expect(item.getByText(/^On \d of the \d days recorded$/)).toBeVisible();
  await expect(box.getByText("No lasting change")).toBeVisible();
  await expect(box.getByText("Not enough check-ins to tell yet")).toBeVisible();
  await box.getByText("How is this worked out?").click();
  await expect(box.getByText("These rules have not been checked by a health professional yet.")).toBeVisible();
  await expect(box.getByText(/not a diagnosis/)).toBeVisible();

  await item.getByRole("button", { name: "I have seen this: Walking" }).click();
  await expect(item.getByText("Seen by Ravi Test")).toBeVisible();

  await item.getByRole("button", { name: "Dealt with: Walking" }).click();
  await item.getByLabel("What was done?").fill("Talked to the physiotherapist.");
  await item.getByRole("button", { name: "Mark as dealt with" }).click();
  await expect(box.getByRole("heading", { name: "Walking" })).toHaveCount(0);
  await box.getByText("Earlier items").click();
  await expect(box.getByText(/Dealt with by Ravi Test.*Talked to the physiotherapist\./)).toBeVisible();

  // It stays closed when everything is worked out again.
  await page.reload();
  await expect(box.getByText("Nothing stands out in the last 7 days.")).toBeVisible();
  await expect(box.getByRole("heading", { name: "Walking" })).toHaveCount(0);
});

test("the older adult sees the same review", async ({ page }) => {
  await signIn(page, elder);
  await page.goto("/trends");
  const box = page.getByRole("region", { name: "Needs attention" });
  await box.getByText("Earlier items").click();
  await expect(box.getByText(/Dealt with by Ravi Test/)).toBeVisible();
});

test("without enough check-ins nothing is claimed", async ({ page }) => {
  const { attention } = await call<{ attention: { alerts: unknown[]; checks: { status: string }[] } }>(steady, "GET", "/analytics/trends?period=month");
  expect(attention.alerts).toEqual([]);
  expect(new Set(attention.checks.map((c) => c.status))).toEqual(new Set(["insufficient"]));
  await signIn(page, steady);
  await page.goto("/trends");
  await expect(page.getByText("There are not enough check-ins yet to tell.")).toBeVisible();
});
