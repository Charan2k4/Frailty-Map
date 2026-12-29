"use client";

import { useEffect } from "react";
import { LoadError } from "@/components/ui/feedback";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return <LoadError error={error} onRetry={retry} />;
}
