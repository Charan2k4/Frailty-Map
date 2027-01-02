import { Activity } from "lucide-react";

/** On a phone it does not grow with the text size, so that Reminders fits beside it. */
export function Brand() {
  return (
    <span className="flex items-center gap-1.5 text-[min(1rem,4.2vw)] font-bold text-primary sm:text-xl lg:gap-2 lg:text-2xl">
      <span className="flex size-[min(2rem,8.5vw)] items-center justify-center rounded-lg bg-primary text-white sm:size-9">
        <Activity aria-hidden className="size-[min(1.25rem,5.5vw)] sm:size-6" />
      </span>
      FrailtyMap
    </span>
  );
}
