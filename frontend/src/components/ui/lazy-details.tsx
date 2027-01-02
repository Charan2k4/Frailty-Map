"use client";

import { useState } from "react";

/** A section that is closed at first. What is inside is only loaded once it is opened. */
export function LazyDetails({ title, children }: { title: string; children: () => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="mt-2" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="min-h-12 py-2 text-lg font-semibold text-primary underline underline-offset-4">{title}</summary>
      {open && children()}
    </details>
  );
}
