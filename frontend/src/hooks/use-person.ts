"use client";

import { createContext, useContext } from "react";
import type { CarePerson } from "@/types/api";

/**
 * The person a caregiver is looking at. Outside the caregiver pages it is null, and
 * everything is about the signed-in person. Shared screens such as Health trends use
 * this to load the right records, so they work for both.
 */
export const PersonContext = createContext<CarePerson | null>(null);

export const usePerson = () => useContext(PersonContext);

/** "Asha", or "They" when no name was given. */
export const firstName = (fullName: string) => fullName.trim().split(/\s+/)[0] || "They";
