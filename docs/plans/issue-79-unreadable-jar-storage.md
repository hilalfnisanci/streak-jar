# Implementation plan — Skip unreadable local jars (#79)

## Goal and scope

When a stored jar has `marbles: null` or another unsupported record shape, opening
`/jar?id=<id>` must show **“Bu kavanoz okunamadı”** with a **Back to jars** link,
not a blank page. Other jars must remain visible, openable, and writable. An
unknown ID still shows **Jar not found**. Use the exact warning requested by
the issue rather than translating it to match the surrounding English UI.

This is a client-side change in `streak-jar` only, to reads and writes of
`streak-jar.jars`. No new storage key, migration, dependency, or telemetry.
The plan is based on the checked-in code and the issue's reproduction; the
production report was not independently verified. The issue describes corrupt
records within readable JSON. Completely unparseable JSON or entries without
an identifiable ID cannot be attributed to a detail URL; leave wholesale
storage recovery and the existing unparseable-payload fallback out of scope.

## What breaks today

- `lib/storage.ts` normalizes the legacy bare array and the current
  `{ jars, completed }` envelope, but trusts their members. A malformed member
  can break `findJarById` before it finds a valid sibling; a matched jar with
  `marbles: null` reaches `app/jar/page.tsx` and crashes on `.length` after
  hydration. The dashboard's cards and recap also consume these records;
  a lone surrogate in an otherwise valid ID makes the card's
  `encodeURIComponent` call throw, preventing valid siblings from rendering.
- Simply filtering `loadJarStorage()` would turn the next add, completion,
  create, or import into an accidental deletion: each operation writes back
  whole jar lists derived from that read. Settings export and recap need
  safe data too, but don't write to the key.
- Applying the URL-safe ID rule only on reads would let Settings report a
  successful import for a jar that Home then hides: `lib/backup.ts` currently
  accepts any nonempty string ID.
- The reminder scheduler uses a separate fail-closed reader. Treating a
  damaged snapshot as an empty or partial one there would change notification
  decisions; leave that reader's behavior intact.

## Implementation

1. **Validate at the local-storage boundary.** Decode each of the active and
   completed lists independently, including a legacy bare array as active.
   Partition records into renderable jars and opaque rejected values. Accept
   a record with a nonempty string ID that round-trips unchanged through
   `encodeURIComponent` in the Home link and `URLSearchParams.get("id")` in
   detail. Treat an encoding error (e.g. a lone UTF-16 surrogate) or a changed
   ID as a rejected record; don't repair the ID. Require string
   name/color/creation date, finite positive numeric target, optional string
   completion date, and a marble array containing only legacy strings or
   non-null objects with string `date` and `at`. Check shape, not the strict
   versioned file-import rules:
   older color strings fall back in the UI, and historically tolerated marble
   strings still count toward fill while streak code ignores invalid dates.
   Don't trim, synthesize, or coerce stored progress. Share the ID check with
   import (step 3), not the whole record validator. Do not relax
   `readJarStorageForReminders`.
2. **Use the filtered view in ordinary reads.** Keep `loadJarStorage` returning
   only valid `JarStorage`, so Home (both shelves), recap, Settings history
   and backup exports, and import conflict preview use safe records. Exports
   omit rejected records; they neither clean up nor back up corrupt raw
   values. Add a detail lookup with distinct found/unreadable/missing results
   derived from one decode. A valid match wins (active before completed, as
   today); otherwise an exact nonempty string ID on a rejected row means
   unreadable. Don't infer an ID from a null row or warn on every missing ID
   just because some unrelated record is corrupt. In `app/jar/page.tsx`, use
   the same lookup on initial load and reminder-triggered reload; replace any
   previously loaded jar on failure. Render an accessible warning heading
   and home link, with no progress or mutation controls in that state. Keep
   the existing 404 and successful reminder-focus behavior.
3. **Keep rejected entries through normal writes.** In `lib/storage.ts`, add
   a synchronous read/transform/write helper: transform the valid lists from
   the latest decoded snapshot, then serialize the result together with the
   untouched rejected values in their original active/completed list. Keep
   rejected values opaque and preserve their relative order within each
   list. A read alone must not call `setItem`; a later ordinary write may
   normalize a legacy envelope as before. Replace all production read/replace
   paths: add and complete (keep or pour) in `app/jar/page.tsx`, create
   (including the `saveJars` path) in `app/jars/new/page.tsx`, and import
   apply in `app/settings/page.tsx`. Validate IDs in both incoming lists using
   the shared URL round-trip check in `lib/backup.ts`'s `parseBackup`, before
   Settings can preview conflicts or write (with or without confirmation).
   Reject the whole file through the existing validation alert, with no
   storage changes or success summary. Keep the backup version, file format
   and other import validation rules unchanged. For each detail mutation, check
   eligibility inside the write callback against the latest snapshot, not
   rendered state.
   Both actions require a valid jar on the active shelf that is not already
   completed. Add also requires `marbles.length < target` and no marble for
   the local date at click time; completing (keep or pour) requires
   `marbles.length >= target`. Apply an eligible change to that same fresh
   record. If the action is stale, skip `setItem` entirely, refresh detail from
   the latest lookup, and clear any stale celebration. Never recreate a missing
   or unreadable jar. Derive creation's first-jar decision and import's summary
   from the same snapshot used by each write. Preserve current conflict
   choices among valid records. If an import supplies a valid jar with an ID
   held only by a rejected row, it becomes the single visible match; the
   opaque row still stays on disk. No new guarantee of cross-tab atomicity
   beyond re-reading at mutation time.

## Verification for the implementation stage

- Extend the detail suite with one mixed-store scenario: put an anonymous
  invalid row before valid jars and include an identifiable record with
  `marbles: null`. Open the corrupt ID and assert the exact warning, home
  link, no add control, and unchanged raw storage. Open a good sibling from
  the same snapshot and add a marble; verify the valid progress changes and
  the rejected records survive unchanged. The existing missing-ID test can
  use a corrupt sibling to prove it still gets the 404.
- Extend Home's existing card scenario with an otherwise valid record whose
  ID is a lone surrogate (e.g. `"\uD800"`) in the legacy array. Assert that
  its card is omitted and valid sibling links still render; keep the existing
  progress/streak assertions. Use the existing completed-shelf fixture to
  exercise a rejected completed row without adding a separate page mount.
- Add one detail regression for the stale Add action. Existing coverage
  checks a marble present before render, not one added afterward. Render an
  eligible jar at a fixed local time; then write today's marble directly to
  storage to simulate another tab, without reloading the detail. Click the
  still-enabled Add button and assert no write, the other tab's marble
  remains exactly once with its original timestamp, and the control now
  shows the day as done.
- In `app/settings/__tests__/page.test.tsx`, update the existing
  “lists validation errors and leaves storage untouched” case to import an
  otherwise valid backup whose jar ID is a lone surrogate (`"\uD800"`, escaped
  in the JSON). Assert that the alert identifies the invalid ID, no conflict
  dialog or import success appears, and the raw `streak-jar.jars` value is
  unchanged. Keep the out-of-range target coverage in `lib/backup.test.ts`.
- Extend the existing Settings import re-read scenario with a rejected
  record in the completed list. After confirmation, verify it survives
  alongside the valid jar written between file selection and confirmation.
  This checks a second whole-list writer at its actual call site without a
  new mount. Keep the existing create, celebration keep/pour, and reminder
  cases; verify in review that all writers delegate to the shared helper.
- Focused implementation checks: `pnpm test app/jar/__tests__/page.test.tsx app/__tests__/page.test.tsx app/jars/new/__tests__/page.test.tsx app/settings/__tests__/page.test.tsx app/components/__tests__/reminder-scheduler.test.tsx`
  and `pnpm tsc --noEmit`. In a browser seed the same mixed data, visit
  the corrupt detail link, use Back to jars, open a valid card and add a
  marble; reload to confirm both continued progress and the distinct
  unreadable state. These checks are planned, not run in this plan stage.
