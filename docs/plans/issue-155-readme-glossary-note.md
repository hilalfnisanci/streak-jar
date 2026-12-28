# Implementation plan — README glossary note (#155)

## Approach

The root `README.md` introduces the marble jar to readers. Use the exact definition from #155 as a plain-text line at the end of that file. The current last line (`README.md:52`) already ends with a newline. This is a documentation change only; it does not change how the app counts completed days. The storage note in #156 is independent.

## Steps

1. **Modify `README.md`.** Append `A marble is one completed day.` followed by a newline. Do not insert a blank line or a heading. Preserve all existing content and formatting.
2. **Delete `docs/plans/issue-155-readme-glossary-note.md` in the implementation commit.** Follow the #149 README-note precedent (`fd50057` and its implementation): preserve the published planning history while leaving only the requested README edit in the final PR diff.

## Verification

From the repository root, check the committed implementation against the current epic base:

- Run `git diff --stat origin/epic/157-small-documentation-notes-epic-trial...HEAD`. Expect only `README.md`, with one insertion and no deletions.
- Run `git diff origin/epic/157-small-documentation-notes-epic-trial...HEAD -- README.md`. Confirm that the added sentence is the only hunk change and that existing text and formatting are untouched.
- Run `grep -Fxc 'A marble is one completed day.' README.md` and expect `1`. Run `tail -n 1 README.md` and expect the exact sentence. These checks cover the documentation change directly; no application test changes are needed.
