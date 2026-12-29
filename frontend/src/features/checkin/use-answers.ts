"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useStoreCheckin } from "@/hooks/queries";
import type { IsoDate } from "@/lib/dates";
import { applyAnswer, missingRequired } from "@/lib/questionnaire";
import { checkinService } from "@/services";
import type { Answers, AnswerValue, Checkin, Question } from "@/types/api";

export type SaveState = "idle" | "saving" | "saved" | "waiting" | "error";

/**
 * Holds the answers on screen and saves each change shortly after it is made.
 * Saves run one at a time and in order. If one fails, its changes are kept and
 * sent again with the next save or when the person presses "Try again".
 *
 * A completed check-in must stay complete, so while it is being corrected nothing
 * is sent until every "must answer" question has an answer ("waiting").
 */
export function useAnswers(record: Checkin, questions: Question[]) {
  const day: IsoDate = record.date;
  const mustStayComplete = record.status === "completed";
  const [answers, setAnswers] = useState(record.answers);
  const latest = useRef<Answers>(record.answers);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<unknown>(null);

  const storeCheckin = useStoreCheckin();
  const store = useRef(storeCheckin);
  useEffect(() => {
    store.current = storeCheckin;
  });

  const pending = useRef<Record<string, AnswerValue | null>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef<Promise<boolean>>(Promise.resolve(true));

  /** Saves everything outstanding. Resolves to false if it could not be saved. */
  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    running.current = running.current.then(async () => {
      const batch = pending.current;
      if (Object.keys(batch).length === 0) return true;
      if (mustStayComplete && missingRequired(questions, latest.current).length > 0) {
        setSaveState("waiting");
        return false;
      }
      pending.current = {};
      setSaveState("saving");
      try {
        const saved: Checkin = await checkinService.save(day, batch);
        void store.current(saved);
        setSaveState("saved");
        setSaveError(null);
        return true;
      } catch (error) {
        pending.current = { ...batch, ...pending.current }; // newer answers win
        setSaveState("error");
        setSaveError(error);
        return false;
      }
    });
    return running.current;
  }, [day, mustStayComplete, questions]);

  const setAnswer = useCallback(
    (key: string, value: AnswerValue | null) => {
      latest.current = applyAnswer(questions, latest.current, key, value);
      setAnswers(latest.current);
      pending.current[key] = value;
      setSaveState("saving");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
    },
    [questions, flush],
  );

  // Save straight away when leaving the page or switching to another app.
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && void flush();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      void flush();
    };
  }, [flush]);

  return { answers, setAnswer, flush, saveState, saveError };
}
