# Implementation Plan — Weekly streak freeze

Closes #49

## Status

The implementation follows the reviewed plan on the same branch and PR.

## Sources reconciled

- **Spec:** issue #49.
- **Code baseline:** `main` at `36400e6`.
- **Design:** none needed. The spec fixes the glyph (`❄️`) and label. The cell keeps the existing
  missed-day styling, so no new visual tokens are introduced.

The spec was written against an older `lib/streak.ts`. Where it no longer matches the code, this
plan follows the code and the spec's intent:

| # | Spec says | Code / fixtures actually say | This plan |
| --- | --- | --- | --- |
| D1 | "An empty today yields `0`" (`lib/streak.ts:51`); existing test "returns 0 when today is missing even if yesterday exists" | `computeStreak` now has a **today grace day**: with no marble yet today it counts back from yesterday (`lib/streak.ts:60-64`). Existing tests: "keeps yesterday's streak while today has no marble yet" (3) and "returns 0 when neither today nor yesterday has a marble" (0). | Keep the grace day. "Today is never frozen" becomes: **the walk's start day (today, or yesterday under the grace day) is never frozen.** A freeze is possible only after at least one real marble day is counted. When neither today nor yesterday has a marble, the result stays `{ count: 0, frozenDates: [] }`. |
| D2 | The "mid-history gap" test has two missed days in a row and must stay `3` unmodified | The fixture is `06-05, 06-06, 06-08, 06-09, 06-10`, so only **06-07** is missing. That is a single-day gap, which AC1 requires the freeze to bridge. The prototype returns `5`. | This assertion **must change**. Keeping it at 3 contradicts AC1. Rename the case to "bridges a single mid-history gap with a freeze" and expect `5`. Add a separate real two-consecutive-day case with two marble days before the gap (AC5). |
| D3 | "All pre-existing tests remain green with no edits to their assertions" | `lib/history-csv.test.ts:72-73` checks that the CSV's last `streak_day` equals `computeStreak`. The Reading fixture (`11-12, 11-14, 11-15, 11-16`; today `11-16`) has a single-day gap on `11-13`, so the count becomes `4`. | Keep CSV `streak_day` as the raw consecutive-day run (out of scope; see Non-goals). Change that one cross-check to `toBe(4)` and update its comment: the CSV column is raw consecutive days, and the app count may bridge one freeze. **Decided by the user (2026-12-07): keep raw consecutive days.** |

Evidence: a throwaway implementation of the algorithm below was run against the full Vitest
suite. The only failures were D2 and D3 (112/114 passed). Baseline `main` passes 114/114.

> **Local test note:** Node 26 ships a built-in `localStorage` that hides jsdom's, so 51 storage
> tests fail locally. Run `NODE_OPTIONS=--no-experimental-webstorage pnpm test`. CI uses Node 22
> (`.github/workflows`) and is unaffected. Do not change test setup for this.

### User decision (resolved)

**CSV `streak_day` semantics (D3): keep raw consecutive days.** The user chose this on
2026-12-07. Only the cross-check assertion in `lib/history-csv.test.ts` changes. The export logic
and its other fixture rows stay unchanged; the export's source comment no longer equates it with the app count.

## Existing code this builds on (verified)

| Surface | Location | Relevance |
| --- | --- | --- |
| Streak core | `lib/streak.ts` — `getMarbleDateSet` (l.52), `normalizeStreakCount` (l.23), exported `shiftDateKey` (l.31), `computeStreak` (l.61-73) | `computeStreakDetail` is added here. `computeStreak` delegates to it. |
| Local day | `lib/local-date.ts` `getLocalDateKey` | "today" key (unchanged). |
| Jar page | `app/jar/page.tsx` — `HistoryGrid` (l.66-116), `marbleDates` memo + `streakCount` (l.203-212), badge (l.343-344) | The grid gets `frozenDates`. The badge stays on `computeStreak`. |
| Home card | `app/page.tsx:51` `computeStreak(jar.marbles)` badge at `>= 3` | Becomes freeze-aware automatically (R8). No code change. |
| Reminder notification | `lib/reminders.ts:185` `computeStreak(jar.marbles)` | The “N-day streak” text uses the freeze-aware count automatically. Reminder scheduling and copy are unchanged. |
| Jar page test | `app/jar/__tests__/page.test.tsx:316-340` spies `streak.computeStreak` to inject NaN/Infinity/3.5 | **Constraint:** the page must keep calling the exported `computeStreak` for the badge count. If it read `computeStreakDetail().count`, the spy would no longer reach it and those three cases would break. |
| Other streak-like logic | `lib/history-csv.ts:78-82` (CSV `streak_day`), `lib/week.ts:155-160` (recap `longestStreak`) | Plain consecutive runs. Unchanged (Non-goals). |

## Approach

### 1. `lib/streak.ts` (R1–R6)

```ts
export const FREEZE_WINDOW_DAYS = 7;

export type StreakDetail = { count: number; frozenDates: string[] };

// Whole calendar days from `earlier` to `later` (both valid YYYY-MM-DD keys), in UTC.
function daysBetween(later: string, earlier: string): number;

export function computeStreakDetail(marbles: readonly unknown[]): StreakDetail {
  const marbleDates = getMarbleDateSet(marbles);
  const today = getLocalDateKey(new Date());
  let cursor = marbleDates.has(today) ? today : shiftDateKey(today, -1); // grace day (D1)
  let count = 0;
  const frozenDates: string[] = [];
  let lastFrozen: string | null = null;

  for (;;) {
    if (marbleDates.has(cursor)) { count += 1; cursor = shiftDateKey(cursor, -1); continue; }
    const previous = shiftDateKey(cursor, -1);
    const canFreeze =
      count > 0 &&                       // never freeze the start day (R4, D1)
      marbleDates.has(previous) &&       // single-day gap only (R5); never a trailing freeze
      (lastFrozen === null || daysBetween(lastFrozen, cursor) >= FREEZE_WINDOW_DAYS); // R2
    if (!canFreeze) break;
    frozenDates.push(cursor);            // R6: actual date, most recent first
    lastFrozen = cursor;
    cursor = previous;                   // R3: bridge only, count not incremented
  }

  const normalized = normalizeStreakCount(count);
  return { count: normalized, frozenDates: normalized > 0 ? frozenDates : [] };
}

export function computeStreak(marbles: Marble[]): number {
  return computeStreakDetail(marbles).count;
}
```

Notes:
- The loop terminates because `marbleDates` is finite and every iteration moves the cursor back
  one day or breaks.
- `marbleDates.has(previous)` is required. Without it, two consecutive misses would freeze the
  first one and stop at the second, which would leave a "frozen" date outside the streak. With
  it, `frozenDates` only ever contains dates that are surrounded by counted marble days.
- `daysBetween` parses both keys with `Date.UTC` and uses `Math.round(diff / 86_400_000)`. It
  adds no date library. It is UTC, so it is DST-safe like `shiftDateKey`.
- Keep the existing comment on the grace day. Add one line describing the freeze rule.

### 2. `app/jar/page.tsx` (R7, R8)

- Import `computeStreakDetail`.
- In `JarDetailPage`, derive the `frozenDates` set alongside `marbleDates`. Derive it on each
  render like the badge count so a change of day can clear an inactive freeze even if the marble history is unchanged.
- Keep `const streakCount = computeStreak(jar?.marbles ?? [])` unchanged (spy constraint above).
- Pass `frozenDates` into `HistoryGrid` (l.69 call site). In the cell, check
  `const isFrozen = !hasMarble && !isToday && frozenDates.has(date);`. Then use symbol `❄️`,
  `aria-label` and `title` `` `${date}: streak freeze used` ``, and the same neutral
  missed-day classes. Other states are unchanged. Only last-14-day dates render, so older frozen
  dates are naturally ignored.

### 3. Tests

**`lib/streak.test.ts`** (existing fake time `2026-06-10`). Extend the existing file with one
`describe("computeStreakDetail")` block. Each row covers a distinct rule:

| Case | Marbles (June 2026) | Expect `count` / `frozenDates` | AC |
| --- | --- | --- | --- |
| Single gap bridged, not counted | 10, 09, 08, _07_, 06, 05, 04, 03 | 7 / `["2026-06-07"]`; also `computeStreak` = 7 | AC1, AC2 |
| Two freezes exactly 7 days apart | 10, 09, _08_, 07…02, _01_, 05-31, 05-30 | 10 / `["2026-06-08","2026-06-01"]` | AC3 |
| Two gaps 6 days apart | 10, 09, _08_, 07…03, _02_, 01, 05-31 | 7 / `["2026-06-08"]` | AC4 |
| Two consecutive misses | 10, 09, _08_, _07_, 06, 05 | 2 / `[]` | AC5 |
| Grace day + freeze | _10 (today empty)_, 09, 08, _07_, 06 | 3 / `["2026-06-07"]` | D1 |
| No trailing freeze | 10, 09, _08_ (nothing older) | 2 / `[]` | R6 |
| Empty today and yesterday | 08, 07, 06 | 0 / `[]` | AC6 |
| Malformed marbles | reuse the existing malformed fixture | 0 / `[]` | AC9 |

Edit the existing "mid-history gap" case per D2: rename it, expect `5`, and add the
two-consecutive-day case above in its place as the regression guard. Every other existing case
stays unedited.

**`lib/history-csv.test.ts`**: change only l.72-73 per D3 (comment + `toBe(4)`).

**`app/jar/__tests__/page.test.tsx`**: add one case. Seed today `06-10`, with marbles on 06-10,
06-09, 06-07, 06-06 and 06-04. The 06-08 gap is bridged, but the 06-05 gap is too close. Assert one
`❄️` with role `img` named `2026-06-08: streak freeze used`. Assert the unbridged missed date
still renders `○` with `: missed` and the badge shows 4. Rerender on 06-12 without changing the
history and check that the inactive freeze and badge clear. The existing
"renders the last 14 days…" case must stay unedited and green (its 06-07/06-06 gap is two days).

No e2e change: `e2e/jar-smoke.e2e.ts` does not assert streak or missed-day state.

## Acceptance criteria → evidence

| AC | Covered by |
| --- | --- |
| AC1 today…−2, miss −3, −4…−7 ⇒ 7 | streak test "single gap bridged" |
| AC2 one bridged date, count = real days | same case (`frozenDates` equality) |
| AC3 two gaps exactly 7 apart both forgiven | "exactly 7 days apart" |
| AC4 gaps < 7 apart ⇒ only recent forgiven | "6 days apart" |
| AC5 two consecutive misses stop | "stops without a freeze at two consecutive missed days" |
| AC6 empty today ⇒ 0 | Interpreted per D1: "empty today and yesterday" ⇒ 0; existing grace tests unchanged |
| AC7 existing tests unmodified | All except the two assertions in D2/D3, which contradict AC1 by construction |
| AC8 grid `❄️` with distinct label, unbridged `○` | new jar page test |
| AC9 malformed ⇒ finite int, empty `frozenDates` | "malformed marbles" |

## Definition of done

- `pnpm tsc`, `pnpm test`, `pnpm build` pass. Locally, prefix the test run with
  `NODE_OPTIONS=--no-experimental-webstorage` on Node ≥ 25.
- Test delta: +8 streak cases, +1 jar page case, 2 assertions edited (D2, D3), and 0 removed.

## Non-goals

Persisted freeze tokens or counters; manual freeze; multi-day freezes; protecting today; badge
threshold changes; making the CSV `streak_day` or the recap `longestStreak` freeze-aware;
home-card UI changes beyond the count; `lib/storage.ts` schema changes; styling a distinct frozen
cell colour.

## Risks

- **Visible count jumps:** users with an isolated missed day in their current run will see a
  higher streak on the home and jar badges right after deploy. This is intended by the spec.
- **CSV vs app mismatch:** after this change, the export's last `streak_day` can be lower than
  the app badge. The user accepted this under D3.
