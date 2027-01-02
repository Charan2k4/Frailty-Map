import { SectionIcon } from "./section-icon";

export interface ReviewRow {
  key: string;
  question: string;
  answer: string | null;
  required?: boolean;
}

/** Questions and answers for one area of the check-in. Shared by the check-in and history screens. */
export function AnswersReview({
  sectionKey,
  title,
  rows,
  action,
}: {
  sectionKey: string;
  title: string;
  rows: ReviewRow[];
  action?: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
      <div className="mb-2 flex items-center justify-between gap-4">
        <h3 className="flex items-center gap-3 text-xl font-bold">
          <SectionIcon section={sectionKey} className="size-7 shrink-0 text-primary" />
          {title}
        </h3>
        {action}
      </div>
      <dl className="divide-y divide-line">
        {rows.map((row) => (
          <div key={row.key} className="py-3">
            <dt className="text-muted">{row.question}</dt>
            <dd className="text-lg font-semibold break-words whitespace-pre-line">
              {row.answer ?? (
                <span className={row.required ? "text-danger" : "font-normal text-muted"}>
                  {row.required ? "Still to answer" : "Skipped"}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
