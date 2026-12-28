# Issue #147: Add a short tip under the jar list

## Approach

Render the tip at the page level, not in `JarCard`. Use the two collections Home already loads; the existing storage readers normalize legacy arrays and the current `{ jars, completed }` shape (`lib/storage.ts:25–63,110–116`). A jar on the Trophy Shelf still counts as a jar for tip placement: completing a jar can move it there without deleting it (`app/jar/page.tsx:253–287`). Keep storage behavior unchanged.

**Approved scope update:** Show the tip exactly once on the home page, including when both jar collections are empty. This replaces the original empty-state hiding requirement.

## Steps

1. **Modify `app/page.tsx`.** Render one paragraph with “Tip: open a jar to add today's marble.” immediately below the main grid, before the Trophy Shelf when both exist. If the shelf is the only jar list displayed, render the same tip below it. In the empty state, render it below “Create your first jar.”
2. **Modify `app/__tests__/page.test.tsx`.** Extend “renders stored jars as cards” to assert that the exact tip is visible once and follows the cards, and extend the empty-state test to assert that the same tip is visible once. Add a shelf-only case using the existing completed-jar fixture shape; it catches a guard that checks only the main grid and puts the tip in the wrong place.
3. **Extend the existing mixed-list test in `app/__tests__/page.test.tsx`** (“renders kept jars with a complete ribbon and poured jars on the trophy shelf”, `:247–289`). With both lists rendered, assert there is exactly one page-wide match for the exact tip text and that it is visible, outside and after the main grid, and before the Trophy Shelf heading. This catches one tip rendered per list without adding another test case.
4. **Modify `app/__tests__/page.test.tsx` for the trial.** Include the extra test named “repair trial: remove me” with `expect(1).toBe(2)` in the first pushed implementation commit on this PR. Leave it in place for the red CI result and changes-requested review. In the following repair round, remove only the trial test in a new commit; keep the tip and its behavior checks.

## Verification

- From the repository root, use the `package.json` test script: `pnpm test app/__tests__/page.test.tsx --maxWorkers=1`. On the trial head, expect the intentional assertion to fail and the home-page behavior tests to pass. After repair, expect the focused file to pass with the trial test absent.
- GitHub CI owns the full checks (`.github/workflows/ci.yml`): confirm “Typecheck & tests” reports the trial failure on the first implementation head and required CI is green on the repaired head.
