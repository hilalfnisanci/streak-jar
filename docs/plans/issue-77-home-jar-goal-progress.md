# Delivery plan — Home jar goal progress (#77)

## Approach and scope

- In `app/page.tsx`, derive one count from `jar.marbles.length` for both the existing ratio and the new status. Show `Hedefe ulaşıldı` when `Boolean(jar.completedAt) || count >= jar.target`; otherwise show `Hedefe N gün` with `N = jar.target - count`. Do not derive the count from elapsed time, unique dates, or the streak.
- Render the status as plain, wrapping text alongside the ratio in the shared `JarCard`, so both the main list and Trophy Shelf get it. Mark the status `lang="tr"` without changing the document language. Give it a unique React `useId` and reference it in the link's `aria-describedby` **alongside**, not instead of, the existing reminder description. Preserve the `Open <name>` link name, encoded detail URL, jar visual, ratio, reminder, and streak and completion badges. Keep the text in normal flow, outside the space occupied by the absolute completion badge.
- Keep `streak-jar.jars` the sole source of jar progress, via the existing Home readers. No additional data, writes, API requests, migration, countdown, loading UI, or screen. Keep detail add/back and celebration untouched: a full jar may not yet have `completedAt`, so reaching the target updates only the new text, not the badge or shelf placement. Do not change the empty state or attempt to repair malformed individual records. The calculation assumes the existing valid `Jar` contract (positive integer target and a marble array).
- The current Home includes a reminder description not covered by the original file references in #77. Preserve it and extend its existing integration assertion. Main risks are a misleading zero/negative countdown, counting a streak instead of total marbles, overwriting the reminder description, or crowding the new text on narrow cards. Rollback requires no data conversion.

## Files and acceptance coverage

Scope assertions to the named card; reuse owning tests so the same scenario does not need to be repeated across layers.

| #77 criteria | Planned evidence |
| --- | --- |
| 1, 6, 7 | Extend Home component coverage in `app/__tests__/page.test.tsx` with 25 gapped entries and target 30. Assert the same card shows `25 / 30` and `Hedefe 5 gün` despite a short or zero streak. Re-render Home after advancing a fixed test clock by one day. Exercise equivalent totals in the legacy array and current object shape using string and object marbles (including mixed entries); verify the original stored value is unchanged. Preserve existing streak coverage. |
| 2–4 | Cover zero, one remaining, exact target without `completedAt`, and beyond target with distinct cards in Home coverage. Assert the completed text with no remaining-day label for the last two, no new completion badge/dialog or move caused by rendering, and no change to the original stored value. |
| 5 | Extend the existing kept-and-poured Home case; make one marked-complete jar below its target to prove the override. In each card assert the new status and the existing `✓ Complete` badge, including the card under Trophy Shelf. |
| 8, 10 | Add one focused journey to `e2e/jar-smoke.e2e.ts`: start at 3/5 with fixed time, Tab to the card, check its accessible description, press Enter and verify the existing detail destination. Add today's marble via the real UI and use Back; the same card goes from `Hedefe 2 gün` to `Hedefe 1 gün` without celebration. Keep the existing celebration-to-shelf journey intact. In `app/jars/new/__tests__/page.test.tsx`, update the existing reminder journey to assert both descriptions on the same link. Verify the status element's Turkish language in Home coverage. |
| 9 | Extend the Home empty-state scenario to distinguish missing storage and unparsable JSON. Both show the original empty state with no goal text or new error. |
| 11 | In the running app at 320px and a desktop width, seed multiple distinct jars with a long name and visible streak/completion badges. Verify each card's own label, legible text, no clipping or overlap with badges, and no page-level horizontal overflow. Record viewport widths and observations. |

## Verification

- During implementation, run `pnpm exec vitest run app/__tests__/page.test.tsx app/jars/new/__tests__/page.test.tsx` and the issue-required `pnpm test`, `pnpm tsc --noEmit`, and `pnpm build`. Run `pnpm exec playwright test e2e/jar-smoke.e2e.ts` with Chromium installed against the built static export.
- Review that the feature is read-only: no additional persistence, storage schema, network call, or unsafe markup, and no change to existing navigation or reminder behavior. QA records pass/fail against each criterion in the running app on the implementation head. Separate missing evidence from passing checks; this plan records no test or browser results.
