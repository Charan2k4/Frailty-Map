import { expect, test } from "@playwright/test";
import { dayBefore, call, makeAccount, removeAccounts, signIn, type Account } from "./accounts";

/** Workflow 1: check-in, exercises, medicines, then the dashboard and trends. */

let elder: Account;
test.beforeAll(async () => {
  elder = await makeAccount("Kamala Test");
});
test.afterAll(removeAccounts);

const message = "I would love to play carrom again.";

test("an older adult completes the day", async ({ page }) => {
  await signIn(page, elder);

  await test.step("adds a medicine and marks it as taken", async () => {
    await page.goto("/profile");
    const medicines = page.getByRole("region", { name: "My medicines" });
    await medicines.getByRole("button", { name: "Add medicine" }).click();
    await medicines.getByLabel("Name of medicine").fill("Vitamin D");
    await medicines.getByLabel("Dose").fill("1 tablet");
    await medicines.getByLabel("Morning").check();
    await medicines.getByLabel("Morning: at what time?").fill("08:00");
    await medicines.getByRole("button", { name: "Add medicine" }).click();
    await expect(medicines.getByText("Morning at 8:00 am · every day")).toBeVisible();

    await page.goto("/");
    const today = page.getByRole("region", { name: "Medicines today" });
    await today.getByRole("button", { name: "I took it: Vitamin D, morning" }).click();
    await expect(today.getByText("1 of 1 taken")).toBeVisible();
  });

  await test.step("records an exercise with repetitions", async () => {
    await page.goto("/exercises");
    const card = page.getByRole("article").first();
    const name = await card.getByRole("heading").first().textContent();
    await card.getByRole("button", { name: "5 more (times)" }).click();
    await card.getByRole("button", { name: "One more (times)" }).click();
    await card.getByRole("button", { name: `Mark as done: ${name}` }).click();
    await expect(card.getByText("Done today: 6 times")).toBeVisible();
  });

  await test.step("fills in the check-in with the new questions", async () => {
    await page.goto("/check-in");
    const next = page.getByRole("button", { name: "Next" });
    await page.getByRole("radio", { name: "Around 10–20 minutes" }).check();
    for (const group of await page.getByRole("group", { name: /Must answer/ }).all()) {
      if ((await group.getByRole("radio", { checked: true }).count()) === 0) await group.getByRole("radio").last().check();
    }
    await next.click();

    await expect(page.getByRole("heading", { name: "Tiredness" })).toBeVisible();
    await page.getByRole("group", { name: /Must answer/ }).getByRole("radio").first().check();
    await next.click();

    await expect(page.getByRole("heading", { name: "Appetite and food" })).toBeVisible();
    await page.getByRole("group", { name: /Must answer/ }).first().getByRole("radio").first().check();
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^One more/ }).first().click();
    await next.click();

    await expect(page.getByRole("heading", { name: "Sleep" })).toBeVisible();
    await expect(page.getByText("Was your sleep disturbed last night?")).toHaveCount(0);
    await page.getByRole("button", { name: "None", exact: true }).click();
    await next.click();

    await expect(page.getByRole("heading", { name: "Water" })).toBeVisible();
    for (let i = 0; i < 6; i++) await page.getByRole("button", { name: /^One more/ }).click();
    await next.click();

    await expect(page.getByRole("heading", { name: "Mind and mood" })).toBeVisible();
    for (const mood of ["Lonely", "Dull", "Okay", "Happy"]) await expect(page.getByRole("radio", { name: mood })).toBeVisible();
    await expect(page.getByText("How was your memory today?")).toHaveCount(0);
    await expect(page.getByRole("group", { name: /Did you complete your routine activities\?/ })).toBeVisible();

    // Leaving a "must answer" question empty blocks the last step and points back to it.
    await page.getByRole("button", { name: "Check my answers" }).click();
    await expect(page.getByText("1 question still needs an answer.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Finish check-in" })).toBeDisabled();
    await page.getByRole("button", { name: "Answer it now" }).click();

    await page.getByRole("radio", { name: "Happy" }).check();
    await page.getByRole("textbox", { name: /activities you would enjoy/ }).fill(message);
    await page.getByRole("button", { name: "Check my answers" }).click();
    await expect(page.getByText(message)).toBeVisible();
    await page.getByRole("button", { name: "Finish check-in" }).click();
    await expect(page.getByRole("heading", { name: "Thank you. All done!" })).toBeVisible();
  });

  await test.step("sees it on the dashboard", async () => {
    await page.getByRole("link", { name: "Go to Home" }).click();
    await expect(page.getByRole("heading", { name: "Today’s check-in is done" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Medicines today" }).getByText("1 of 1 taken")).toBeVisible();
    await expect(page.getByRole("region", { name: "Exercises today" }).getByText("(6 times)")).toBeVisible();
    const saved = await call<{ status: string; answers: Record<string, unknown> }>(elder, "GET", "/checkins/today");
    expect(saved.status).toBe("completed");
    expect(saved.answers).toMatchObject({ wellbeing_message: message, wellbeing_mood: "good", sleep_wakings: 0, hydration_glasses: 6 });
  });

  await test.step("sees it in the trends", async () => {
    await page.goto("/trends");
    await expect(page.getByRole("button", { name: /table/i })).toHaveCount(0);
    const areas = page.getByRole("navigation", { name: "Choose what to see" });
    await expect(areas.getByRole("button")).toHaveText(["Mobility", "Tiredness", "Appetite and food", "Sleep", "Water", "Mind and mood", "Exercises", "Medicines"]);
    await expect(page.getByRole("region", { name: "Needs attention" }).getByText("There are not enough check-ins yet to tell.")).toBeVisible();
    await areas.getByRole("button", { name: "Water" }).click();
    await expect(page.getByText("Average 6 glasses")).toBeVisible();
    for (const period of ["Month", "6 months", "Year", "Week"]) {
      await page.getByText(period, { exact: true }).click();
      await expect(page.getByRole("radio", { name: period, exact: true })).toBeChecked();
      await expect(page.getByText("Average 6 glasses")).toBeVisible();
    }
  });

  await test.step("finds the answers under past check-ins", async () => {
    await page.goto("/");
    await page.getByRole("link", { name: "Past check-ins" }).click();
    await expect(page.getByText(message)).toBeVisible();
    await page.goto(`/history?date=${dayBefore(1)}`);
    await expect(page.getByText("No check-in was recorded on this day.")).toBeVisible();
  });
});

test("the profile can be changed, and mistakes are explained", async ({ page }) => {
  await signIn(page, elder);
  await page.goto("/profile");
  await page.getByRole("button", { name: "Change my details" }).click();
  await page.getByLabel("Date of birth").fill("1951-02-03");
  await page.getByLabel("Phone").fill("+91 98000 00000");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("3 February 1951")).toBeVisible();

  const medicines = page.getByRole("region", { name: "My medicines" });
  await medicines.getByRole("button", { name: "Add medicine" }).click();
  await medicines.getByLabel("Name of medicine").fill("Calcium");
  await medicines.getByLabel("Night").check();
  await medicines.getByLabel("How often?").selectOption({ label: "On certain days of the week" });
  await medicines.getByRole("button", { name: "Add medicine" }).click();
  await expect(medicines.getByText("Please choose at least one: Which days?")).toBeVisible();
  await medicines.getByLabel("Monday").check();
  await medicines.getByRole("button", { name: "Add medicine" }).click();
  await expect(medicines.getByText("Night · on Monday")).toBeVisible();

  await medicines.getByRole("button", { name: "Remove Calcium" }).click();
  await medicines.getByRole("button", { name: "Yes, remove" }).click();
  await expect(medicines.getByText("Night · on Monday")).toHaveCount(0);
});
