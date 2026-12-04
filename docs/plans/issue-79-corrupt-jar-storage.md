# Implementation Plan — Unreadable jar records must not blank the app

Closes #79

## Status

This PR contains only the plan. It changes no application code. The implement stage builds it on
this same PR.

## Problem (from issue #79)

If a record under `streak-jar.jars` was hand-edited or left by an older version (for example
`marbles: null`), `/jar` throws `TypeError: Cannot read properties of null (reading 'length')`
and renders a blank page. Expected: the invalid record is skipped, the user sees a
"This jar couldn't be read" warning, and the other jars load normally.

## Root cause (verified on `main` @ `36400e6`)

| Location | What happens |
| --- | --- |
| `lib/storage.ts` `normalizeJarStorage` (l.27–44) | Validates only that `jars` / `completed` are arrays. Each element is cast to `Jar` unchecked. |
| `lib/storage.ts` `findJarById` (l.118–125) | Returns any element whose `id` matches, including one with `marbles: null`. |
| `app/jar/page.tsx` l.301, l.303, l.348 | `jar.marbles.length` on `null` → the reported `TypeError`. |
| `app/page.tsx` `JarCard` (l.47–99) and l.159 | Same `jar.marbles.length`, plus `JarVisual` (`app/components/jar.tsx` l.44–49 `marbles.slice`) and `key={jar.id}` on a `null` element. One bad record blanks the whole home list, so "other jars load normally" is not true there either. |
| `lib/storage.ts` `hasReminderJarFields` (l.66–82) | A per-jar shape check already exists, but only the reminder reader uses it. |

`lib/week.ts` l.136 and `lib/history-csv.ts` l.74 already guard `marbles` with `Array.isArray`, so
the recap page and CSV export do not crash.

## Approach

**Skip on read, never rewrite on save.** Invalid records are filtered out only where the UI
renders jars. They stay in `localStorage` byte-for-byte, so no user data is destroyed and a later
fix or a manual edit can still recover them.

1. **`lib/storage.ts`**
   - Rename `hasReminderJarFields` to an exported `isReadableJar(value: unknown): value is Jar`
     with the same rules (non-empty string `id`; string `name`, `color`, `createdAt`; finite
     `target > 0`; array `marbles`; `completedAt` absent or string). `readJarStorageForReminders`
     calls it, so its behaviour does not change. This keeps one definition of "readable".
   - Add `loadReadableJarStorage(): JarStorage & { unreadableCount: number }`. It calls
     `loadJarStorage()` and keeps only `isReadableJar` entries in `jars` and `completed`;
     `unreadableCount` counts the rest across both lists.
   - Replace `findJarById` with `findJarRecord(id): { status: "found"; jar: Jar } |
     { status: "unreadable" } | { status: "missing" }`. A raw entry that is an object with
     `id === id` but fails `isReadableJar` is `"unreadable"`; no match is `"missing"`. Search order
     stays `jars`, then `completed`. `findJarById` has no other caller (grep), so remove it.
   - `loadJarStorage`, `saveJarStorage`, `saveJars` stay unchanged. Every writer
     (`app/jar/page.tsx` l.235–242 and l.262–287, `app/jars/new/page.tsx` l.89, settings import)
     re-reads raw storage and maps or filters by `id`, so unreadable siblings are written back
     unchanged.

2. **`app/jar/page.tsx`**
   - Load with `findJarRecord`. Keep `jar` state as `Jar | null` and add a `isUnreadable` flag
     (set on initial load and on the reminder refresh in `loadCurrentJar`).
   - Add `UnreadableState`, built like `NotFoundState` (l.43–63): heading **"This jar couldn't be
     read"**, body **"Its saved data is damaged, so it can't be shown. Your other jars are not
     affected."**, and the same "Back to jars" link. The wrapping `<section>` has
     `role="alert"`. No 404 eyebrow.
   - Render order: `!hasLoaded` → `null`; unreadable → `UnreadableState`; `!jar || !jarId` →
     `NotFoundState`; otherwise the current page.

3. **`app/page.tsx`**
   - Load with `loadReadableJarStorage()` instead of `loadJars()` / `loadCompletedJars()`; keep
     `unreadableCount` in state.
   - When `unreadableCount > 0`, render one notice (`role="status"`, existing `Card` primitive,
     no new styles) directly under the "Your jars" heading: **"1 jar couldn't be read and is
     hidden."** / **"N jars couldn't be read and are hidden."**
   - When every record is unreadable, show the existing `EmptyState` with the same notice above
     its heading, so the user still learns why their jars vanished.
   - `RecapEntryCard` receives the filtered storage, as today.

## Acceptance criteria → files → tests

| # | Acceptance criterion | Files | Test |
| --- | --- | --- | --- |
| AC1 | Opening `/jar?id=X` where X has `marbles: null` shows "This jar couldn't be read" and a "Back to jars" link; nothing throws. | `lib/storage.ts`, `app/jar/page.tsx` | New case in `app/jar/__tests__/page.test.tsx`. |
| AC2 | On that page, no add-marble button, reminder control, history grid or celebration renders. | `app/jar/page.tsx` | Same case (assert absence). |
| AC3 | Home with one valid jar, one jar with `marbles: null` and one `null` array element renders the valid card and the notice "2 jars couldn't be read and are hidden." | `lib/storage.ts`, `app/page.tsx` | New case in `app/__tests__/page.test.tsx`. Two shapes cover "matching id" and "no id at all". |
| AC4 | Unreadable records are never removed or changed by the app: adding a marble to a valid jar keeps the corrupt sibling's raw JSON identical. | `app/jar/page.tsx` (unchanged writers) | New case in `app/jar/__tests__/page.test.tsx`: seed valid + corrupt, click "Add today's marble", compare the corrupt element in stored JSON. |
| AC5 | Unknown id still shows the existing 404 "Jar not found" state; valid jars behave exactly as before. | `app/jar/page.tsx` | Existing "renders a 404 state…" and all current detail/home tests stay green. |
| AC6 | Reminder behaviour is unchanged. | `lib/storage.ts` | Existing `reminder-scheduler` / `reminder-worker` tests stay green. |

Three new test cases in total; no new test file and no e2e change. The predicate gets no
separate unit table: AC1, AC3 and AC4 exercise it through the pages, and the reminder tests
already cover the same rules.

## Verification

- `pnpm tsc` and `pnpm test` pass.
- Manual repro from the issue (DevTools → set one jar's `marbles` to `null`) shows the warning on
  `/jar` and the notice on `/`, with other jars intact.

## Out of scope

- Repairing, deleting or exporting-and-dropping corrupt records, or a "remove this jar" action.
- Validating individual marble entries (`getMarbleDateSet` already ignores malformed ones).
- The recap and settings pages (already tolerant), and `readJarStorageForReminders` skipping all
  reminders when any record is invalid (existing, deliberate behaviour).
- Unparseable JSON under the key (already treated as empty storage) and Sentry configuration.

## Risks

- **Silent data loss** if a future writer saves `loadReadableJarStorage()` output. Mitigation:
  writers keep using `loadJarStorage()`; AC4 guards the detail page path.
- A jar that some screen used to tolerate (for example a numeric-string `target`) becomes hidden.
  Accepted: the rules equal the reminder check already shipped in #81.
