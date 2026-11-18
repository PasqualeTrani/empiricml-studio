# Changelog

## v4.5.0 (2026-11-18)

### Feat

- add ETL pipeline inference and dataset browser previews

## v4.4.0 (2026-11-18)

### Feat

- add trained pipelines and scheduled dataset training

### Fix

- scope the disputed picomatch advisory exception with expiry and security gate regression coverage

## v4.3.1 (2026-11-17)

### Fix

- preserve resource operations and improve editor interactions

## v4.3.0 (2026-11-17)

### Feat

- add project resource explorer and resource copying

## v4.2.0 (2026-11-15)

### Feat

- add partitioned datasets and scheduled runs

## v4.1.0 (2026-11-15)

### Feat

- streamline resource collections and Datascript creation

## v4.0.0 (2026-11-15)

### BREAKING CHANGE

- replace connector Dataset creation and refresh APIs and local-folder connectors with Datascripts and project Files. Existing published Dataset versions remain available.

### Feat

- add Datascripts and persistent project Files

## v3.3.0 (2026-11-08)

### Feat

- expand dashboard filters and Schema group editing

## v3.2.0 (2026-11-08)

### Feat

- add dashboard filter controls and improve editing interactions

## v3.1.0 (2026-11-07)

### Feat

- add project dashboards with interactive charts and publishing

## v3.0.0 (2026-11-07)

### BREAKING CHANGE

- remove Schema charts, tables, pivots and their APIs. Migration 002 deletes their saved resources and jobs; restoration requires a pre-upgrade backup.

### Feat

- add Schema images and custom Python ETL functions

## v2.15.1 (2026-11-06)

### Fix

- upgrade oauthlib to 4.0.1 to address CVE-2026-49272

### Refactor

- remove unused frontend code and simplify onboarding

## v2.15.0 (2026-11-05)

### Feat

- add Python notebooks and project environments

## v2.14.0 (2026-11-05)

### Feat

- add Notebook PNG charts and interactive snapshots

## v2.13.0 (2026-11-04)

### Feat

- refine experiment canvas layout and live reordering

## v2.12.0 (2026-11-03)

### Feat

- add guided experiment canvas and component controls

## v2.11.0 (2026-11-03)

### Feat

- redesign experiment editor as an ordered pipeline sheet

## v2.10.0 (2026-11-03)

### Feat

- persist ETL flow positioning and refine annotation controls

## v2.9.0 (2026-10-31)

### Feat

- add ETL canvas annotations and reorder previews

## v2.8.0 (2026-10-31)

### Feat

- add guided ETL and Notebook dataflows

### Fix

- upgrade pyasn1 to 0.6.5 to resolve four high-severity dependency vulnerabilities

## v2.7.0 (2026-10-30)

### Feat

- refresh ETL toolbar and column selection

## v2.6.1 (2026-10-30)

### Refactor

- separate Project Data state and dialogs

## v2.6.0 (2026-10-29)

### Feat

- add static Notebook charts with shared ETL preparation

## v2.5.0 (2026-10-27)

### Feat

- add laboratory Best controls and improve Knowledge editing

## v2.4.2 (2026-10-27)

### Refactor

- simplify workspace components and update quality tooling

## v2.4.1 (2026-10-27)

### Perf

- **tests**: streamline desktop regression suite

## v2.4.0 (2026-10-26)

### Feat

- add contextual Knowledge document and diagram controls

## v2.3.0 (2026-10-26)

### Feat

- add Knowledge document and diagram editors

## v2.2.0 (2026-10-26)

### Feat

- add ETL schema guidance and laboratory status feedback

## v2.1.0 (2026-10-25)

### Feat

- add dark theme and reorganize project sections

## v2.0.0 (2026-10-25)

### BREAKING CHANGE

- ETL definitions now require contract version 2 with datasetId-only Extract nodes. Global dataset uploads are removed; laboratories and external test sets must use project Dataset versions.

### Feat

- add versioned project datasets and local file selection

## v1.0.0 (2026-10-24)

### BREAKING CHANGE

- ETL joins no longer accept suffix, validate, strategy, tolerance, by, or orderBy parameters. Existing definitions using these fields must be updated.

### Feat

- refine ETL node interactions and simplify joins

## v0.19.0 (2026-10-24)

### Feat

- improve ETL canvas and add Antigravity setup

## v0.18.0 (2026-10-24)

### Feat

- add project connectors and visual ETL workflows

## v0.17.0 (2026-10-19)

### Feat

- refine experiment analysis and explicit card actions

## v0.16.0 (2026-10-19)

### Feat

- redesign workspace and add full-page experiment navigation

## v0.15.0 (2026-10-16)

### Feat

- analyze saved models and generate feature-selection experiments

## v0.14.0 (2026-10-16)

### Feat

- create experiments from completed configurations

## v0.13.0 (2026-10-15)

### Feat

- add automatic test scores and compact experiment results

## v0.12.1 (2026-10-14)

### Fix

- refine experiment overlay and remove automatic HPO selection

## v0.12.0 (2026-10-14)

### Feat

- compose experiment batches across algorithms and targets

## v0.11.0 (2026-10-12)

### Feat

- improve experiment editor modal and feature selection

## v0.10.0 (2026-10-12)

### Feat

- Add a dedicated experiment canvas with searchable catalogs, drag-and-drop configuration, ordered preprocessing, zoom and pan.
- Configure algorithms and transformers in confirmation dialogs across Single, Multiple, Baseline and HPO launches.
- Replace saved frontend drafts with temporary configurations and standardize new launches on threshold 0.5 with early stopping disabled.

## v0.9.0 (2026-10-12)

### Feat

- Add date-only training and validation window fields for temporal laboratory creation.
- Collapse optional test dataset settings while preserving selections and uploads.

### Fix

- Accept statistical alpha as a percentage and display saved comparison thresholds.
- Keep form focus outlines visible in scrolling panels and simplify laboratory headings.

## v0.8.0 (2026-10-11)

### Feat

- Add optional regression target transformations with predictions and scores in original units.
- Add queued native feature selection with reusable experiment drafts.
- Add immutable external test datasets and isolated final evaluations with persistent history.

## v0.7.0 (2026-10-11)

### Feat

- Add native grid and seeded random hyperparameter searches with persistent trial summaries and best-result selection.
- Add queued feature importance analyses with native fold results, charts and sortable tables.

### Chore

- Upgrade EmpiricML to 0.2.3 while preserving historical checkpoints and version metadata.

## v0.6.0 (2026-10-10)

### Feat

- Add native ten-model baseline batches and ordered parameter multi-runs with atomic queue submission.
- Preserve launch settings in drafts and display launch membership and baseline preprocessing in experiment details.

### Fix

- Preserve focused experiments when native results are sorted and keep launch actions visible in the editor.

## v0.5.0 (2026-10-10)

### Feat

- Add compact, responsive creation forms with collapsible settings and balanced laboratory cards.
- Make project descriptions optional and simplify metadata timestamp labels.

### Fix

- Preserve modal focus and reveal invalid fields inside collapsed settings.
- Ensure frontend assets remain readable in the production image.

### Chore

- Publish and verify release tags after merging version bump pull requests.

## v0.4.1 (2026-10-09)

### Fix

- handle temporal validation and stale workspace responses

## v0.4.0 (2026-10-09)

### Feat

- unify pipeline configuration and remove preparation suggestions
- add standard estimators and preparation suggestions

## v0.3.0 (2026-10-08)

### Feat

- add native catalogs and progressive feature selection

## v0.2.0 (2026-10-08)

### Feat

- integrate native experiment results and reorganize frontend

## v0.1.0 (2026-10-08)

### Feat

- Replace the simulated workspace with a persistent FastAPI backend and a sequential training worker.
- Support CSV/Parquet uploads, immutable laboratory protocols and real CPU regression and binary classification with XGBoost, LightGBM and CatBoost.
- Add ordered, configurable native transformer pipelines, explicit feature selection, asynchronous previews and generated features.
- Persist fold metrics, effective parameters, model artifacts and experiment comparisons.
- Provide a Docker Compose startup, isolated browser tests and private GitHub Codespaces previews.

## v0.0.1 (2026-10-07)

### Feat

- release EmpiricML Studio 0.0.1
