---
name: commit-push-merge-bump
description: Choose and apply a version bump, commit, push, merge a PR, and publish the matching Git tag. Use only when explicitly invoked.
---

Argument: `target` (default: `main`).
Usage: `/commit-push-merge-bump [target]`

When resuming a known merged PR whose tag publication failed, resume at step 8 for that same version instead of starting a new bump.

1. Identify the current source branch. Stop if HEAD is detached or source equals target.
2. Read status and diffs to choose the version bump and write a concise commit message. Do not review or fix code.
3. Use the exact version the user explicitly requests; otherwise choose the bump using repository conventions. If none exist, use major for breaking changes, minor for new features, and patch for fixes or maintenance.
4. Apply the bump with Commitizen, using its configured version provider and updating the version, lock files, and changelog. In this repository, `package.json` is the version source and the npm provider synchronizes `package-lock.json`. Inspect a dry run, then use `cz bump --version-files-only` so tagging waits until after merge. Stop if the version source is ambiguous. If the current version tag is missing, check local and remote tags first; use the verified previous release commit as the changelog baseline with a temporary configuration rather than treating the entire history as a first release. Preserve existing changelog entries and stop if that baseline cannot be established.
5. Stage all changes unless the user limits the scope. Commit, then push only the source branch; configure its upstream if missing and disable automatic tag following for this push. Never force-push.
6. Create a PR into target, or reuse an existing matching PR. Approve through an authorized, eligible account where permitted. If another reviewer is required, report the PR link and stop.
7. Wait for required checks and approvals, then merge using the repository’s configured method. Never bypass requirements; stop if checks fail or conflicts remain.
8. After confirming the PR merged, record its resulting commit on target, switch to target, and update it with a fast-forward-only pull. Verify that the recorded commit is reachable from target and contains the intended version in both the manifest and lockfile.
9. Create an annotated Git tag for that exact resulting commit, following Commitizen's configured tag format (`v$version` here), and push only that tag explicitly. Verify that the remote tag resolves to the same commit and version. Reuse an existing tag only if it already matches; never move, overwrite, or delete a conflicting tag. Do not create a GitHub Release. If tagging or pushing fails after merge, report the partial result and retain the source branch; on resumption, finish publishing the same version's tag without another bump or merge.
10. Only after verifying the remote tag, delete the merged source branch locally and remotely. Never force-delete or delete a protected branch.
11. Report the new version, published tag, PR link, merge result, and branch cleanup. Success requires the remote tag and the version at its commit to match.

Do not launch checks, tests, builds, or the application. Do not disable hooks or impersonate reviewers. Stop on failure; do not automatically resolve conflicts.
