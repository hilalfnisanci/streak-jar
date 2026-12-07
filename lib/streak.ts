import { getLocalDateKey } from "./local-date";
import { type MarbleEntry } from "./storage";

export type Marble = MarbleEntry;
export type StreakDetail = { count: number; frozenDates: string[] };

export const FREEZE_WINDOW_DAYS = 7;

const dateKeyPattern = /^\d{4}-\d{2}-\d{2}$/;

function getMarbleDate(marble: unknown) {
  if (typeof marble === "string") {
    return marble;
  }

  if (marble && typeof marble === "object" && "date" in marble) {
    const date = (marble as { date?: unknown }).date;

    return typeof date === "string" ? date : "";
  }

  return "";
}

function normalizeStreakCount(streak: number) {
  if (!Number.isFinite(streak)) {
    return 0;
  }

  return Math.max(0, Math.floor(streak));
}

export function shiftDateKey(dateKey: string, offsetDays: number) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  date.setUTCDate(date.getUTCDate() + offsetDays);

  // Shift date-only keys in UTC so daylight saving changes cannot skip a day.
  return date.toISOString().slice(0, 10);
}

// A YYYY-MM-DD key for a real calendar day: "2024-02-29" passes, while
// "2026-02-30" and "2026-13-01" fail because they do not round-trip.
export function isValidDateKey(value: unknown): value is string {
  return (
    typeof value === "string" &&
    dateKeyPattern.test(value) &&
    shiftDateKey(value, 0) === value
  );
}

// Distinct valid marble day keys. Legacy strings and {date, at} objects count
// the same; malformed entries are ignored.
export function getMarbleDateSet(marbles: readonly unknown[]): Set<string> {
  return new Set(
    marbles
      .map((marble) => getMarbleDate(marble))
      .filter(isValidDateKey),
  );
}

function daysBetween(later: string, earlier: string): number {
  const utcMidnight = (dateKey: string) => {
    const [year, month, day] = dateKey.split("-").map(Number);
    return Date.UTC(year, month - 1, day);
  };

  return (utcMidnight(later) - utcMidnight(earlier)) / 86_400_000;
}

// A streak stays alive until the day ends: with no marble yet today, it is
// counted back from yesterday.
export function computeStreakDetail(marbles: readonly unknown[]): StreakDetail {
  const marbleDates = getMarbleDateSet(marbles);
  const today = getLocalDateKey(new Date());
  let cursorDate = marbleDates.has(today) ? today : shiftDateKey(today, -1);
  let count = 0;
  const frozenDates: string[] = [];
  let lastFrozen: string | null = null;

  for (;;) {
    if (marbleDates.has(cursorDate)) {
      count += 1;
      cursorDate = shiftDateKey(cursorDate, -1);
      continue;
    }

    // A freeze only bridges an isolated gap, at least a week from the last freeze.
    const previousDate = shiftDateKey(cursorDate, -1);
    if (
      count === 0 ||
      !marbleDates.has(previousDate) ||
      (lastFrozen !== null && daysBetween(lastFrozen, cursorDate) < FREEZE_WINDOW_DAYS)
    ) {
      break;
    }

    frozenDates.push(cursorDate);
    lastFrozen = cursorDate;
    cursorDate = previousDate;
  }

  return { count: normalizeStreakCount(count), frozenDates };
}

export function computeStreak(marbles: Marble[]): number {
  return computeStreakDetail(marbles).count;
}
