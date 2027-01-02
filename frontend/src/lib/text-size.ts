import type { TextSize } from "@/types/api";

/** Small, medium and large. The sizes themselves are in globals.css. */
export const textSizes: { value: TextSize; label: string; scale: number }[] = [
  { value: "small", label: "Small", scale: 0.895 },
  { value: "medium", label: "Medium", scale: 1 },
  { value: "large", label: "Large", scale: 1.158 },
];

const KEY = "frailtymap-text-size";

/** Runs before the page is first drawn, so the text never jumps. See app/layout.tsx. */
export const textSizeScript = `try{var s=localStorage.getItem("${KEY}");if(s)document.documentElement.dataset.textSize=s}catch(e){}`;

export function storedTextSize(): TextSize | null {
  try {
    const value = localStorage.getItem(KEY);
    return textSizes.find((s) => s.value === value)?.value ?? null;
  } catch {
    return null; // storage can be blocked, for example in private windows
  }
}

const listeners = new Set<() => void>();

export function applyTextSize(size: TextSize): void {
  document.documentElement.dataset.textSize = size;
  try {
    localStorage.setItem(KEY, size);
  } catch {
    // It still applies until the page is closed.
  }
  listeners.forEach((listener) => listener());
}

export const textSizeStore = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  get: (): TextSize => textSizes.find((s) => s.value === document.documentElement.dataset.textSize)?.value ?? "medium",
  getOnServer: (): TextSize => "medium",
};
