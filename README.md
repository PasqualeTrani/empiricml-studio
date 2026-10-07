# EmpiricML Studio

React, TypeScript, Vite, and Tailwind interface for machine learning projects,
laboratories, and experiments. The existing product interface is in Italian.
Projects use static seed records and browser localStorage; no backend is present.

[Original AI Studio app](https://ai.studio/apps/fed5c95f-2cc0-4fc0-a83c-ba56c894ecd7).

## Run locally

Use Node.js 24 and npm:

```sh
npm ci
npm run dev
```

Open <http://localhost:3000>. Optional AI Studio placeholders are in
[.env.example](.env.example); current browser-only flows do not call Gemini.

## Install quality tools

Install the Python tools in isolated environments:

```sh
pipx install commitizen==4.19.2
pipx install pre-commit==4.6.2
pipx ensurepath
```

Install Qlty **0.651.0** with the [official installer](https://docs.qlty.sh/cli/quickstart):

```sh
curl -fsSL https://qlty.sh -o /tmp/install-qlty.sh
QLTY_VERSION=0.651.0 sh /tmp/install-qlty.sh
qlty --version
qlty install
npm run hooks:install
```

Restart your shell after changing PATH. Qlty installs pinned plugins in isolated
environments. ESLint uses TypeScript 5.9.3 there; the app compiler remains unchanged.
Python tooling imposes neither a framework nor a Python target version. Ruff
formats single quotes to match the official Python quote fixer.

Hook installation uses pre-commit migration mode. Existing Git LFS hooks are
preserved; pre-push becomes `pre-push.legacy`. Keep Git LFS installed and do not
use `pre-commit install --overwrite`.

## Commands and hooks

| Command                   | Purpose                                                         |
| ------------------------- | --------------------------------------------------------------- |
| `npm test`                | Scanner unit tests and Vitest/React Testing Library regressions |
| `npm run test:toolchain`  | Isolated release, hook, and Python/duplication fixture tests    |
| `npm run typecheck`       | Application TypeScript checks                                   |
| `npm run lint`            | TypeScript and selected code/documentation linters              |
| `npm run quality`         | Formatting checks, lint, and full maintainability               |
| `npm run format`          | Rewrite frontend/documentation and Python formatting            |
| `npm run maintainability` | Full repository smells, including cross-file duplication        |
| `npm run metrics`         | Code metrics                                                    |
| `npm run hooks:run`       | All pre-commit checks on tracked files                          |
| `npm run security`        | Fresh High/Critical dependency vulnerability scan               |
| `npm run commit`          | Guided Conventional Commit                                      |
| `npm run build`           | Production bundle                                               |
| `npm run release:preview` | Dry-run version bump                                            |
| `npm run release`         | Commit version/changelog and create an annotated release tag    |

Add intended files with `git add` before commands using `--all`: Qlty and
pre-commit enumerate Git files. Qlty also accepts explicit file paths.
The initial release is **0.0.1**, identified by the annotated tag `v0.0.1`.

At **pre-commit**, the maintained official hook catalog checks generic files and
secrets, then Qlty formats/lints and checks all maintainability smells. Formatting
rewrites stop the commit: review, stage again, and retry. Checks never stage files
or create commits. `main` is allowed; `master` remains protected. Large new files
are limited to 1 MiB, JSON retains key order, and Markdown hard breaks survive.
Generic line and simple-YAML sorters have no targets until suitable files exist.

At **commit-msg**, Commitizen validates Conventional Commits. At **pre-push**,
Qlty runs only Trivy's dependency scanner, includes development dependencies,
and blocks High/Critical findings. Secrets belong to the official hooks. Both
the Trivy driver and command disable result caching so database updates expose
new findings. Scanner/download errors also block checks.

## Maintainability and releases

All eight smells are enabled. Thresholds: function complexity 15, file complexity
50, nesting 5, boolean logic 5, parameters 5, returns 6, identical/similar code
12 lines, duplication mass 50 AST nodes. Violations start **at** the threshold.
The Node SARIF gate rejects findings, invalid reports, and scanner failures;
`mode = "block"` alone does not make `qlty smells` fail.

Tests are classified separately. Dependencies, caches, virtual environments,
and generated output are excluded. `src/data` remains in scope: seed records in
`projects.json` are validated/formatted by the official JSON hooks.

Commitizen reads `package.json` and synchronizes `package-lock.json`. `fix`/`perf` bump
patch, `feat` bumps minor, and breaking changes (`!` or `BREAKING CHANGE:` footer)
bump major, including before 1.0. Other types alone do not trigger a release.
Tags are annotated `v$version`; release commits use
`chore(release): $current_version -> $new_version`. Changelog updates are incremental.
Use a clean, reviewed tree and inspect the preview first. Subsequent releases
use `v0.0.1` as the initial release baseline. The explicit release command creates
the version commit and tag.
