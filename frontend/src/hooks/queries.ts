"use client";

/** Loads and changes data. After a change, everything that could show it is fetched again. */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { IsoDate } from "@/lib/dates";
import {
  analyticsService,
  checkinService,
  exerciseService,
  medicationService,
  profileService,
  type ListService,
  type MedicationInput,
} from "@/services";
import type { Answers, Checkin, DoseStatus, Home, Period, TimeSlot, Uuid } from "@/types/api";

const keys = {
  home: ["home"],
  trends: ["trends"],
  questionnaire: ["questionnaire"],
  checkin: (day: string) => ["checkin", day],
  checkinDays: ["checkin-days"],
  exercises: ["exercises"],
  exerciseLogs: ["exercise-logs"],
  medications: ["medications"],
  checklist: ["checklist"],
  profile: ["profile"],
} as const;

/** Refreshes the given data, plus Home and Trends, which summarise everything. */
function useRefresh() {
  const client = useQueryClient();
  return (...changed: (readonly string[])[]) =>
    Promise.all([keys.home, keys.trends, ...changed].map((queryKey) => client.invalidateQueries({ queryKey })));
}

// Analytics
export const useHome = () => useQuery({ queryKey: keys.home, queryFn: analyticsService.home });

export const useTrends = (period: Period) =>
  useQuery({
    queryKey: [...keys.trends, period],
    queryFn: () => analyticsService.trends(period),
    placeholderData: keepPreviousData, // keep the old charts on screen while a new period loads
  });

// Check-ins
export const useQuestionnaire = () =>
  useQuery({ queryKey: keys.questionnaire, queryFn: checkinService.questionnaire, staleTime: 5 * 60_000 });

export const useCheckin = (day: IsoDate | "today") =>
  useQuery({ queryKey: keys.checkin(day), queryFn: () => checkinService.get(day) });

export const useCheckinDays = (from: IsoDate, to: IsoDate) =>
  useQuery({
    queryKey: [...keys.checkinDays, from, to],
    queryFn: () => checkinService.list(from, to),
    placeholderData: keepPreviousData,
  });

/** Updates the check-in card and the week on Home, so they are right before the refresh arrives. */
function withCheckin(home: Home, checkin: Checkin): Home {
  const days = home.week.days.map((d) => (d.date === checkin.date ? { ...d, status: checkin.status } : d));
  return {
    ...home,
    ...(home.today === checkin.date && { checkin_status: checkin.status, checkin_progress: checkin.progress }),
    week: { ...home.week, days, completed: days.filter((d) => d.status === "completed").length },
  };
}

/** Stores a saved check-in where every screen will find it. */
export function useStoreCheckin() {
  const client = useQueryClient();
  const refresh = useRefresh();
  return (checkin: Checkin) => {
    client.setQueryData(keys.checkin(checkin.date), checkin);
    client.setQueryData<Checkin>(keys.checkin("today"), (old) => (old?.date === checkin.date ? checkin : old));
    client.setQueryData<Home>(keys.home, (old) => old && withCheckin(old, checkin));
    return refresh(keys.checkinDays);
  };
}

export function useSubmitCheckin(day: IsoDate) {
  const store = useStoreCheckin();
  return useMutation({
    mutationFn: (answers: Answers) => checkinService.submit(day, answers),
    onSuccess: (checkin) => void store(checkin),
  });
}

// Exercises
export const useExercises = () => useQuery({ queryKey: keys.exercises, queryFn: exerciseService.library });

export const useExerciseLogs = (day: IsoDate) =>
  useQuery({ queryKey: [...keys.exerciseLogs, day], queryFn: () => exerciseService.logs(day, day) });

export function useSaveExercise(id: Uuid, day: IsoDate) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (log: { completed: boolean; repetitions: number | null } | null) => {
      if (log) await exerciseService.save(id, day, log);
      else await exerciseService.remove(id, day);
    },
    onSuccess: () => refresh(keys.exercises, keys.exerciseLogs),
  });
}

// Medicines
export const useMedications = () => useQuery({ queryKey: keys.medications, queryFn: medicationService.list });

export const useChecklist = (day: IsoDate) =>
  useQuery({ queryKey: [...keys.checklist, day], queryFn: () => medicationService.checklist(day) });

export function useRecordDose(day: IsoDate) {
  const client = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (dose: { id: Uuid; slot: TimeSlot; status: DoseStatus | null }) =>
      medicationService.record(dose.id, day, dose.slot, dose.status),
    onSuccess: (checklist) => {
      // Show the tick straight away, then refresh the summaries in the background.
      client.setQueryData([...keys.checklist, day], checklist);
      client.setQueryData<Home>(keys.home, (old) => (old?.today === day ? { ...old, medication: checklist } : old));
      void refresh();
    },
  });
}

export function useMedicationChanges() {
  const refresh = useRefresh();
  const onSuccess = () => refresh(keys.medications, keys.checklist);
  return {
    create: useMutation({ mutationFn: medicationService.create, onSuccess }),
    update: useMutation({
      mutationFn: ({ id, item }: { id: Uuid; item: MedicationInput }) => medicationService.update(id, item),
      onSuccess,
    }),
    remove: useMutation({ mutationFn: medicationService.remove, onSuccess }),
  };
}

// Profile
export const useProfile = () => useQuery({ queryKey: keys.profile, queryFn: profileService.get });

export function useUpdateProfile() {
  const client = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: profileService.update,
    onSuccess: (profile, changes) => {
      client.setQueryData(keys.profile, profile);
      // A new time zone can change which day is "today", so everything is reloaded.
      return changes.timezone ? client.invalidateQueries() : refresh();
    },
  });
}

// Simple lists
export function useRecordList<Item, Input>(service: ListService<Item, Input>) {
  const refresh = useRefresh();
  const onSuccess = () => refresh([service.path]);
  return {
    query: useQuery({ queryKey: [service.path], queryFn: service.list }),
    create: useMutation({ mutationFn: service.create, onSuccess }),
    update: useMutation({ mutationFn: ({ id, item }: { id: Uuid; item: Input }) => service.update(id, item), onSuccess }),
    remove: useMutation({ mutationFn: service.remove, onSuccess }),
  };
}
