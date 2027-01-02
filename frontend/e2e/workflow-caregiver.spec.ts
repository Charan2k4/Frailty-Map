import { expect, test } from "@playwright/test";
import { call, dayBefore, makeAccount, openDevice, removeAccounts, signIn, usualAnswers, type Account } from "./accounts";

/** Workflow 2: linking with a code, what a caregiver sees, and taking the access away. Two devices. */

let elder: Account;
let caregiver: Account;
let stranger: Account;
test.beforeAll(async () => {
  [elder, caregiver, stranger] = await Promise.all([
    makeAccount("Kamala Test"),
    makeAccount("Ravi Test", "caregiver"),
    makeAccount("Someone Else", "caregiver"),
  ]);
  await Promise.all([
    call(elder, "POST", "/medications", { name: "Vitamin D", dosage: "1 tablet", times: ["morning"] }),
    call(elder, "POST", "/schedules", { kind: "appointment", title: "Eye doctor", schedule_date: dayBefore(-1), start_time: "10:30", repeats: "none" }),
  ]);
});
test.afterAll(removeAccounts);

test("a caregiver is linked, follows the day, and loses access when it is taken away", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await signIn(page, elder);
  const care = await openDevice(browser, page, caregiver);
  let code = "";

  await test.step("the elder makes a code that is shown only once", async () => {
    await page.goto("/caregivers");
    await expect(page.getByText("Nobody yet. Only you can see your records.")).toBeVisible();
    await page.getByRole("button", { name: "Make a code" }).click();
    code = (await page.getByTestId("invitation-code").textContent())!.trim();
    expect(code.replace(/\W/g, "").length).toBeGreaterThanOrEqual(8);
    await page.reload();
    await expect(page.getByText("A code you made is still waiting to be used.")).toBeVisible();
    await expect(page.getByText(code)).toHaveCount(0);
  });

  await test.step("a wrong code is refused, the right one sends a request", async () => {
    await expect(care.getByText("Nobody shares their records with you yet.")).toBeVisible();
    await care.getByLabel("Their code").fill("WRONG-CODE-0000");
    await care.getByRole("button", { name: "Send request" }).click();
    await expect(care.getByRole("alert").filter({ hasText: /code/i })).toBeVisible();
    await care.getByLabel("Their code").fill(code);
    await care.getByLabel("How are you related?").fill("son");
    await care.getByRole("button", { name: "Send request" }).click();
    await expect(care.getByText("Waiting for an answer.")).toBeVisible();
    // Nothing is visible before the elder agrees.
    await care.goto(`/caregiver/${elder.id}`);
    await expect(care.getByRole("heading", { name: "You cannot see this person’s records" })).toBeVisible();
  });

  await test.step("the code does not work a second time", async () => {
    const other = await openDevice(browser, page, stranger);
    await other.getByLabel("Their code").fill(code);
    await other.getByRole("button", { name: "Send request" }).click();
    await expect(other.getByRole("alert").filter({ hasText: /code/i })).toBeVisible();
    await other.context().close();
  });

  await test.step("the elder is told on Home and says yes, without medical details", async () => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Ravi Test is asking to see your records" })).toBeVisible();
    await page.getByRole("link", { name: "Answer" }).click();
    const request = page.getByRole("region", { name: "Request from Ravi Test" });
    await expect(request.getByLabel("My medicines, and if I took them")).toBeChecked();
    await expect(request.getByLabel(/My medical conditions/)).not.toBeChecked();
    await request.getByRole("button", { name: "Yes, share these" }).click();
    const allowed = page.getByRole("region", { name: "People who can see my records" });
    await expect(allowed.getByRole("heading", { name: "Ravi Test (son)" })).toBeVisible();
  });

  await test.step("the caregiver sees the day", async () => {
    await care.goto("/caregiver");
    await care.getByRole("link", { name: "Open Kamala Test" }).click();
    await expect(care.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
    await expect(care.getByText("These records are not recent")).toBeVisible();
    await expect(care.getByRole("region", { name: "Medicines today" }).getByText("0 of 1 taken")).toBeVisible();
    await expect(care.getByRole("region", { name: "Upcoming appointments" }).getByText("Eye doctor")).toBeVisible();
    await expect(care.getByText("Coming up: Eye doctor")).toBeVisible();
    await expect(care.getByRole("button", { name: /taken|I took it|Skip/ })).toHaveCount(0); // looking only
  });

  await test.step("what the elder records shows up after a refresh", async () => {
    await page.goto("/");
    await page.getByRole("region", { name: "Medicines today" }).getByRole("button", { name: "I took it: Vitamin D, morning" }).click();
    await expect(page.getByText("1 of 1 taken")).toBeVisible();
    await call(elder, "POST", `/checkins/${dayBefore(0)}/submit`, {
      answers: { ...usualAnswers, hydration_glasses: 5, wellbeing_mood: "very_low", wellbeing_message: "Please call me this evening." },
    });
    await care.getByRole("button", { name: "Refresh" }).click();
    await expect(care.getByRole("region", { name: "Medicines today" }).getByText("1 of 1 taken")).toBeVisible();
    await expect(care.getByRole("region", { name: "A message from Kamala" }).getByText("Please call me this evening.")).toBeVisible();
    await expect(care.getByText("Kamala may enjoy some company")).toBeVisible();
    await expect(care.getByRole("region", { name: "Today’s check-in" }).getByText("Finished")).toBeVisible();
  });

  await test.step("the answers can be read but not changed", async () => {
    await care.getByRole("link", { name: "Check-ins", exact: true }).click();
    await expect(care.getByText("Please call me this evening.")).toBeVisible();
    await expect(care.getByText("How long did you walk today?")).toBeVisible();
    await expect(care.getByRole("link", { name: /Change answers|Finish it now|Fill it in/ })).toHaveCount(0);
    const status = await call(caregiver, "PATCH", `/checkins/${dayBefore(0)}`, { answers: { hydration_glasses: 1 } }).catch((e: Error) => e.message);
    expect(status).toContain("403");
  });

  await test.step("trends and schedule open, medical details do not", async () => {
    await care.getByRole("link", { name: "Health trends", exact: true }).click();
    await expect(care.getByText("See how Kamala’s answers have changed over time.")).toBeVisible();
    await expect(care.getByRole("region", { name: "Needs attention" })).toBeVisible();
    await care.getByRole("link", { name: "Schedule", exact: true }).click();
    await expect(care.getByRole("region", { name: "Coming up" }).getByText("Eye doctor")).toBeVisible();
    await expect(care.getByRole("button", { name: /^Add/ })).toHaveCount(0);
    await care.getByRole("link", { name: "Details", exact: true }).click();
    await expect(care.getByText("Medical conditions, history and emergency contacts are not shared with you.")).toBeVisible();
  });

  await test.step("the elder allows changes to the schedule, and is told about them", async () => {
    await page.goto("/caregivers");
    await page.getByRole("button", { name: "Change what Ravi Test can see" }).click();
    await page.getByLabel("Let them add to and change my schedule").check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Let them add to and change my schedule")).toBeVisible();

    await care.goto(`/caregiver/${elder.id}/schedule`);
    await care.getByRole("button", { name: "Add item" }).click();
    await care.getByLabel("What is it?").fill("Lunch with Ravi");
    await care.getByRole("button", { name: "Add item" }).click();
    await expect(care.getByRole("region", { name: "Today", exact: true }).getByText("Lunch with Ravi")).toBeVisible();

    await page.goto("/notifications");
    await expect(page.getByRole("heading", { name: /Ravi Test.*/ }).first()).toBeVisible();
    await expect(page.getByText(/Lunch with Ravi/).first()).toBeVisible();
  });

  await test.step("access ends at once when the elder stops sharing", async () => {
    await page.goto("/caregivers");
    await page.getByRole("button", { name: "Stop sharing with Ravi Test" }).click();
    await page.getByRole("button", { name: "Yes, stop sharing" }).click();
    await expect(page.getByText("Nobody yet. Only you can see your records.")).toBeVisible();
    await care.reload();
    await expect(care.getByRole("heading", { name: "You cannot see this person’s records" })).toBeVisible();
    for (const path of ["overview", "trends?period=week", `days/${dayBefore(0)}`, "medications", "plan"]) {
      const refused = await call(caregiver, "GET", `/care/people/${elder.id}/${path}`).catch((e: Error) => e.message);
      expect(refused, path).toMatch(/: 40[34] /);
    }
  });
  await care.context().close();
});

test("the caregiver view is one press away for an older adult, and shows nothing without permission", async ({ page }) => {
  await signIn(page, elder);
  await page.getByRole("link", { name: "Caregiver view" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "People I care for" })).toBeVisible();
  await expect(page.getByText("Nobody shares their records with you yet.")).toBeVisible();
  await page.getByRole("link", { name: "My own page" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Kamala");
});
