import { expect, test } from "@playwright/test";
import { call, dayBefore, makeAccount, removeAccounts, signIn, type Account } from "./accounts";

/** Workflow 3: plan a medicine, an exercise and a medical test, get the reminders, and mark them as done. */

let elder: Account;
test.beforeAll(async () => {
  elder = await makeAccount("Kamala Test");
  // Due just after midnight, so the reminder applies at any time of day the tests are run.
  await call(elder, "POST", "/medications", { name: "Vitamin D", dosage: "1 tablet", times: ["morning"], reminder_times: { morning: "00:01" } });
});
test.afterAll(removeAccounts);

test("schedules become reminders, and marking them done closes them", async ({ page }) => {
  await signIn(page, elder);
  await page.goto("/schedule");
  const all = page.getByRole("region", { name: "Everything on the schedule" });
  const tests = page.getByRole("region", { name: "Medical tests" });
  const todays = page.getByRole("region", { name: "Today", exact: true });

  await test.step("plans an exercise for every day and an appointment", async () => {
    await all.getByRole("button", { name: "Add item" }).click();
    await all.getByLabel("What kind?").selectOption({ label: "Mobility exercise" });
    await all.getByLabel("What is it?").fill("Seated marching");
    await all.getByLabel("Does it repeat?").selectOption({ label: "Every day" });
    await all.getByRole("button", { name: "Add item" }).click();
    await expect(todays.getByText("Seated marching")).toBeVisible();

    await all.getByRole("button", { name: "Add item" }).click();
    await all.getByLabel("What is it?").fill("Eye doctor");
    await all.getByLabel("Date", { exact: false }).first().fill(dayBefore(-1));
    await all.getByRole("button", { name: "Add item" }).click();
    await expect(page.getByRole("region", { name: "Coming up" }).getByText("Eye doctor")).toBeVisible();
  });

  await test.step("adds a medical test with the doctor's date", async () => {
    await tests.getByRole("button", { name: "Add test" }).click();
    await tests.getByLabel("Name of the test").fill("Blood test");
    await tests.getByLabel("When is the next one?").fill(dayBefore(-3));
    await tests.getByLabel("What did the doctor say?").fill("No breakfast before the test");
    await tests.getByRole("button", { name: "Add test" }).click();
    await expect(tests.getByText("Due soon")).toBeVisible();
  });

  await test.step("the reminders are listed and counted", async () => {
    await page.goto("/notifications");
    const now = page.getByRole("region", { name: "Now" });
    for (const title of ["Morning medicines", "Today: Seated marching", "Blood test is coming up"]) {
      await expect(now.getByRole("heading", { name: title })).toBeVisible();
    }
    await expect(page.getByRole("link", { name: /Reminders \d+ new/ })).toBeVisible();
  });

  await test.step("done from the reminder, and seen on the schedule", async () => {
    const now = page.getByRole("region", { name: "Now" });
    await now.getByRole("button", { name: "Mark as done: Morning medicines" }).click();
    await expect(now.getByRole("heading", { name: "Morning medicines" })).toHaveCount(0);
    await now.getByRole("button", { name: "Mark as done: Today: Seated marching" }).click();
    await expect(now.getByRole("heading", { name: "Today: Seated marching" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Earlier" }).getByText("Done.").first()).toBeVisible();

    await page.goto("/schedule");
    await expect(page.getByRole("region", { name: "Medicines today" }).getByText("1 of 1 taken")).toBeVisible();
    await expect(todays.getByRole("button", { name: "Done: Seated marching, Today" })).toHaveAttribute("aria-pressed", "true");
  });

  await test.step("undoing it brings the reminder back", async () => {
    await todays.getByRole("button", { name: "Done: Seated marching, Today" }).click();
    await expect(todays.getByRole("button", { name: "Done?: Seated marching, Today" })).toHaveAttribute("aria-pressed", "false");
    await page.goto("/notifications");
    await expect(page.getByRole("region", { name: "Now" }).getByRole("heading", { name: "Today: Seated marching" })).toBeVisible();
  });

  await test.step("completes the medical test with a new date", async () => {
    await page.goto("/schedule");
    await tests.getByRole("button", { name: "Mark as done: Blood test" }).click();
    await tests.getByLabel("When is the next one?").fill(dayBefore(-90));
    await tests.getByRole("button", { name: "Save" }).click();
    await expect(tests.getByText("Coming up")).toBeVisible();
    await page.goto("/notifications");
    await expect(page.getByRole("region", { name: "Now" }).getByRole("heading", { name: "Morning medicines" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Now" }).getByRole("heading", { name: "Blood test is coming up" })).toHaveCount(0);
  });

  await test.step("marking everything as read clears the count", async () => {
    const markAll = page.getByRole("button", { name: "Mark all as read" });
    if (await markAll.isVisible()) await markAll.click();
    await expect(page.getByRole("link", { name: /^Reminders$/ })).toBeVisible();
  });
});

test("an item can be changed and removed, and wrong dates are explained", async ({ page }) => {
  await call(elder, "POST", "/schedules", { kind: "physiotherapy", title: "Physio", schedule_date: dayBefore(-4), repeats: "none" });
  await signIn(page, elder);
  await page.goto("/schedule");
  const all = page.getByRole("region", { name: "Everything on the schedule" });
  await all.getByRole("button", { name: "Change Physio" }).click();
  await all.getByLabel("Does it repeat?").selectOption({ label: "Every week" });
  await all.getByLabel("Last date").fill(dayBefore(10));
  await all.getByRole("button", { name: "Save changes" }).click();
  await expect(all.getByRole("alert").filter({ hasText: "The last date must be after the first date." })).toBeVisible();
  await all.getByLabel("Last date").fill(dayBefore(-40));
  await all.getByLabel("Where?").fill("Room 4");
  await all.getByRole("button", { name: "Save changes" }).click();
  await expect(all.getByText(/Room 4 · every week/)).toBeVisible();
  await all.getByRole("button", { name: "Remove Physio" }).click();
  await all.getByRole("button", { name: "Yes, remove" }).click();
  await expect(all.getByText(/Room 4/)).toHaveCount(0);
});
