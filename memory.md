# Codebase Goal

EmpiricML Studio is a React interface for managing machine learning projects, laboratories, and experiments.

# Instructions

Follow AGENTS.md. Keep repository content in English, preserve the existing Italian product interface, and leave task changes uncommitted unless explicitly requested otherwise. The initial release uses main.

# Technical Decisions and Rationale

React, TypeScript, Vite, and Tailwind use browser localStorage and static seed records in src/data/projects.json. No backend is present.

Commitizen 4.19.2 manages SemVer 2 through the npm provider from 0.0.1. The initial release is tagged v0.0.1; subsequent releases use explicit commands. pre-commit 4.6.2 installs three stages in migration mode to preserve Git LFS.

Qlty 0.651.0 isolates pinned plugins. ESLint uses a supported TypeScript compiler independently of the app compiler. JSON belongs to official hooks. Ruff uses single quotes. Trivy includes development dependencies and disables result caching.

The maintainability gate parses full-repository SARIF and fails on findings or scanner errors. Qlty smells alone does not fail for violations. Thresholds are inclusive.

# Errors to Avoid

Do not restore direct esbuild: it conflicts with Vite's peer range. npm ci works with the lockfile without legacy peer resolution.

Do not overwrite Git LFS hooks, sort arbitrary code/configuration with generic line sorters, exclude src/data, or assume Qlty --all includes untracked files.

Do not verify a real version bump in the main working tree; use isolated fixtures.
