/** Finds the words for a stored value, for example "hospital_stay" to "Hospital stay". */
export const labelOf = (options: { value: string; label: string }[], value: string | null) =>
  options.find((o) => o.value === value)?.label;
