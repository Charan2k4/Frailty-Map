import { call, dayBefore, makeAccount, recordPastDay, usualAnswers, type Account } from "./accounts";

export const everythingShared = {
  share_checkins: true,
  share_medicines: true,
  share_schedule: true,
  share_medical: true,
  can_manage_schedule: true,
};

/** Four weeks of steady check-ins, then six days on which walking became much shorter. */
export async function recordShorterWalks(elder: Account): Promise<void> {
  const days = Array.from({ length: 24 }, (_, i) => i + 1);
  for (let i = 0; i < days.length; i += 6) {
    await Promise.all(
      days.slice(i, i + 6).map((ago) =>
        recordPastDay(elder, dayBefore(ago), { ...usualAnswers, mobility_walking: ago <= 6 ? "10_20" : "over_40" }),
      ),
    );
  }
  // Finishing a check-in in the app looks for lasting changes. These days were written directly, so ask for it here.
  await call(elder, "GET", "/analytics/trends?period=week");
}

export async function link(elder: Account, caregiver: Account, sharing = everythingShared): Promise<void> {
  const { code } = await call<{ code: string }>(elder, "POST", "/caregivers/invitations");
  await call(caregiver, "POST", "/care/requests", { code, relationship: "daughter" });
  const { requests } = await call<{ requests: { id: string }[] }>(elder, "GET", "/caregivers");
  await call(elder, "POST", `/caregivers/requests/${requests[0].id}/approve`, sharing);
}

/** One person with something on every page, and a caregiver who can see all of it. */
export async function fullScene(): Promise<{ elder: Account; caregiver: Account }> {
  const [elder, caregiver] = await Promise.all([makeAccount("Kamala Test"), makeAccount("Ravi Test", "caregiver")]);
  await Promise.all([
    recordShorterWalks(elder),
    call(elder, "PATCH", "/profile", { phone: "+91 98000 00000", date_of_birth: "1950-04-12" }),
    call(elder, "POST", "/medications", { name: "Vitamin D", dosage: "1 tablet", times: ["morning", "night"], reminder_times: { morning: "08:00" }, instructions: "After food" }),
    call(elder, "POST", "/schedules", { kind: "appointment", title: "Eye doctor", schedule_date: dayBefore(-2), start_time: "10:30", location: "City clinic", repeats: "none" }),
    call(elder, "POST", "/schedules", { kind: "activity", title: "Water the plants", schedule_date: dayBefore(0), repeats: "daily" }),
    call(elder, "POST", "/medical-tests", { name: "Blood test", last_completed_on: dayBefore(200), next_due_on: dayBefore(-3), instructions: "No breakfast before the test" }),
    call(elder, "POST", "/profile/emergency-contacts", { name: "Ravi", relationship: "son", phone: "+91 98000 00001" }),
  ]);
  await link(elder, caregiver);
  await call(elder, "PATCH", `/checkins/${dayBefore(0)}`, {
    answers: { ...usualAnswers, wellbeing_mood: "very_low", wellbeing_routine: "with_help", wellbeing_message: "I would love to play carrom again." },
  });
  return { elder, caregiver };
}
