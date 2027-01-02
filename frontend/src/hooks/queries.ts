"use client";

/** Loads and changes data. After a change, everything that could show it is fetched again. */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { IsoDate } from "@/lib/dates";
import {
  alertService,
  analyticsService,
  caregiverService,
  careService,
  checkinService,
  exerciseService,
  medicationService,
  notificationService,
  planService,
  profileService,
  sessionService,
  type ListService,
  type MedicationInput,
} from "@/services";
import type {
  Answers,
  Caregivers,
  Checkin,
  DayStatus,
  DoseStatus,
  Home,
  Notifications,
  Period,
  Sharing,
  TimeSlot,
  Uuid,
} from "@/types/api";
import { usePerson } from "./use-person";

export const keys = {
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
  session: ["session"],
  plan: ["plan"],
  alerts: ["alerts"],
  notifications: ["notifications"],
  caregivers: ["caregivers"],
  care: ["care"], // everything on the caregiver pages
} as const;

/** While a page is open, how often it looks for news from somebody else's device. */
const CHECK_AGAIN = 60_000;

/** Refreshes the given data, plus Home and Trends, which summarise everything. */
function useRefresh() {
  const client = useQueryClient();
  return (...changed: (readonly string[])[]) =>
    Promise.all(
      [keys.home, keys.trends, keys.plan, keys.care, ...changed].map((queryKey) => client.invalidateQueries({ queryKey })),
    );
}

/** Whose records to load, and the start of their cache key. */
function useWhose() {
  const id = usePerson()?.id ?? null;
  return { id, scope: id ? [...keys.care, id] : [] };
}

// Account
export const useSession = () => useQuery({ queryKey: keys.session, queryFn: sessionService.get, staleTime: 5 * 60_000 });

// Analytics
export const useHome = () => useQuery({ queryKey: keys.home, queryFn: analyticsService.home });

export function useTrends(period: Period) {
  const whose = useWhose();
  return useQuery({
    queryKey: [...whose.scope, ...keys.trends, period],
    queryFn: () => analyticsService.trends(period, whose.id),
    placeholderData: keepPreviousData, // keep the old charts on screen while a new period loads
  });
}

// Needs attention
export function useAlertHistory() {
  const whose = useWhose();
  return useQuery({ queryKey: [...whose.scope, ...keys.alerts], queryFn: () => alertService.history(whose.id) });
}

export function useReviewAlert(id: Uuid) {
  const whose = useWhose();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (review: { status: "acknowledged" | "resolved"; note: string | null }) => alertService.review(id, review, whose.id),
    onSuccess: () => refresh(keys.alerts, keys.notifications),
  });
}

// Check-ins
export const useQuestionnaire = () =>
  useQuery({ queryKey: keys.questionnaire, queryFn: checkinService.questionnaire, staleTime: 5 * 60_000 });

export const useCheckin = (day: IsoDate | "today") =>
  useQuery({ queryKey: keys.checkin(day), queryFn: () => checkinService.get(day) });

export function useCheckinDays(from: IsoDate, to: IsoDate) {
  const whose = useWhose();
  return useQuery({
    queryKey: [...whose.scope, ...keys.checkinDays, from, to],
    queryFn: () => checkinService.list(from, to, whose.id),
    placeholderData: keepPreviousData,
  });
}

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
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (answers: Answers) => checkinService.submit(day, answers),
    onSuccess: (checkin) => {
      void store(checkin);
      void refresh(keys.notifications);
    },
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
      void refresh(keys.notifications);
    },
  });
}

export const useStoppedMedications = () =>
  useQuery({ queryKey: [...keys.medications, "stopped"], queryFn: medicationService.stopped });

export function useMedicationChanges() {
  const refresh = useRefresh();
  const onSuccess = () => refresh(keys.medications, keys.checklist, keys.notifications);
  return {
    restart: useMutation({ mutationFn: medicationService.restart, onSuccess }),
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
      return changes.timezone ? client.invalidateQueries() : refresh(keys.session);
    },
  });
}

// Simple lists
export function useRecordList<Item, Input>(service: ListService<Item, Input>) {
  const refresh = useRefresh();
  const onSuccess = () => refresh([service.path], keys.notifications);
  return {
    query: useQuery({ queryKey: [service.path], queryFn: service.list }),
    create: useMutation({ mutationFn: service.create, onSuccess }),
    update: useMutation({ mutationFn: ({ id, item }: { id: Uuid; item: Input }) => service.update(id, item), onSuccess }),
    remove: useMutation({ mutationFn: service.remove, onSuccess }),
  };
}

// Schedule and medical tests
export function usePlan() {
  const whose = useWhose();
  return useQuery({ queryKey: [...whose.scope, ...keys.plan], queryFn: () => planService.get(whose.id) });
}

/** Marks an item done or skipped for one day. null takes the mark away. */
export function useMarkItem() {
  const client = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, day, status }: { id: Uuid; day: IsoDate; status: DayStatus | null }) => planService.mark(id, day, status),
    onSuccess: (plan) => {
      client.setQueryData(keys.plan, plan);
      client.setQueryData<Home>(keys.home, (old) => (old?.today === plan.date ? { ...old, schedule_today: plan.today } : old));
      void refresh(keys.notifications);
    },
  });
}

export function useCompleteTest(id: Uuid, listKey: string) {
  const whose = useWhose();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (done: { completed_on: IsoDate; next_due_on: IsoDate | null }) => planService.completeTest(id, done, whose.id),
    onSuccess: () => refresh([listKey], keys.notifications),
  });
}

// Notifications
export const useNotifications = () =>
  useQuery({ queryKey: keys.notifications, queryFn: notificationService.sync, refetchInterval: CHECK_AGAIN * 5 });

export function useNotificationChanges() {
  const client = useQueryClient();
  const refresh = useRefresh();
  const store = (list: Notifications) => client.setQueryData(keys.notifications, list);
  return {
    read: useMutation({ mutationFn: notificationService.read, onSuccess: store }),
    done: useMutation({
      mutationFn: notificationService.done,
      onSuccess: (list) => {
        store(list);
        void refresh(keys.checklist, ["/medical-tests"]);
      },
    }),
  };
}

// The people who may see my records
export const useCaregivers = () =>
  useQuery({ queryKey: keys.caregivers, queryFn: caregiverService.list, refetchInterval: CHECK_AGAIN });

export function useCaregiverChanges() {
  const client = useQueryClient();
  const reload = () =>
    Promise.all([keys.caregivers, keys.notifications].map((queryKey) => client.invalidateQueries({ queryKey })));
  const store = (list: Caregivers) => {
    client.setQueryData(keys.caregivers, list);
    void client.invalidateQueries({ queryKey: keys.notifications });
  };
  return {
    invite: useMutation({ mutationFn: caregiverService.invite, onSuccess: reload }),
    cancelInvitation: useMutation({ mutationFn: caregiverService.cancelInvitation, onSuccess: reload }),
    approve: useMutation({
      mutationFn: ({ id, sharing }: { id: Uuid; sharing: Sharing }) => caregiverService.approve(id, sharing),
      onSuccess: store,
    }),
    reject: useMutation({ mutationFn: caregiverService.reject, onSuccess: store }),
    share: useMutation({
      mutationFn: ({ id, sharing }: { id: Uuid; sharing: Sharing }) => caregiverService.share(id, sharing),
      onSuccess: store,
    }),
    end: useMutation({ mutationFn: caregiverService.end, onSuccess: reload }),
  };
}

// The people whose records I may see
export const useCarePeople = () =>
  useQuery({ queryKey: [...keys.care, "people"], queryFn: careService.people, refetchInterval: CHECK_AGAIN });

export const useCareOverview = (person: Uuid) =>
  useQuery({
    queryKey: [...keys.care, person, "overview"],
    queryFn: () => careService.overview(person),
    refetchInterval: CHECK_AGAIN,
  });

export const useCareDay = (person: Uuid, day: IsoDate) =>
  useQuery({ queryKey: [...keys.care, person, "day", day], queryFn: () => careService.day(person, day) });

export const useCareMedicines = (person: Uuid) =>
  useQuery({ queryKey: [...keys.care, person, "medicines"], queryFn: () => careService.medicines(person) });

export const useMedicalDetails = (person: Uuid) =>
  useQuery({ queryKey: [...keys.care, person, "medical"], queryFn: () => careService.medical(person) });

export function useCareChanges() {
  const client = useQueryClient();
  const reload = () =>
    Promise.all([keys.care, keys.session, keys.notifications].map((queryKey) => client.invalidateQueries({ queryKey })));
  return {
    ask: useMutation({ mutationFn: careService.ask, onSuccess: reload }),
    withdraw: useMutation({ mutationFn: careService.withdraw, onSuccess: reload }),
    leave: useMutation({ mutationFn: careService.leave, onSuccess: reload }),
  };
}
