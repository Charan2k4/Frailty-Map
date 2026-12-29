import { describe, expect, it } from "vitest";
import { addDays, formatTime, monthGrid, parseDateParam, relativeDay } from "./dates";

describe("dates", () => {
  it("adds days across months, years and clock changes", () => {
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDays("2026-03-29", 1)).toBe("2026-03-30");
  });

  it("names nearby days", () => {
    expect(relativeDay("2026-03-18", "2026-03-18")).toBe("Today");
    expect(relativeDay("2026-03-17", "2026-03-18")).toBe("Yesterday");
    expect(relativeDay("2026-03-20", "2026-03-18")).toBe("Friday 20 March");
  });

  it("formats times", () => {
    expect(formatTime("00:05:00")).toBe("12:05 am");
    expect(formatTime("12:00:00")).toBe("12:00 pm");
    expect(formatTime("14:30")).toBe("2:30 pm");
  });

  it("lays out a month with Monday first", () => {
    const grid = monthGrid(2026, 2); // March 2026 starts on a Sunday
    expect(grid[0]).toEqual([null, null, null, null, null, null, "2026-03-01"]);
    expect(grid.every((week) => week.length === 7)).toBe(true);
    expect(grid.flat().filter(Boolean)).toHaveLength(31);
  });

  it("accepts only real dates from the address bar", () => {
    expect(parseDateParam("2026-03-18")).toBe("2026-03-18");
    for (const bad of ["2026-02-30", "today", "2026-3-1", undefined, ["2026-03-18"]]) {
      expect(parseDateParam(bad)).toBeUndefined();
    }
  });
});
