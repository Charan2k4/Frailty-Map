/** A phone number that starts a call. Only the digits and a leading + are dialled. */
export function PhoneLink({ number, className, children }: { number: string; className?: string; children?: React.ReactNode }) {
  return (
    <a
      className={className ?? "inline-flex min-h-12 items-center text-lg font-semibold text-primary underline underline-offset-4"}
      href={`tel:${number.replace(/[^\d+]/g, "")}`}
    >
      {children ?? number}
    </a>
  );
}
