---
name: commit-push-merge-bump
description: Choose and apply a version bump, commit, push, create a PR, approve where permitted, and merge. Use only when explicitly invoked.
---

Argument: `target` (default: `main`).
Usage: `/commit-push-merge-bump [target]`

1. Identify the current source branch. Stop if HEAD is detached or source equals target.
2. Read status and diffs to choose the version bump and write a concise commit message. Do not review or fix code.
3. Use the exact version the user explicitly requests; otherwise choose the bump using repository conventions. If none exist, use major for breaking changes, minor for new features, and patch for fixes or maintenance.
4. Apply the bump using the repository’s versioning process and update associated version and lock files. Stop if the version source is ambiguous. Do not create tags or publish releases.
5. Stage all changes unless the user limits the scope. Commit, then push only the source branch; configure its upstream if missing. Never force-push.
6. Create a PR into target, or reuse an existing matching PR. Approve through an authorized, eligible account where permitted. If another reviewer is required, report the PR link and stop.
7. Wait for required checks and approvals, then merge using the repository’s configured method. Never bypass requirements; stop if checks fail or conflicts remain.
8. After confirming the PR merged, switch to target, update it with a fast-forward-only pull, and delete the merged source branch locally and remotely. Never force-delete or delete a protected branch.
9. Report the new version, PR link, merge result, and branch cleanup.

Do not launch checks, tests, builds, or the application. Do not disable hooks or impersonate reviewers. Stop on failure; do not automatically resolve conflicts.