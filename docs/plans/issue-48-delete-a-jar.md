# Implementation plan — Delete a jar (#48)

## Approach

Jar detail already reads active and trophy-shelf jars through `findJarById`; a completed jar kept on display still lives in `jars`. Delete by ID from both lists in the browser’s latest `JarStorage`, not from a rendered snapshot or based on `completedAt`. Keep the key, schema, and legacy array reader. Confirm explicitly in the detail page, persist before routing home, and keep the jar page open with a retryable error if storage fails. Dashboard cards, reminder settings, and backups do not change.

## Steps

1. **Modify `lib/storage.ts`.** Export `deleteJar(id: string): void`. Read once with `loadJarStorage`, filter both lists, and save with `saveJarStorage` only if a match was removed. A missing ID leaves storage byte-for-byte intact, including legacy arrays. Filtering preserves the order and contents of all other jars.
2. **Modify `app/jar/page.tsx`.** Put **Delete jar** outside the active/completed branches. Use local state to show a permanent-deletion warning, **Cancel**, and **Confirm delete**. Move focus into the prompt (to Cancel) and return it to Delete on cancel. On confirmation, delete the displayed ID, cancel any pending celebration timer, and call `router.replace("/")` using `next/navigation`; on a storage exception, show an inline error without navigating. Keep delete confirmation and celebration mutually exclusive. Also guard `completeJar` against writing a jar that is absent from both freshly read lists: its existing completion logic can otherwise recreate a jar deleted from another tab. Add-marble, creation, and import already read current storage; imports may intentionally restore backed-up jars.
3. **Create `lib/storage.test.ts` and extend `app/jar/__tests__/page.test.tsx`.** Storage tests exercise active and completed removal with siblings, plus raw no-op on an absent ID. Reuse `seedStorage`/`getStoredStorage` in the page suite; mock navigation as in the create-jar tests. In the active case, cancel first (no mutation or navigation), then reopen and confirm. Confirm from a trophy-shelf jar too. Extend the completion scenario to verify a stale detail cannot recreate a removed jar; cover storage-write failure staying on detail.

## Verification

- From the repo root: `pnpm test lib/storage.test.ts app/jar/__tests__/page.test.tsx`. Expect exact survivor data, no changes on cancel or absent ID, and navigation to `/` only after successful confirmation.
- From the repo root: `pnpm tsc --noEmit` and `pnpm test`, matching CI. In a browser, keyboard-check the prompt and confirm the deleted jar is gone from the dashboard or trophy shelf after navigation.
- The issue requires lint, but the repo has no lint script, config, or CI job. Record that gap at review rather than claiming lint passed or adding tooling to the feature.
