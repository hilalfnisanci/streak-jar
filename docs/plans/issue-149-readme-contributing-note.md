# Implementation Plan — README contributing note

## Approach

Treat the repository-root README as the only product surface for this change. Append the exact sentence from #149 after the current last line (`README.md:51`). Leave the earlier “open an issue first” guidance (`README.md:38`) alone: the issue asks for an addition, not a change to contribution policy. Cancellation and retry describe the purpose of the trial, not behavior to implement in the app.

## Steps

1. **Modify `README.md`.** Append `Contributions are welcome through pull requests.` as the final line, ending it with a newline. Do not add a heading or blank line, or change any existing text.
2. **Remove `docs/plans/issue-149-readme-contributing-note.md` from the final PR diff.** If this plan is still on the shared PR branch, delete it in the implementation commit without rewriting the published planning history. Keep all other files unchanged.

## Verification

From the repository root, with the implementation committed and `origin/main` current:

- Run `git status --short --untracked-files=all` and confirm the worktree is clean. Run `git diff --name-only origin/main...HEAD` and confirm it lists only `README.md`.
- Run `git diff origin/main...HEAD -- README.md` and confirm the only change is the exact sentence added at EOF, with no deleted or replaced lines. No application test changes are needed; the diff checks the entire documentation change.
