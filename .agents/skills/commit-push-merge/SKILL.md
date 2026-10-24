---
name: commit-push-merge
description: Commit, push, create a PR, approve where permitted, and merge. Use only when explicitly invoked.
---

Arguments: `target` (default: `main`).
Usage: `/commit-push-merge [target]`

1. Identify the current source branch. Stop if HEAD is detached or source equals target.
2. Read status and diffs only to write a concise commit message. Do not review or modify code, bump versions, or launch checks, tests, builds, or the application.
3. Stage all changes unless the user limits the scope. Commit if needed, then push the source branch; configure its upstream if missing. Never force-push.
4. Create a PR from source into target, or reuse an existing matching PR.
5. Approve through an authorized, eligible account where permitted. Never bypass approval requirements or impersonate a reviewer. If approval requires someone else, report the PR link and stop.
6. Wait for required checks and approvals. Merge using the repository’s configured method only when requirements pass and no conflicts remain. If blocked, report the blocker; do not bypass it.
7. After confirming the PR merged, switch to target, update it with a fast-forward-only pull, and delete the merged source branch locally and remotely. Never force-delete or delete a protected branch.
8. Report the PR link, merge result, and branch cleanup.

Stop on any failed operation. Do not disable hooks or automatically resolve conflicts.