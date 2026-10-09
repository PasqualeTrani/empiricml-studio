---
name: commit-push
description: Commit and push changes on the current branch. Use only when explicitly invoked.
---

1. Identify the current branch and upstream. Stop if HEAD is detached or no upstream exists.
2. Read status and diffs only to write a concise commit message. Do not review or modify code.
3. Stage all changes unless the user limits the scope. Commit if needed, then push only the current branch to its upstream.
4. Report the commit hash and push result.

Do not create PRs, switch branches, bump versions, create tags, force-push, amend commits, or launch checks, tests, builds, or the application. Do not disable hooks. Stop on failure; do not automatically pull, merge, or rebase.