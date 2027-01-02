"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import { applyTextSize, storedTextSize, textSizeStore } from "@/lib/text-size";
import { sessionService } from "@/services";
import type { Session, TextSize } from "@/types/api";
import { keys, useSession } from "./queries";

export const useTextSize = () => useSyncExternalStore(textSizeStore.subscribe, textSizeStore.get, textSizeStore.getOnServer);

function useSaveTextSize() {
  const client = useQueryClient();
  const saving = ["text-size"];
  return useMutation({
    mutationKey: saving,
    scope: { id: "text-size" }, // one at a time, so the last choice is the one that stays
    mutationFn: sessionService.saveTextSize,
    onMutate: (text_size: TextSize) =>
      void client.setQueryData<Session>(keys.session, (old) => old && { ...old, text_size }),
    onSettled: () => {
      if (client.isMutating({ mutationKey: saving }) === 1) void client.invalidateQueries({ queryKey: keys.session });
    },
  });
}

/** Changes the text on this device at once. When signed in, also remembers it for the account. */
export function useChangeTextSize(signedIn: boolean) {
  const { mutate } = useSaveTextSize();
  return (size: TextSize) => {
    applyTextSize(size);
    if (signedIn) mutate(size);
  };
}

/** After signing in: uses the size saved for the account, or saves the one chosen on this device. */
export function useTextSizeSync() {
  const { data: session } = useSession();
  const { mutate } = useSaveTextSize();
  const saved = session?.text_size;
  useEffect(() => {
    if (saved === undefined) return;
    if (saved) return applyTextSize(saved);
    const here = storedTextSize();
    if (here) mutate(here);
  }, [saved, mutate]);
}
