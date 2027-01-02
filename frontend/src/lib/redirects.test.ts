import { expect, it } from "vitest";
import { redirectFor } from "./redirects";

it("lets signed-out visitors see only the sign-in pages", () => {
  expect(redirectFor("/login", false, undefined)).toBeNull();
  for (const page of ["/", "/trends", "/caregiver"]) expect(redirectFor(page, false, undefined)).toBe("/login");
});

it("keeps caregivers in their own area", () => {
  for (const page of ["/", "/check-in", "/caregivers", "/login"]) expect(redirectFor(page, true, "caregiver")).toBe("/caregiver");
  for (const page of ["/caregiver", "/caregiver/123/trends", "/notifications"]) expect(redirectFor(page, true, "caregiver")).toBeNull();
});

it("lets older adults see their own pages and the caregiver view", () => {
  for (const page of ["/", "/caregivers", "/caregiver"]) expect(redirectFor(page, true, "elderly")).toBeNull();
  expect(redirectFor("/register", true, "elderly")).toBe("/");
});
