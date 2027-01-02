import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { removeAccounts, signIn, type Account } from "./accounts";
import { fullScene } from "./scene";

/** Every page, at every text size: nothing runs off the side, nothing is too small to press, no accessibility faults. */

let elder: Account;
let caregiver: Account;
test.beforeAll(async () => {
  ({ elder, caregiver } = await fullScene());
});
test.afterAll(removeAccounts);

const steps = ["Small", "Medium", "Large"] as const;
type Size = (typeof steps)[number];

async function setTextSize(page: Page, size: Size) {
  const group = page.getByRole("group", { name: "Text size" });
  for (;;) {
    const text = (await group.textContent()) ?? "";
    const step = steps.indexOf(size) - steps.findIndex((s) => text.includes(s));
    if (step === 0) return;
    await group.getByRole("button", { name: step > 0 ? "Larger text" : "Smaller text" }).click();
  }
}

async function check(page: Page, name: string, size: Size) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator(".animate-spin")).toHaveCount(0);
  if (process.env.SCREENSHOTS) {
    const file = `${test.info().project.name}-${name}-${size}.png`;
    await page.screenshot({ path: `${process.env.SCREENSHOTS}/${file}`, fullPage: true });
  }
  const faults = await page.evaluate(() => {
    const found: string[] = [];
    if (document.documentElement.scrollWidth > window.innerWidth) found.push(`the page is ${document.documentElement.scrollWidth}px wide`);
    for (const el of document.querySelectorAll<HTMLElement>("main button, main a, header button, header a, nav a, nav button, summary, input, select")) {
      const target = el.closest("label") ?? el;
      const box = target.getBoundingClientRect();
      if (box.width === 0 || target.closest(".sr-only") || el.classList.contains("sr-only")) continue;
      const label = (el.getAttribute("aria-label") ?? el.textContent ?? el.tagName).trim().slice(0, 40);
      if (box.height < 40) found.push(`"${label}" is only ${Math.round(box.height)}px high`);
      if (box.left < -1 || box.right > window.innerWidth + 1) found.push(`"${label}" runs off the side`);
      if (["BUTTON", "A"].includes(el.tagName) && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline")
        found.push(`the text of "${label}" does not fit`);
    }
    return found;
  });
  expect.soft(faults, `${name} at ${size}`).toEqual([]);
  if (size === "Medium") {
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect.soft(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`), name).toEqual([]);
  }
}

async function visitAll(page: Page, pages: Record<string, string>) {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  for (const size of steps) {
    await setTextSize(page, size);
    for (const [name, path] of Object.entries(pages)) {
      await page.goto(path);
      await check(page, name, size);
    }
  }
  expect.soft(errors).toEqual([]);
}

test("pages for older adults", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, elder);
  await visitAll(page, {
    home: "/",
    checkin: "/check-in",
    exercises: "/exercises",
    trends: "/trends",
    schedule: "/schedule",
    caregivers: "/caregivers",
    profile: "/profile",
    history: "/history",
    reminders: "/notifications",
    "caregiver-view": "/caregiver",
  });
});

test("pages for caregivers", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, caregiver);
  const person = `/caregiver/${elder.id}`;
  await visitAll(page, {
    people: "/caregiver",
    account: "/caregiver/account",
    overview: person,
    "care-trends": `${person}/trends`,
    "care-checkins": `${person}/check-ins`,
    "care-schedule": `${person}/schedule`,
    "care-details": `${person}/details`,
  });
});

test("sign-in pages", async ({ page }) => {
  for (const path of ["/login", "/register"]) {
    await page.goto(path);
    for (const size of steps) {
      await setTextSize(page, size);
      await check(page, path.slice(1), size);
    }
  }
});
