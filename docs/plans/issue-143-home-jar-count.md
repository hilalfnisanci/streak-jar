# Implementation Plan — Jar count on the home page

Closes #143

## Approach

`Home` already loads both jar lists from localStorage into state (`app/page.tsx:106–118`). Derive the count from that state during render; add no state, storage read, or helper module. The total is `jars.length + completedJars.length`. This includes Trophy Shelf jars because the issue asks for the total, the page shows both lists as jar cards, and the empty state appears only when both are empty (`app/page.tsx:135`). Counting active jars alone would show "0 jars" for someone whose jars are all on the shelf. The line lives in the existing non-empty branch, so `EmptyState` stays untouched.

## Steps

1. **Modify `app/page.tsx`.** In `Home`, compute the total. Render one short paragraph between the "Your jars" heading row (ends line 156) and `RecapEntryCard` (line 157), outside the `jars.length > 0` condition so it also shows when only shelf jars exist. The text is `1 jar` for one and `<n> jars` otherwise. Build it as a single string, and style it with the existing `text-soft-ink` secondary text pattern.
2. **Modify `app/__tests__/page.test.tsx`.** Add one focused test to the `Home` suite covering three cases:
   - One active jar shows exactly "1 jar".
   - Two active jars plus one completed jar show "3 jars", which proves both lists count.
   - Empty storage shows no count line and keeps the existing empty state heading.

   Seed `JARS_STORAGE_KEY` with the `{ jars, completed }` shape used by the neighboring tests. Match the count text exactly, because the recap card can contain "1 jar filled every day". Leave existing tests unchanged.

No documentation, end-to-end test, storage, route, or dependency change is needed.

## Verification

From the repository root:

- `pnpm test app/__tests__/page.test.tsx`: the new test and all existing home page tests pass, including the unchanged empty state and recap card order.
- `pnpm tsc --noEmit`: no type errors.
- In the `verify` stage, view the home page at mobile and desktop widths with one jar, several jars, and none. The line sits under the heading, above the recap card and jar list, and is absent from the empty state.
