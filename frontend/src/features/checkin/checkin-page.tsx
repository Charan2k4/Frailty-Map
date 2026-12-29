"use client";

import { ArrowLeft, ArrowRight, Check, CircleCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, LinkButton } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { Alert, QueryView, SaveError } from "@/components/ui/feedback";
import { ProgressBar } from "@/components/ui/progress-bar";
import { useCheckin, useQuestionnaire, useSubmitCheckin } from "@/hooks/queries";
import { errorMessage } from "@/lib/api-client";
import { formatDate, type IsoDate } from "@/lib/dates";
import { answerLabel, missingRequired, visibleQuestions } from "@/lib/questionnaire";
import type { Answers, Checkin, Questionnaire } from "@/types/api";
import { AnswersReview } from "./answers-review";
import { QuestionField } from "./question-field";
import { SectionIcon } from "./section-icon";
import { useAnswers, type SaveState } from "./use-answers";

export function CheckinPage({ date }: { date?: IsoDate }) {
  const checkin = useCheckin(date ?? "today");
  const questionnaire = useQuestionnaire();
  const [finished, setFinished] = useState(false);
  const [changing, setChanging] = useState(false);

  return (
    <QueryView query={checkin} loadingLabel="Opening your check-in…">
      {(record) => {
        const title = date ? "Check-in" : "Daily check-in";
        if (!record.editable) {
          return (
            <>
              <PageHeader title={title}>{formatDate(record.date, "full")}</PageHeader>
              <Alert tone="notice">
                <p className="text-lg">This day can no longer be changed.</p>
                <LinkButton variant="secondary" className="mt-3" href={`/history?date=${record.date}`}>
                  See what was recorded
                </LinkButton>
              </Alert>
            </>
          );
        }
        if (record.status === "completed" && !changing) {
          return <Finished record={record} justNow={finished} onChange={() => setChanging(true)} />;
        }
        return (
          <QueryView query={questionnaire} loadingLabel="Opening your check-in…">
            {(q) => (
              <CheckinFlow
                key={record.date}
                title={title}
                record={record}
                questionnaire={q}
                onFinished={() => {
                  setFinished(true);
                  setChanging(false);
                  window.scrollTo({ top: 0 });
                }}
              />
            )}
          </QueryView>
        );
      }}
    </QueryView>
  );
}

function Finished({ record, justNow, onChange }: { record: Checkin; justNow: boolean; onChange: () => void }) {
  return (
    <div className="flex flex-col items-start gap-5 rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <CircleCheck aria-hidden className="size-16 text-good" />
      <div role="status">
        <h1 className="text-3xl font-bold">{justNow ? "Thank you. All done!" : "This check-in is complete"}</h1>
        <p className="mt-1 text-lg text-muted">Your answers for {formatDate(record.date)} are saved.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <LinkButton href="/">Go to Home</LinkButton>
        <LinkButton variant="secondary" href={`/history?date=${record.date}`}>
          See my answers
        </LinkButton>
        <Button variant="secondary" onClick={onChange}>
          Change my answers
        </Button>
      </div>
    </div>
  );
}

const saveText: Record<SaveState, string> = {
  idle: "Your answers are saved as you go.",
  saving: "Saving…",
  saved: "Saved",
  waiting: "Not saved yet",
  error: "Not saved yet",
};

/** One step per area, then a final step to look over the answers. */
function CheckinFlow({
  title,
  record,
  questionnaire,
  onFinished,
}: {
  title: string;
  record: Checkin;
  questionnaire: Questionnaire;
  onFinished: () => void;
}) {
  const router = useRouter();
  const sections = questionnaire.sections;
  const questions = useMemo(() => sections.flatMap((s) => s.questions), [sections]);
  const { answers, setAnswer, flush, saveState, saveError } = useAnswers(record, questions);
  const submit = useSubmitCheckin(record.date);
  const [leaving, setLeaving] = useState(false);

  // Carry on from the first area that still needs an answer.
  const [step, setStep] = useState(() => firstUnfinished(questionnaire, record.answers));
  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  const visible = visibleQuestions(questions, answers);
  const answered = visible.filter((q) => answers[q.key] !== undefined).length;
  const missing = missingRequired(questions, answers);
  const reviewing = step === sections.length;
  const section = sections[step];
  const resumed = record.status === "in_progress" && record.progress.answered > 0;

  const goTo = (next: number) => {
    void flush();
    setStep(next);
  };

  async function finish() {
    // Submitting sends every answer, so it also covers any earlier save that failed.
    await flush();
    submit.mutate(answers, { onSuccess: onFinished });
  }

  async function leave() {
    setLeaving(true);
    if (await flush()) router.push("/");
    else setLeaving(false);
  }

  return (
    <>
      <PageHeader title={title}>{formatDate(record.date, "full")}</PageHeader>

      <div className="mb-6 space-y-2">
        <div className="flex flex-wrap justify-between gap-x-4 text-lg">
          <span className="font-semibold">
            Step {step + 1} of {sections.length + 1}
          </span>
          <span className="text-muted">
            {answered} of {visible.length} questions answered
          </span>
        </div>
        <ProgressBar value={answered} max={visible.length} label="Questions answered" />
      </div>

      {resumed && step === firstUnfinished(questionnaire, record.answers) && saveState === "idle" && (
        <Alert className="mb-6">
          <p className="text-lg">Welcome back. Your earlier answers are still here.</p>
        </Alert>
      )}

      <h2 ref={heading} tabIndex={-1} className="mb-4 flex items-center gap-3 text-2xl font-bold">
        {section && <SectionIcon section={section.key} className="size-8 text-primary" />}
        {section?.title ?? "Check your answers"}
      </h2>

      {reviewing ? (
        <div className="space-y-4">
          {missing.length > 0 && (
            <Alert tone="notice">
              <p className="text-lg font-semibold">
                {missing.length === 1 ? "1 question still needs an answer." : `${missing.length} questions still need an answer.`}
              </p>
              <Button
                variant="secondary"
                className="mt-3"
                onClick={() => goTo(sections.findIndex((s) => s.key === missing[0].section_key))}
              >
                Answer {missing.length === 1 ? "it" : "them"} now
              </Button>
            </Alert>
          )}
          {sections.map((s, index) => (
            <AnswersReview
              key={s.key}
              sectionKey={s.key}
              title={s.title}
              rows={visible
                .filter((q) => q.section_key === s.key)
                .map((q) => ({
                  key: q.key,
                  question: q.question_text,
                  answer: answers[q.key] === undefined ? null : answerLabel(q, answers[q.key]),
                  required: q.is_required,
                }))}
              action={
                <Button variant="quiet" aria-label={`Change ${s.title}`} onClick={() => goTo(index)}>
                  Change
                </Button>
              }
            />
          ))}
          <SaveError error={submit.error} />
        </div>
      ) : (
        <div className="space-y-4">
          {visible
            .filter((q) => q.section_key === section.key)
            .map((q) => (
              <QuestionField key={q.key} question={q} value={answers[q.key]} onChange={(value) => setAnswer(q.key, value)} />
            ))}
        </div>
      )}

      {saveState === "waiting" && !reviewing && (
        <Alert tone="notice" className="mt-4">
          <p className="text-lg">
            Your change needs one more answer before it can be saved: {missing.map((q) => q.short_title).join(", ")}.
          </p>
        </Alert>
      )}

      {saveState === "error" && (
        <Alert tone="danger" className="mt-4">
          <p className="text-lg">{errorMessage(saveError)}</p>
          <Button variant="secondary" className="mt-3" onClick={() => void flush()}>
            Try again
          </Button>
        </Alert>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {reviewing ? (
          <Button className="sm:order-2" busy={submit.isPending} disabled={missing.length > 0} onClick={() => void finish()}>
            <Check aria-hidden className="size-6" /> Finish check-in
          </Button>
        ) : (
          <Button className="sm:order-2" onClick={() => goTo(step + 1)}>
            {step === sections.length - 1 ? "Check my answers" : "Next"} <ArrowRight aria-hidden className="size-6" />
          </Button>
        )}
        <Button variant="secondary" disabled={step === 0} onClick={() => goTo(step - 1)}>
          <ArrowLeft aria-hidden className="size-6" /> Back
        </Button>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <Button variant="quiet" disabled={leaving} onClick={() => void leave()}>
          Save and finish later
        </Button>
        <p role="status" className="text-muted">
          {saveText[saveState]}
        </p>
      </div>
    </>
  );
}

function firstUnfinished(questionnaire: Questionnaire, answers: Answers): number {
  const [first] = missingRequired(
    questionnaire.sections.flatMap((s) => s.questions),
    answers,
  );
  return first ? questionnaire.sections.findIndex((s) => s.key === first.section_key) : questionnaire.sections.length;
}
