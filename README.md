# EmpiricML Studio

A private, individual workspace for real tabular regression and binary classification
experiments using EmpiricML, scikit-learn, XGBoost, LightGBM and CatBoost on CPU.

## Start in GitHub Codespaces

```sh
docker compose up -d --wait --build
```

The first build installs everything in containers. No `.env`, local Node/Python,
or manual migration command is needed. Open port **3000** from the Codespaces
Ports panel and keep its visibility **Private**. Its HTTPS URL has the form
`https://<codespace>-3000.<forwarding-domain>`; obtain the current values from
`CODESPACE_NAME` and `GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN`.

See [Codespaces port forwarding](https://docs.github.com/en/codespaces/developing-in-a-codespace/forwarding-ports-in-your-codespace).

`make up` starts the services in the background and waits for health checks.
`make down` stops services while keeping the named `workspace` volume. Database,
project datasets, fold models and predictions survive restarts.
Removing the volume permanently deletes those data.

## Coding assistant

Project skills live in `.agents/skills/` and shared settings live in
`.agents/antigravity-cli/settings.json`. After cloning on Linux, macOS, or Windows,
install [Antigravity CLI](https://antigravity.google/docs/install/) and Node.js 22
or newer, close running `agy` sessions, and run from the repository root:

```sh
node scripts/setup-antigravity.mjs
agy
```

Setup needs no npm dependencies. Sign in with your Google AI Pro account and approve
the new folder's trust when prompted. Setup links `~/.gemini/antigravity-cli` to this
clone using a directory junction on Windows and a symbolic link elsewhere. The
settings file stays in the repository. Any existing ordinary profile is preserved
in a unique backup directory under `~/.gemini/`, whose location is printed; its
credentials and history are not imported into the clone. Repeating setup for the
same clone is harmless. A link to another clone is left untouched and reported as
a conflict. Run setup before the first `agy` launch on a fresh machine.

This is a repository convention, not native project settings discovery: cloning
alone does not activate settings. The linked profile applies to all `agy` sessions
for this OS user, including other projects. Before moving or deleting the clone,
close `agy`; remove its old profile link and rerun setup at the new location.
The CLI rewrites settings, including machine-specific `trustedWorkspaces` paths;
review changes before committing. Trust for an old path does not approve a new one.

The default `auto` mode approves workspace edits and routine commands automatically,
retaining sandboxing and review for actions classified as risky or irreversible.
Restart `agy` after editing settings. The [official mode requirements](https://antigravity.google/docs/cli/modes/)
specify CLI 1.4.4 or newer and Windows 11 24H2 with the August 2026 update or newer
for Windows `auto` support; unsupported systems fall back to default mode. Matching
settings cannot guarantee identical OS commands, installed tools, model availability,
or sandbox behavior across machines.

Only `settings.json` and the nested `.gitignore` are shared from the profile.
Authentication, sessions, caches, and history remain local and ignored. Transfer
the project with Git, not by copying the entire profile directory; never force-add
runtime files. Commit and push setup, settings, and skills before expecting them
to appear in a new clone.

## Workspace navigation

Projects offer searchable grid and list layouts. Project and laboratory cards open only
through “Visualizza dettagli”; their surfaces are not interactive. Visible delete
buttons require the exact lowercase text `delete` and explicit confirmation.
Cancellation restores focus, pending requests cannot repeat, and failures allow retry.
Open a project, then a laboratory to inspect native results or compare experiments.
“Crea da selezionato” opens the experiment page with a copy of the selected configuration.
Experiment details place “Elementi dell’esperimento” below the header, followed by
permutation importance and native fold results. Batch and baseline metadata and
selection histories are not displayed.
“Modelli salvati” identifies the analysis mode. Nonnegative importance charts start
at the left; charts containing negatives keep a centered zero axis. Both themes
share the same responsive surfaces and locally scrolling tables.

## Run an experiment

1. Create a project, a connector and a Dataset. Wait for its first extraction to
   finish, then create a laboratory by selecting the ready Dataset version.
2. Select a target, regression or binary classification, a validation strategy,
   and compatible metrics. The laboratory protocol and dataset are immutable.
   Group validation requires a group column; time validation requires explicit
   date windows. Add one or more windows with date-only Training and Validation
   start/end fields. Starts are inclusive and ends exclusive; each end must be
   after its start, and validation cannot begin before training ends. Adjacent
   ranges and overlaps between different windows are allowed. Switching validation
   methods preserves the entered windows until the form is closed. Dates are
   submitted unchanged as `YYYY-MM-DD`, without timezone conversion. Native methods are KFold, StratifiedKFold (binary only),
   GroupKFold, LeaveOneGroupOut, TimeSeriesSplit and TrainTestSplit (default test
   fraction 0.2). Summaries show the actual partition count and saved percentage
   threshold. Statistical comparison uses Alpha (%) (default 5); values must be
   strictly between 0 and 100 and are converted to fractions only for the API.
   The optional separate test set starts collapsed; expand it to select a ready,
   nonempty Dataset version from this project. Collapsing preserves the selection.
3. Choose “Nuovo Esperimento” to open the full-page editor below the navbar.
   The laboratory stays mounted, hidden and inactive; returning restores its search,
   sorting, compact mode, selection, scroll position and focus.
   Submission temporarily blocks return and navbar home navigation.
4. The toolbar starts with four centered categories: Preprocessing, Features, Algorithms
   and Target Transformations. Each category displays all components across as
   many rows as needed. The curved left arrow returns to categories and restores
   focus. Feature names remain exact, including whitespace and long names.
   Add elements only from this toolbar: click a component or drag it anywhere
   onto the canvas. There are no headings, sections or add buttons in the canvas.
   Transformers, algorithms, target alternatives and the baseline battery require
   confirmation; Cancel or Escape discards the pending addition. Features are
   immediate and deduplicated. The category stays open after adding an item.
5. The React Flow canvas starts empty and automatically arranges added
   transformers vertically on the left,
   features in the middle and algorithms on the right. Independent target
   alternatives connect to algorithms from below; no alternatives means the
   implicit original target, with no placeholder node. Binary laboratories disable
   target transformations.
   Drag the dotted background to pan, use the mouse wheel or controls to zoom,
   and use Fit View to restore the overview. Structural changes and resizing
   automatically fit the content. Selection preserves the current viewport.
   Long catalogs scroll within the editor; the launch footer stays accessible.
   Double-click or press Enter on an inserted item to configure it. Click selects
   an item; Delete removes it immediately. Right-click or Shift+F10 opens
   “Elimina Elemento”, also without confirmation. Removing the last target
   alternative restores the implicit original without adding a node. Removing
   a transformer refreshes preview; unavailable
   generated feature selections remain visible and block launch until corrected.
   Drag transformers and algorithms vertically to change execution order;
   dragging features changes only local display order, never submitted order.
   Space starts keyboard reordering, arrows preview a destination and Space or
   Enter confirms. Escape or releasing outside the group cancels. Configuration
   changes once on valid release, preserving stable identifiers and parameters.
   The baseline battery remains one movable/removable group of ten fixed recipes.
   Components use rounded, glossy peach-to-pink text-only SVGs; multiword names
   wrap across two or three lines. Icons measure 32px in 44px catalog buttons
   and 64px in nodes, with full names in accessible labels and tooltips. Target
   icons use mathematical notation; the four category illustrations are preserved.
   The lettering uses Nunito outlines (see `frontend/src/assets/experiment/FONT-LICENSE.txt`),
   so rendering does not depend on installed fonts. Geometry,
   selection and viewport stay local and add no fields to saved configurations.
   Details expose parameters, trials, feature types/origins and target domains.
   Errors remain visible without hover. Identity is excluded from new additions,
   but historical configurations containing it remain editable and reusable.
   Configuration dialogs trap focus; the editor allows normal tab navigation.
   Escape closes the context menu, cancels dragging or closes the top dialog
   first, then returns to the laboratory.
   Preview invalidates downstream schemas after transformer edits or reordering;
   stale responses are ignored. Unavailable feature selections remain removable
   and block launch. Metadata and model edits do not rerun preprocessing.
   Launch requires valid features, an algorithm or baseline battery, current
   preview and valid search settings. New launches use threshold 0.5 and disabled
   algorithm training early stopping, including historical copies. Saved draft
   controls are retired; historical backend contracts remain compatible.
6. Inspect experiment elements and native fold metrics. The summary table groups metric
   columns and initially ranks by numeric ID descending, with missing values last. Search and column
   sorting never recalculate native values. Each metric shows Score CV, Overfitting (%),
   Score Test, CV Overfitting (%) and standard deviation. Training scores remain in
   fold details. “Vista Compatta” shows the experiment name and the first four
   columns for every metric. Each laboratory visit starts expanded; polling keeps
   the selected view. Hiding the sorted column restores ID descending.
   Missing external scores are empty cells in both views.
   Compare completed experiments with a
   percentage threshold or the native paired permutation test. All laboratory
   metrics must pass; defaults are alpha 0.05, 200 permutations and one worse fold.

To create an experiment from a completed or early-stopped result, select its checkbox and click
“Usa come Bozza” in the experiment action bar. Only one source can be selected;
selecting another replaces it. Selection survives searches, sorting, compact view,
polling and editor cancellation, and clears when the source disappears or you
leave the laboratory. Row clicks and Enter still open details; checkbox clicks
and Space only change selection.

The editor proposes “Original name · Copia” (up to 200 characters) and independently
copies the saved description, algorithm, typed parameters, ordered preprocessing,
features and target transform. HPO and batch trials copy only their resolved
configuration; a baseline keeps its fixed recipe, not the entire battery. Edit,
preview and launch through the usual flow in the same laboratory. Opening or
cancelling creates no experiment, and changes never affect the source. New launches
retain threshold 0.5, disabled early stopping, and the current laboratory dataset,
evaluation protocol and test dataset association. “Nuovo Esperimento” still opens
an empty editor.

There are no starter projects, experiments or synthetic scores. The old browser
workspace is removed; the browser theme preference survives. Each run is an individual
experiment. The full-page editor composes ordered preprocessing, shared model
features, independent algorithm configurations and target alternatives. Multiple
configurations of the same algorithm have independent IDs and can be edited or
removed separately. The native baseline battery can be added once alongside
manual algorithms; its ten fixed recipes are visible individually and removed as
a group. Native imputation/scaling and Studio CPU/thread controls remain intact.

Every editable model parameter explicitly selects Default (omitted from the
request), a fixed typed value, or an individually editable list of candidates.
A fixed architecture `[64, 32]` differs from two candidates `[[64], [64, 32]]`.
Explicit null, false, zero and empty strings are retained. Application-owned
parameters remain locked. Grid/Random controls appear when candidates are used.

The experiment count is the sum of generated algorithm configurations multiplied
by the number of target alternatives. Empty target selection means the original
target only; with transformations selected, include the original explicitly using
“No transformation”. Alternatives are deduplicated and each applies to the
original target. Binary laboratories allow only the original target. One fixed
algorithm, a 2-by-3 grid and ten baseline recipes on two targets yield 34 jobs.

Each launch is validated and queued atomically. The existing worker executes jobs
sequentially, and one training failure does not block subsequent jobs. Each job has
its own persistent status, native results, checkpoint and fold artifacts. Restarting
interrupts active work while preserving queued jobs. Launch membership, baseline
preset, preprocessing and effective parameters are available in experiment details;
results and comparisons remain in the existing table.

`POST /api/v1/laboratories/{id}/experiment-batches` accepts
`{common, algorithms, targetTransforms}` and returns HTTP 202 with
`{batchId, experiments}`. Common fields are name, description, ordered steps and
features. Each algorithm has a unique `id` and either `kind: "baseline"` or
`kind: "manual"`, `modelAlgorithm`, fixed `hyperparameters` and optional `search`.
Search supplies `parameterGrid`, `searchType`, optional `numSamples`, `randomSeed`
and `primaryMetric`. A parameter cannot be both fixed and searched.

The backend validates the entire expanded batch before inserting any jobs in one
transaction. Persisted experiments still contain one resolved model and target;
`batch` metadata retains source configuration ID, target and overall position.
No table migration is required. Historical single, baseline, multi-run, HPO and
pipeline endpoints remain compatible. Configurations copied from historical or
selection-generated experiments open as one algorithm card, retaining fixed baseline recipes.

### Hyperparameter search and feature importance

Each algorithm can search multiple editable model parameters using native Grid
Search or seeded Random Search. Search spaces allow at most 10,000 theoretical
combinations; the whole batch allows at most 256 actual experiments across all
algorithms, recipes and targets. The editor shows experiment and fold-evaluation
counts and blocks oversized launches without reducing trials. Random defaults to
seed 0 and min(64, combinations) trials. The backend samples each algorithm once
and reuses its ordered trials for every target. Expansion preserves algorithm,
target and trial order. Every algorithm-search/target pair receives its own HPO
group and progress metadata.

Each search summary is derived from surviving launch records and native results.
New editor launches, including derived configurations, send `primaryMetric: null`
and have no automatic winner. All laboratory metrics are still calculated. The
laboratory has no HPO summary panel or metric selector. API requests with a missing
or null metric return `best: null`, including after completion. Historical records
and API requests with an explicit valid laboratory metric remain supported:
that metric determines the best finite completed result using
`select_hpo_best`; ties select the earliest trial. A winner remains provisional
while trials are active and does not imply statistical significance. Failed or
interrupted trials do not stop the queue. Deleting trials updates the summary.

Select a completed experiment in the results table to access Feature Importance
and Automatic Feature Selection immediately above the table. Each action opens a
confirmation dialog with the fixed source experiment, first laboratory metric,
and permutation count (default 5, integers 1 through 100). These actions and
“Crea da selezionato” stay visible but disabled without a completed selection.
Starting importance opens the experiment detail on the submitted job. Starting
selection stays in the laboratory: generated experiments appear in its existing
queue and results. Closing the view does not stop the worker.

The detail retains importance results and history under “Permutation Importance
delle Features”. Its start action appears only after verified empty history or a
failed/interrupted latest analysis. A failure banner allows retry; submission,
queued/running jobs and successful analyses hide the action. Loading errors never
count as empty history, and accepted jobs remain authoritative while polling catches up.
Laboratory results initially sort by numeric ID descending. User sorting survives
polling; compact mode resets a hidden sort column to ID descending. The accessible
“Vista Compatta” switch starts off on each visit and survives detail/editor navigation.

`SavedImportancePipeline` satisfies native `Pipeline.fit()` calls by loading the
corresponding `fold-N.joblib`; no model or transformer is fitted. The committed
laboratory checkpoint supplies the original data and CV partitions. All folds,
experiment identity and saved configurations must match. Missing, corrupt or
incompatible artifacts fail explicitly with no fallback training. A legacy artifact
without a predictor is usable only without a target transformation.

EmpiricML 0.2.3 materializes saved preprocessing and permutes each final feature
independently: 10 original columns and 10 derived inputs produce 20 separate
importances. Saved predictors preserve target inversion, class probabilities and
the experiment's classification threshold. Analysis never changes original models,
predictions, native results or checkpoints. Completed results include native fold
values, configuration, dependency versions and backend means over finite folds.
Negative values remain visible; undefined values are null. Values represent relative
percentage degradation, not weights normalized to sum to 100. A sortable accessible
table accompanies the horizontal bar chart.

Analyses are independent persistent jobs under their source experiment. Restarting
interrupts running analyses and preserves queued ones. Active analyses protect the
experiment, laboratory and project from deletion; deleting an experiment removes
its analysis history. History responses omit full result tables; job details expose
them only after successful completion. Existing 0.2.2 checkpoints and historical
version metadata remain readable without a database schema migration. New jobs use
`analysisMode: saved-folds`; unmarked queued jobs retain the historical refitting
behavior, and histories label historical runs separately.

| Endpoint                                             | Request or response                                                                                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/laboratories/{id}/hpo-experiments`     | `configuration`, `parameterGrid`, `searchType`, optional `numSamples`, `randomSeed`, `primaryMetric`; 202 with `launchId` and `experiments` |
| `GET /api/v1/laboratories/{id}/hpo-launches`         | Search metadata, status counts, best available trial and provisional flag                                                                   |
| `POST /api/v1/laboratories/{id}/feature-importances` | `experimentId`, optional `nIters`; 202 with analysis job                                                                                    |
| `GET /api/v1/laboratories/{id}/feature-importances`  | Analysis history; optional `experimentId` filter; no configuration or result tables                                                         |
| `GET /api/v1/jobs/{id}`                              | Persisted status and completed native importance results                                                                                    |

### Standard estimator catalog

Each problem offers ten model families: Linear Regression (regression) or Logistic
Regression (binary), KNN, SVM (SVR/SVC), Random Forest, Decision Tree,
HistGradientBoosting, MLP, XGBoost, LightGBM and CatBoost. The backend catalog
provides ordered main parameters, constructor-derived searchable advanced parameters,
locked parameter reasons and early stopping capabilities.
Default mode uses native defaults; fixed lists and dictionaries accept JSON.

The canvas has no visible sections; added transformers, features, algorithms
and target alternatives are arranged automatically by type. Transformers, including `SimpleImputer` and `StandardScaler`, are
configured manually in confirmation dialogs. Adding or removing algorithms preserves existing
steps and never proposes or inserts transformers. Historical backend configurations
retain their step IDs, parameters and features, including steps accepted from
earlier preparation suggestions. EmpiricML transformers do not promise numerical
equivalence with scikit-learn.

No hidden imputation, encoding or scaling is performed. `precomputed` kernels and
distances are unsupported. Binary `class_weight` dictionaries use encoded classes
`0` and `1` (JSON keys are normalized); the second label in sorted string order is
positive. SVC always uses `probability=True` for the binary probability contract.
This adds calibration training cost; the parameter is deprecated in the pinned
scikit-learn 1.9.1 and is retained without a dependency upgrade in this change.

For historical/API configurations, application early stopping is supported only
for the four boosting families. New canvas launches disable it.
HistGradientBoosting receives the transformed internal partition via `X_val` and
`y_val`, respecting groups/time and fitting transformers only on inner training.
Its native automatic split is disabled. MLP uses `early_stopping=False`; its normal
convergence criteria remain configurable. CPU/thread limits apply by capability.
Fold metadata reports forest tree counts or native iteration counts when available,
and null (shown as `—`) otherwise. A best iteration is reported only when supplied
by the native estimator.

## Architecture and operations

Frontend application code and assets live in `frontend/src/`; HTML, Vite,
TypeScript, Vitest and Playwright configuration and browser tests live in
`frontend/`. The production bundle is `frontend/dist/`. Backend source, migrations
and tests live in `backend/`. The single npm manifest and lockfile, Makefile,
Compose, shared scripts and quality/release configuration remain at the root.

Backend workflow ownership is split between `studio/laboratories.py` (laboratory
validation and creation), `studio/jobs.py` (experiment and preview submission),
and `studio/deletion.py` (deletion guards, checkpoints and artifact cleanup).
`studio/api.py` owns routes and transactions; workflows receive its existing
database session and never commit independently.

Each laboratory uses EmpiricML 0.2.3 `Lab.run_experiment` with a native `Pipeline`.
`Laboratory.results` serializes `lab.results` as ordered columns (name and type)
and rows; `Experiment.result.details` serializes the corresponding rows of
`lab.results_details`. Scores, sample standard deviations, overfitting and mean
timings come exclusively from EmpiricML. Timestamps are UTC and nonfinite values
are JSON null. Metadata timestamps display as `YYYY-MM-DD HH:mm` with a UTC
label, regardless of browser timezone; API timestamps retain full precision.
Queue entries and failures are shown separately from result rows.

The model adapter recreates models and native transformers on every `fit`.
When requested by historical/API configurations, early stopping splits the outer
training partition before fitting transformations.
Time validation and internal early stopping compare parsed timestamps, including
non-padded string dates, while preserving dataset values and row order. Equal
timestamps stay together in the internal split. Previously affected time-based
experiments must be rerun; historical results and checkpoints are not rewritten.
Binary class metadata preserves label order and serializes dates as ISO strings
and datetimes as UTC ISO strings.
Native evaluation retains its definition of training score, including all rows
of the outer training partition. Predictions remain probabilities for binary
models; metric adapters route class metrics using each experiment's threshold.

The backend catalog is the source of metric names, problem types, optimization
ordering and validation parameters. Native regression metrics are MSE, RMSE, MAE,
MSLE, RMSLE, MAPE and WMAE; binary metrics are Accuracy, Precision, Recall, F1Score,
Specificity, BalancedAccuracy and ROCAUC. Evaluation and permutation testing use
the same native implementations. Undefined comparisons cannot pass. Saved
protocols with removed options remain readable but cannot start new runs.

Native numeric experiment IDs map to application UUIDs. Artifacts live under
`/data/artifacts/<laboratory UUID>/<experiment UUID>/`; versioned checkpoints live
in the laboratory's `checkpoints/` directory. Files are written before a single
SQLite transaction publishes the completed or early-stopped experiment, native result table and
checkpoint reference. Restarts load only that committed checkpoint, ignoring
unpublished files. Failed or interrupted runs do not publish result rows.
Deletion writes a new checkpoint without deleted rows and preserves the next ID.

Nginx serves the compiled React app and proxies `/api/v1` to FastAPI. API and
frontend are separate containers sharing a loopback network namespace, so only
Nginx port 3000 is published and Codespaces bridge firewall rules do not interfere.
The separately locked worker processes the SQLite queue sequentially. Jobs are
queued, running, completed, stopped, failed or interrupted. Worker restart marks running
jobs interrupted without automatically rerunning them; pending jobs remain queued.
Deletion is blocked while descendant jobs are active.

OpenAPI and interactive API documentation are available under `/api/v1/openapi.json`
and `/api/v1/docs`. Uploads default to a 256 MiB limit, configurable with
`MAX_UPLOAD_BYTES`. Nginx has a 257 MiB request-body ceiling; raise its
`client_max_body_size` as well if increasing the backend limit. Uploaded filenames
are display metadata only; internal UUIDs determine paths. CSV/Parquet data are
normalized into immutable Parquet snapshots, preserving column names and types.

Each fold fits fresh native transformers on its training partition. Preview uses
fresh instances on the first training partition and never supplies fitted state
to experiments. Row identity and the protected target are checked after every
step. Missing features fail with fold and step context. Fold models and keyed
predictions are persisted in the volume. Binary classes are recorded in sorted
string order; the second class is positive. Class metrics use the configured threshold (default 0.5);
probability metrics receive probabilities.

Python dependencies are pinned in `backend/requirements.txt` with hashes.
Regenerate in Python 3.12 with `uv pip compile backend/requirements.in
--generate-hashes -o backend/requirements.txt`. Avoid adding custom executable
objects to configurations or loading untrusted model artifacts.

| Command                   | Purpose                                                     |
| ------------------------- | ----------------------------------------------------------- |
| `make up`, `make down`    | Start/stop while preserving workspace data                  |
| `make build`, `make logs` | Build images / stream service logs                          |
| `make test`               | Frontend, toolchain and backend suites                      |
| `make test-e2e`           | Chromium workflow in an isolated Compose project and volume |
| `make check`              | Quality, types, build, security and Compose checks          |

Backend tests use a temporary filesystem. Browser tests publish port 3001 and
remove only their isolated volume on completion; the user workspace is preserved.
On hosts with Playwright browser dependencies installed, `E2E_LOCAL_BROWSER=1 make test-e2e`
runs Chromium locally while keeping the API, worker and data in the same isolated
Compose project. Set `PLAYWRIGHT_BROWSERS_PATH` to a directory under `/tmp` when
Docker storage is limited. Before the first local run, install Chromium and its
host libraries with `npx playwright install --with-deps chromium`, using the same
`PLAYWRIGHT_BROWSERS_PATH` as the test command. Downloading the browser alone
does not install shared libraries such as libatk.
`E2E_SKIP_BUILD=1` reuses images only after verifying
that their sources and dependency versions match the working tree.
For frontend development, `npm ci && npm run dev` starts Vite and proxies `/api`
to port 8000. Production and user review use Docker Compose. Browser screenshots
are emitted under `frontend/test-results/` during the isolated end-to-end suite.

Browser regression coverage targets desktop mouse/trackpad and keyboard use,
with windows at least 1000px wide. The matrix includes 1000x360 short windows,
resizing with unfinished inputs, focus and keyboard navigation, overflow and
footer reachability, experiment canvas zoom/pan, and Schema canvas navigation.
The browser cases keep distinct functional workflows, including real backend
training, binary classification, derived experiments, feature selection, and
external test evaluation. Mobile/touch replicas are outside this test scope;
responsive application behavior is unchanged. Screenshots use the single dark
theme; the unit regression for normalizing an old light preference remains.

`npm test` runs script unit tests and both Vitest projects: pure computation in
Node (`bestScores`, `previewSchema`, `experimentComposition`) and DOM-dependent
tests in jsdom with its browser setup. Editor fixtures advance the real preview
hook's initialization debounce with fake timers and restore real timers in a
`finally` block. Dedicated debounce and stale-response tests remain separate.
Backend tests keep independent state; direct estimator/importance tests construct
schema-validated protocols without unrelated API records. Invalid importance
iterations share one completed experiment within one test, checking every input
for a field-specific 422 response and no new jobs.

For comparable suite timings, use the same dependencies, worker counts and warm
build caches, run heavy suites sequentially, and record test duration separately
from total command time. Application suites can be run independently with
`npm test`, `npm run typecheck`,
`docker compose --profile test run --build --rm backend-tests sh -c 'alembic upgrade head && pytest -q --durations=30'`,
and `make test-e2e`. The desktop-suite optimization specifically deferred
Commitizen, pre-commit and Qlty and did not start the user application on port
3000; this is not a change to their existing commands or to the normal manual
review workflow.

Laboratory creation forms use three columns from 1280px, two from 768px and one
on smaller screens. The experiment page uses a horizontal category toolbar above
an initially empty React Flow canvas with automatic placement by component type
and independent target alternatives below algorithms. The catalog wraps across rows; the editor scrolls
vertically when needed while the launch footer remains accessible. Components
use text SVGs, native catalog dragging, guided reordering and direct deletion.
Projects and project details use a 1440px content width, laboratories 1290px
and experiment details 1500px, adapting to the viewport. Configuration dialogs
use their own scrolling. Collapsible parameter details retain inputs.
Laboratory rows contain at most three cards and distribute their full width,
including incomplete rows. Project descriptions are optional; existing descriptions
are preserved. Metadata timestamps display `YYYY-MM-DD HH:mm UTC`; dataset values
and stored timestamp precision are unchanged.

## Project datasets, connectors and visual ETLs

The manual flow is **Connector → Dataset → ETL → Dataset**. Projects have
**Laboratori**, **Dataset**, **ETL** and **Connettori** sections. A Dataset is one
persistent project object with a name, description, source and current version.
Its versions are immutable `dataset` records with schema, row count, a stored
20-row preview, provenance and Parquet path. All versions remain until the Dataset
is deleted. Dataset cards distinguish connector sources (turquoise) and ETL
outputs (purple), and offer editing, previews, downloads and version history.

Local file connectors use **Scegli cartella sul PC** to open the computer's native
folder picker. Creating a Dataset uses **Scegli file dal PC**, starting in that
connector's folder; files outside it are rejected. Only the selected CSV, Parquet
or Excel file is sent to the backend (maximum 256 MiB), never the entire folder.
The folder handle stays in IndexedDB in this browser profile. No absolute computer
path is sent to or interpreted by the server. The File System Access pickers require
a compatible browser (such as Chrome or Edge) and HTTPS or localhost. Unsupported
browsers show an explicit message instead of browsing server directories.

Manual refresh reads the file again from the computer. The browser may ask to renew
read permission; another browser/profile must reconnect the named folder. A missing
file or denied permission leaves the last Dataset version usable. Changing the
connector folder requires selecting the Dataset file again. After transfer, the
persistent job owns an isolated input copy and can finish with the browser closed;
the temporary input is removed on completion, failure or interrupted-job recovery.
Connection verification for these connectors checks the browser's read permission.
ETL execution and previews continue to read only published Parquet versions.

`STUDIO_SOURCE_DIR` (default `./sources`) remains a read-only `/sources` mount for
SQLite and existing server-folder connectors. It does not select the user's PC
folder. SQLite files open read-only; server paths remain confined after resolving
symbolic links. Global Dataset uploads remain retired. Application deletion never
removes files from the user's computer or external source directories.

Database connectors require host, port, user, password and database (service name
for Oracle); the forms default standard ports. Generic SQL uses the same fields
with `postgres`, `mysql`, `tsql` or `oracle` dialect. Connection URIs are constructed
internally with encoded credentials. Redshift uses the PostgreSQL cursor protocol.
BigQuery, Snowflake and Databricks retain their service-specific settings and clients.
Use read-only database grants alongside the dialect-aware SELECT validation.
S3 requires access key ID and secret access key, with bucket, region and an optional
allowed prefix. Session tokens are unsupported. File Dataset sources require an
explicit CSV, Parquet or Excel format and retain separator/header/skip/sheet options.

Secrets remain Fernet-encrypted; APIs expose only configured-secret names. Preserve
`connector.key` with workspace backups. Leaving a secret untouched on edit preserves
it; explicitly clearing it removes it, subject to required-field validation.
Cloud adapter tests use simulated clients, not live cloud credentials.

Creating a connector Dataset queues its first extraction. **Aggiorna** manually
snapshots source settings and encrypted connector credentials. Only one refresh
per Dataset can be active. A failed or interrupted refresh preserves the previous
usable version; a Dataset without a successful extraction cannot be selected.
Refreshes never trigger dependent ETLs automatically.

ETL graphs use contract version 2. Each Extract contains only `datasetId`, referencing
a Dataset in the same project. Submission pins current input versions; execution
uses `scan_parquet()` on those local files and never contacts their original source.
Column/filter optimization remains available, while joins and aggregations can
still require substantial computation. Each ETL owns one output Dataset, named from
the ETL on its first execution. Subsequent runs add versions to that same Dataset.
Outputs can feed other ETLs in the project.

ETL and Schema preparation share a guided dataflow workspace and a centered,
wrapping toolbar with all 21 operations. Each button shows an external SVG and a
hover/focus name; click, Enter/Space and drop all open the same configuration flow.
Extract creates a separate dataflow after confirmation. Other operations require
an existing dataflow; with multiple available terminals, the editor asks which to
extend. Join and Append consume two distinct terminals, with ordered inputs that
can be swapped before configuration. Node and edges are committed together;
Cancel or Escape discards the proposal. Column choices use the selected inputs'
Python schemas even before the proposed node exists in the saved graph.

Dataflow names follow source labels and ordered merges. The sole terminal becomes
the output; multiple terminals use `output: null`, allowing saves and individual
previews while requiring a merge before full execution. Definitions remain version
2 with stable node/edge IDs and explicit Join ports. Guided layout is horizontal.
Dragging Extract, Join or Append translates its entire connected flow, including
nested upstream branches and downstream transformations. Alt+arrows moves the
selected source or merge by 24 canvas units. Escape cancels a drag. Other flows
stay fixed, and translation preserves zoom and pan. Optional `layout.flowOrigins`
stores absolute group origins keyed by the first Extract in ordered ancestry;
legacy drafts without metadata keep automatic layout. Inserts and reorder retain
origins; merging uses the first input's origin and deletion preserves surviving
branches. Parallel lanes converge after both inputs; zoom, pan and fit remain available.
Connections have invisible anchors and cannot be edited or deleted manually.

Single-click selects a node for the explicit **Anteprima** action. Double-click
or Enter edits its configuration without changing zoom. Hover reveals details;
only transformations hide their local segment arrows, including boundary edges.
Sources, merges, other branches and decorative arrows remain visible.

Drag an ordinary transformation across the original slot midpoints to preview
reordering in its uninterrupted segment; peers move before release. Release
commits one graph change; Escape or a drop outside the segment cancels it.
Alternatively use Alt+Left/Up and
Alt+Right/Down (also available in the context menu). Sources and merges move their connected group;
drops outside the segment restore the layout. Delete/Backspace or **Elimina nodo**
reconnects an ordinary transformation's predecessor and successor, preserving Join
ports. Deleting a merge or a source with descendants asks for confirmation listing
all affected nodes; other upstream and independent branches remain intact.
Reordering and deletion preserve parameters for correction through Python analysis.

Historical graphs with branches, incomplete connections or Append with more than
two inputs open in read-only consultation without rewriting their graph, output or
positions. Valid historical graphs can still preview and execute. `configured:
false` alone does not require consultation: structurally compatible nodes remain
editable, and confirmation marks them configured. Missing flags retain their legacy
meaning. Parameters and schemas still control execution readiness.

`POST /api/v1/etls/{id}/schemas` accepts the current version-2 definition and returns
source version IDs and per-node input schemas, output schemas and issues. It uses
execution's Polars transformations and `collect_schema()` in a supervised process
with `ETL_TIMEOUT_SECONDS`, without collecting rows, saving drafts or creating jobs.
Invalid branches do not discard valid schemas. Column selectors use the incoming
schema, distinguish join sides, preserve exact names and ordered selections, and
keep unavailable choices removable. A closed selector shows only its selection;
opening it reveals search and a bounded, scrollable list inside the modal. Arrow
keys and Enter choose a column, Tab moves on, and Escape closes the picker before
the modal. Enter in search never submits the form. Plus/Trash controls add and
remove ordered columns, renames and aggregations; reorder controls remain.
Catalog display names are Estrai, Seleziona colonne, Trasforma datetime and Append;
Internal operation IDs, parameters and existing saved labels remain unchanged.
Changes to parameters, connections or source versions trigger analysis after 300 ms; labels and positions do not. Obsolete
responses are ignored. Schema success does not guarantee that runtime values can
be converted or processed successfully.

Preview scrolls immediately to the results section and shows loading feedback
through submission, queueing and execution. Cards and history show user-facing
Dataset names rather than physical Parquet filenames. Node tooltips follow the
canvas viewport and support keyboard focus.

Execution requires an acyclic graph whose nodes all reach the output.
**Anteprima** computes the first five rows of the selected node, executing only
its ancestors (both inputs of encountered merges), without sampling inputs. Later
steps and independent dataflows are excluded and listed neutrally in the preview. Graph edits or changes to source versions invalidate previews;
obsolete responses are ignored. A dedicated preview worker has its own queue
assignment, lock, heartbeat and restart recovery, separate from long-running jobs.
Both workers limit CPU threads. ETL, refresh and connection-test jobs run in
supervised subprocesses (`ETL_TIMEOUT_SECONDS`, default 300). External driver
request timeouts use `ETL_EXTERNAL_TIMEOUT_SECONDS`, default 60.

Files are published under
`/data/projects/<project-key>/datasets/<dataset-key>/versions/<version-id>/<dataset-name>.parquet`.
Keys combine normalized names and stable IDs; renaming never moves existing files.
A temporary Parquet is validated and atomically renamed before the version record,
current-version pointer and completed job publish in one SQLite transaction.
Failures/restarts clean incomplete output and preserve queued snapshots; running
jobs become interrupted without automatic retries.

Laboratories and external test sets select ready nonempty project Dataset versions
and retain those IDs forever, including queued experiments after a refresh. Empty
versions remain downloadable and valid ETL inputs. Active jobs and references from
Datasets, ETLs and laboratories block destructive deletion. Delete a dependent
Dataset before its source connector or ETL. Deleting a project evaluates all its
internal references together. No automatic startup reset or data migration is used.

| API                                      | Purpose                                                  |
| ---------------------------------------- | -------------------------------------------------------- |
| `/projects/{id}/datasets`                | List/create project Datasets                             |
| `/project-datasets/{id}`                 | Detail/edit metadata and source                          |
| `/project-datasets/{id}/refreshes`       | Submit/list manual refreshes                             |
| `/project-datasets/{id}/versions`        | List retained versions                                   |
| `/datasets/{versionId}`                  | Immutable version metadata                               |
| `/datasets/{versionId}/download`         | Download version Parquet                                 |
| `/source-directories`                    | Browse the confined SQLite/source mount                  |
| `/projects/{id}/datasets/local`          | Create from one browser-selected file (multipart)        |
| `/project-datasets/{id}/refreshes/local` | Refresh with freshly read browser file bytes (multipart) |

Laboratory results include accepted, running, completed and failed experiments in
one table. Accepted name and description appear directly from the submission
response, including batches. Waiting rows have blank ID/result cells, a static
hourglass or animated spinner, and cannot be opened or selected. Completed rows
retain their UUID React key and receive the native EmpiricML numeric ID and results;
failed/interrupted rows open error details. No display counter, synthetic native
results, checkpoint changes or numbering migrations are used. Compact mode keeps
ID, name and description and reduces metric details. Search, sorting and selection
survive polling. Running jobs always precede queued jobs, newest first within each
group; terminal rows retain the user's ordering. All terminal rows can be selected
for deletion, with confirmation and active-job guards. **Usa come Bozza** accepts
completed or stopped experiments; **Best**, **Importanza Features** and
**Selezione Automatica Features** require complete evaluation. Action icons are
vectors; the Best medal also appears next to its native ID in compact mode.

### ETL canvas annotations

The pencil beside the catalog switches between transformations and annotation
editing. Both share one viewport and keep annotations visible. Annotation mode
allows selecting ETL nodes as references and moving source/merge groups. The toolbar
shares Schema's ten text, shape, arrow, line and bracket tools, colors, text
styles, dimensions, multi-selection, deletion, hand and lock modes. Undo/redo
applies only to annotations, with one operation per gesture. Keyboard shortcuts
belong to the active canvas and leave text fields and dialogs alone.

New shapes associate with the selected ETL node, or remain free when no node is
selected. **Associazione al nodo** changes or removes the association. Shapes
follow the node's icon through provisional reorder and group translation,
without rotating text. Decorative endpoints can attach to nodes or geometric
shapes; curved controls retain their offset from the endpoint midpoint. Deleting
an ETL node frees its annotations and endpoints at their last visible positions.
Annotation undo cannot restore deleted ETL nodes or references to them.

**Salva bozza** persists the optional `annotations` field in version-2 definitions
through the existing ETL endpoints. Annotation changes mark the draft dirty but
do not invalidate column analysis, previews or running requests. Legacy graphs
remain read-only and opening definitions without annotations does not rewrite
them. Annotation geometry and auxiliary anchors never enter the executable graph.
Both ETL and Schema chart preparation share horizontal layout, group movement,
reorder and annotations. Annotation tools, properties and association occupy the same external frame as
the node catalog. The pencil keeps a fixed position when switching modes, and
annotation icons match the node catalog (32px icons in 44px buttons). Undo/redo
and annotation deletion use keyboard shortcuts (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z or
Ctrl/Cmd+Y, and Delete/Backspace); there is no history button row. Select permits source/merge movement;
Hand, Lock and consultation prevent it. Associated notes follow moved nodes;
free notes stay fixed. Layout and annotations are excluded from schema/preview
signatures. Generate/Regenerate and Insert preserve them in Schema snapshots.

## Install quality tools

Run from the repository with Node.js, Python, pipx, Git, curl and tar available
(Linux or macOS, x64/arm64):

```sh
make install-tools
```

`scripts/tool-versions.json` pins Commitizen **4.19.3**, pre-commit **4.7.0** and
Qlty **0.662.0**. The installer checks actual versions, keeps matching installs,
and replaces mismatched versions. Python tools use isolated pipx environments
under `~/.local/share/pipx`, overriding system-wide pipx defaults. Qlty comes from
the [official release](https://github.com/qltysh/qlty/releases/tag/v0.662.0), with
its SHA-256 checksum verified before installation under `~/.qlty/bin`.
Existing symlinked tool homes are preserved in sibling `.backup-*` directories
before persistent directories are created. Installations survive `/tmp` cleanup.

Commands are exposed in `~/.local/bin`; pipx configures this path for future
shells. For an already-open shell, run `export PATH="$HOME/.local/bin:$PATH"`.
The command also installs pinned Qlty plugins and all three hook stages, including
their environments. It can be rerun after interruption or a pin change. Downloads
and rebuildable caches may use `/tmp`; installed tools and plugins stay persistent.
ESLint uses TypeScript 5.9.3 in its isolated environment; the app compiler remains
unchanged. The backend runs on Python 3.12. Ruff formats single quotes to match
the official Python quote fixer.

Hook installation uses pre-commit migration mode. Existing Git LFS hooks are
preserved; pre-push becomes `pre-push.legacy`. Keep Git LFS installed and do not
use `pre-commit install --overwrite`.

### Restricted or full Codespaces storage

Check `df -h . /tmp` and `docker system df` before validation. The workspace
and Docker image storage can be full even when `/tmp` has space. Relocating
tool caches does not free Docker image storage. Do not prune unrelated images
or remove the persistent `workspace` volume to make checks pass.

For writable host hook caches, temporary files and Buildx client state, use:

```sh
export PRE_COMMIT_HOME=/tmp/empiricml-pre-commit
export BUILDX_CONFIG=/tmp/empiricml-buildx
export npm_config_cache=/tmp/empiricml-npm-cache
export TMPDIR=/tmp/empiricml-hook-tmp
mkdir -p "$PRE_COMMIT_HOME" "$BUILDX_CONFIG" "$npm_config_cache" "$TMPDIR"
```

`BUILDX_CONFIG` relocates client state only; builds still need free Docker storage.
`npm_config_cache` keeps hook plugin downloads off the workspace disk. A dedicated
`TMPDIR` avoids permission failures when `/tmp/qlty` belongs to another user.
Qlty 0.662.0 stores logs, caches and temporary files beneath its user home.
`PRE_COMMIT_HOME` does not fix Qlty's read-only home or a dangling cache symlink.

The following disposable container runs the unchanged toolchain tests using the
installed Qlty 0.662.0, pre-commit 4.7.0 and Commitizen 4.19.3. It uses the
Codespaces pipx and Python installation paths; adjust these mounts if your
installation differs. The repository and installed tools are read-only, while
the container's home and temporary directories are backed by writable `/tmp`.
The first run needs network access to populate the pinned plugin and hook caches.
Keep hook caches separate when changing the Python interpreter used to create them.

```sh
tool_storage=/tmp/empiricml-toolchain
mkdir -p "$tool_storage/root" "$tool_storage/tmp"
docker run --rm --read-only \
  -v "$PWD:/app:ro" -w /app \
  -v "$tool_storage/root:/root" \
  -v "$tool_storage/tmp:/tmp" \
  -v /usr/local/python:/usr/local/python:ro \
  -v "$HOME/.local/share/pipx:$HOME/.local/share/pipx:ro" \
  -v "$HOME/.local/bin:/host-bin:ro" \
  -v "$HOME/.qlty/bin:$HOME/.qlty/bin:ro" \
  -e PRE_COMMIT_HOME=/root/.cache/pre-commit-host-python \
  -e PATH=/host-bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
  mcr.microsoft.com/playwright:v1.64.0-noble \
  sh -c 'qlty --version && pre-commit --version && cz version && node --test scripts/toolchain.integration.test.mjs'
```

If the workspace cannot accept generated files, run `npm ci`, `npm test`,
`npm run typecheck` and `npm run build` in a source copy under `/tmp`, preserving
all test files and configuration. For backend validation, an existing image
with the pinned dependencies can mount current source read-only:

```sh
docker run --rm --read-only --tmpfs /tmp \
  -v "$PWD/backend:/app:ro" -w /app \
  -e DATA_DIR=/tmp/studio-tests -e PYTHONDONTWRITEBYTECODE=1 \
  empiricml-studio-backend \
  sh -c 'alembic upgrade head && pytest -q -o cache_dir=/tmp/pytest-cache'
```

For isolated browser validation, mount the current production build into Nginx
and use a separate temporary database shared by the API and worker. Run the
existing Playwright suite with `E2E_BASE_URL` pointing at that Nginx instance and
`--output /results/run` pointing at a writable results mount. Never run the
empty-workspace browser fixture against the persistent user database.

Temporary directories can inherit ACLs that prevent Nginx from traversing them.
Clear inherited default ACLs on isolated build/data roots before creating their
contents (`setfacl -k <directory>` where available). After building, grant read
and directory traversal access to the generated assets with
`chmod -R a+rX <build-directory>` before mounting them into Nginx. Keep database
and tool-cache directories separate from served assets.

## Commands and hooks

| Command                   | Purpose                                                         |
| ------------------------- | --------------------------------------------------------------- |
| `make install-tools`      | Install pinned CLI tools, Qlty plugins and Git hooks            |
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
and generated output are excluded. Source data remains in scope; production demo records have been removed.

Commitizen reads `package.json` and synchronizes `package-lock.json`. `fix`/`perf` bump
patch, `feat` bumps minor, and breaking changes (`!` or `BREAKING CHANGE:` footer)
bump major, including before 1.0. Other types alone do not trigger a release.
Tags are annotated `v$version`; release commits use
`chore(release): $current_version -> $new_version`. Changelog updates are incremental.
Use a clean, reviewed tree and inspect the preview first. Subsequent releases
use `v0.0.1` as the initial release baseline. The explicit release command creates
the version commit and tag.

The `commit-push-merge-bump` skill defers tagging until its PR has merged. It uses
Commitizen to update the version files and changelog, then creates and pushes an
annotated `v$version` tag at the resulting commit on the target branch. It verifies
that the remote tag matches the manifest and lockfile versions before deleting
the source branch. This workflow does not create a GitHub Release.

## Target transformations, feature selection, and external test evaluation

Regression experiments offer independent target alternatives in the editor.
Each persisted experiment has one optional target transformation.
It applies after feature preprocessing, so target encoders still use original
units. The native EmpiricML `TransformedTargetRegressor` inverts predictions once;
CV metrics, importance, HPO rankings and external-test scores use original units.
Internal early-stopping validation uses transformed targets and never external
validation/test rows. Existing records without `targetTransform` use no transform.

| `targetTransform`  | Training target domain   |
| ------------------ | ------------------------ |
| `null`             | Any finite numeric value |
| `Log1pTarget`      | `y > -1`                 |
| `SquareTarget`     | `y >= 0`                 |
| `SqrtTarget`       | `y >= 0`                 |
| `CubeTarget`       | Any finite numeric value |
| `ReciprocalTarget` | `y != 0`                 |

Overflow before fitting is rejected. Native projection warnings and errors for
predictions outside the invertible range are retained.

Automatic feature selection analyzes the saved folds of the selected completed
experiment and applies native `features_without_importance` before JSON conversion:
features with native mean importance `<= 0` are removed. Undefined values are not
converted to zero. No removal ends at the current experiment; removing every feature
ends without attempting to train a model with no inputs.

Each nonempty reduction creates a new, independent laboratory experiment with
origin and step metadata. Only its name and final features change; model settings,
preprocessing source columns, baseline recipe and target transformation are retained.
The ordinary evaluation path trains/saves its folds, evaluates the test dataset
snapshotted when selection started, and publishes results, checkpoint and progress
in one transaction. Test scores never determine removal. The worker then analyzes
the newly saved models and repeats, without requiring score improvement.

The source detail shows completed steps, removed/retained features, intermediate
experiments and the final outcome. Completed experiments and progress survive
failures and worker restarts; active work is failed/interrupted without automatic
retry. Involved experiments cannot be deleted during selection. Once finished,
generated experiments remain autonomous even if the origin is deleted. Histories
can be filtered by `experimentId`; historical selection results remain readable.

A laboratory may attach one optional external test dataset at creation or later.
It must differ from training, include every original training column and target,
and have compatible types, finite regression targets or known binary labels.
Extra columns and single-class binary tests are accepted; undefined native metrics
remain `null`. Numeric columns are not cast to training integer types. Temporal
tests must strictly follow training; group tests must use disjoint groups. The
association is atomic, idempotent for the same dataset, and immutable thereafter.
Referenced datasets cannot be deleted.

Attach a test dataset from “Aggiungi test set” on the laboratory card, or during
laboratory creation. Once attached, the card shows its name instead of the action.
Every new experiment snapshots the association when submitted, including batches,
baselines and HPO. Existing completed and queued jobs are never backfilled.

After CV, each experiment with a test dataset performs one additional fresh pipeline
refit on laboratory data using `Lab.run_experiment_on_test(store_preds=False)` in
temporary storage. All laboratory metrics use the saved preprocessing, target
transformation, class encoding and experiment settings. The external test never
participates in fitting, feature selection or early stopping. This adds one refit
per experiment. Test results and the native CV checkpoint are published together;
a failed refit fails the job without publishing partial results.

The persisted `result.testEvaluation` contains `datasetId` and metric entries with
`name`, `testScore` and `cvOverfittingPercent`. The latter uses native
`relative_performance(minimize, testScore, cvMean)`: `100 * (T - C) / T` for
minimized metrics and `100 * (C - T) / T` for maximized metrics. Native rounding to
two decimals and negative values are preserved. Undefined/nonfinite scores or a
zero denominator yield `null`. Missing historical fields mean unavailable data.
Native laboratory tables and checkpoints keep their original format; the browser
joins persisted values without computing scores. Manual evaluation endpoints
remain compatible, but their panels and history are no longer in the laboratory UI.
Old manual evaluations are not imported into the summary table.

| API                                                 | Request / result                                |
| --------------------------------------------------- | ----------------------------------------------- |
| `POST /api/v1/projects/{id}/laboratories`           | Optional `testDatasetId`                        |
| `PUT /api/v1/laboratories/{id}/test-dataset`        | `{datasetId}`; replacement conflicts return 409 |
| `POST /api/v1/laboratories/{id}/feature-selections` | `{experimentId, nIters}`; queued job, 202       |
| `GET /api/v1/laboratories/{id}/feature-selections`  | Summary history; optional `experimentId` filter |
| `POST /api/v1/laboratories/{id}/test-evaluations`   | `{experimentId}`; queued job, 202               |
| `GET /api/v1/laboratories/{id}/test-evaluations`    | Summary history; optional `experimentId` filter |
| `GET /api/v1/jobs/{id}`                             | Status and complete result for either analysis  |

Both analyses are experiment children in the persistent sequential queue. Active
jobs protect ancestors from deletion; completed histories cascade with the source.
Restarts interrupt running jobs and preserve queued jobs; failures publish no
partial results. No SQL migration or rewriting of historical records is required.

## Knowledge: Docs, Schema and Notebook

Each project has independent Docs, Schema and Python Notebook collections. Open a card to edit it
below the shared navbar, and return to the collection to restore the selected tab.
Dashboard is a placeholder under Data, after Connections, Dataset and ETL. Resource deletion uses a confirmation dialog;
deleting a project also deletes its documents and diagrams.

Docs uses a visual Markdown editor with headings, bold, italic, strikethrough,
bulleted and numbered lists, quotes, links, inline code and fenced code blocks.
**Upload** accepts a UTF-8 `.md` file (case insensitive, at most 2,000,000 bytes)
as a new document; its filename becomes the separate title. Browser and server
reject invalid UTF-8, binary/control data and recognizable foreign file signatures,
regardless of declared MIME type. Empty files, Unicode, plain text and code blocks
are valid. Markdown has no unique signature, so renamed valid plain text cannot be
distinguished from Markdown. Rejected uploads create nothing and can be reselected.
**Download** downloads the Markdown body without inserting the
title. Unsupported syntax remains literal text; HTML and embedded media are never
executed. Supported links use `https://`, `http://` or `mailto:`. Opening a document
or entering reading mode does not rewrite or save its body. Editing may normalize
Markdown delimiters while preserving supported formatting. Undo/redo applies to
the current editing session. The sheet fills available width. The mode button
shows a pencil while editing and a lock while reading; its tooltip describes the switch.

Schema has three exclusive toolbar modes: lock blocks all edits and navigation;
hand allows pan, zoom and fit but no edits, insertion, deletion or undo/redo;
select allows editing and navigation. Choosing a tool activates it directly.
In select mode, Shift/Ctrl/Cmd-click selects mixed shapes/connections; dragging
empty space box-selects shapes. Space-drag or middle-button drag pans. Only a
single selected element shows its contextual inspector. Drag an element to place it, or click
or activate its button with the keyboard to insert it in the visible center. The
catalog contains text, circles, rectangles, diamonds, straight/curved arrows,
straight/curved lines, square brackets and braces. Seven fixed colors apply to
text and strokes, with subtle shape fills; ivory is the default. Select a shape
to resize it, double-click or press Enter to edit its text, and rotate brackets
with the menu. Circles retain their aspect ratio.

Connections start free. Select one and drag an endpoint near a shape's cardinal
points to attach it, or away to detach it; attachment selectors also support the
keyboard. Drag the middle handle to change a curve. Attached endpoints follow
shape movement and resizing. Deleting a shape leaves its connections detached at
the last position. Delete/Backspace removes the selected canvas elements
immediately, except while typing in a field or dialog. Undo/redo buttons and
Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z (or Ctrl/Cmd+Y) restore session changes; each drag or
resize is one history operation.

Both editors save after 600 ms of inactivity, serialize in-flight writes and keep
newer local edits. Internal navigation waits for saving; pending edits trigger the
browser's close-tab warning. Errors retain local content and offer retry. If
another browser tab saved first, automatic saving stops: save a new copy or
explicitly reload the server version. Resource revisions are checked atomically
in SQLite. Dedicated collection/detail endpoints keep document bodies and
versioned diagram JSON out of workspace polling. Technical canvas nodes are not
persisted.

### Schema PNG charts and interactive snapshots

The chart dialog keeps **Prepara i dati → Configura il grafico → Genera
anteprima → Inserisci nello Schema**. Preparation shares the ETL catalog,
canvas, schema analysis and five-row node previews without publishing a Dataset
or saving an ETL. Generation evaluates the complete ETL output.

Trend, side-by-side Bars, Scatter and Histogram render on the server as
1600 × 1000 PNGs using Matplotlib Agg. Polars selects and transforms the required
columns; individual Series become NumPy arrays. The Schema path does not use
pandas, whole-frame NumPy conversion or observation dictionaries. Trends retain
time ordering and missing-value gaps; bars reject duplicate categories within a
series. Histograms aggregate the full input into 1–100 equal-width bins (default
20). Missing/nonfinite observations are counted. There is no row sampling or
silent truncation. The maximum is 100 combined group/measure series, with an
explicit count and corrective suggestion on failure.

The preview is the final saved image. Insert is enabled only after its image
loads successfully and links that same resource. Edits, errors and obsolete
completions require another valid preview. The previous canvas element remains
until confirmation; closing the dialog never inserts a result. Pan, zoom and
resize preserve the image and its aspect ratio without rerunning generation.
Images load on visibility, decode asynchronously and have immutable HTTP caching.
Canvas reads request summary descriptors; the editor loads the full configuration.

**Tabella** stores the complete ETL output through streaming Parquet writes.
The [TanStack Virtual grid](https://tanstack.com/virtual/latest/docs/introduction)
virtualizes both axes, keeps headers visible and requests at most 200 rows and
20 columns at a time. Sorting and typed filters execute in Polars; the physical
snapshot row index breaks sort ties and identifies full-cell requests. Each table
caches at most five windows; the Schema cache uses a conservative UTF-16 payload
and row-overhead accounting capped at 16 MiB. Row navigation and 250,000-row scroll
segments avoid browser scroll-height limits. Cells open selectable, copyable full
values; values exceeding the inline budget explicitly offer a separate download.

**Pivot** is independent of the ETL Pivot operation. Configure and reorder row
and column dimensions, then select row count, sum, mean, minimum or maximum
measures. Open/close groups, filter, sort and inspect contributing ETL rows.
Details cannot recover rows removed by earlier ETL transformations. Measures
exclude missing/nonfinite values and return null when no valid values remain.
Totals aggregate the relevant original snapshot rows, including means. Queries
window groups and resulting columns without constructing a dense pivot matrix.
Default guardrails are 200 resulting columns (including totals) and 100,000
groups at each requested level; errors suggest filtering or changing dimensions.
**Anteprima sullo snapshot salvato** creates an immutable table/pivot view on the
existing Parquet, without requiring the source datasets. Confirmation replaces
one canvas reference and supports undo/redo. Group navigation and scrolling are
transient consultation state.

Canvas versions and resource versions are independent. `formatVersion: 2`
resources hold PNG or Parquet file descriptors, configuration, the ETL definition,
source versions, generation timestamp and statistics. Files publish durably before
record references. Failed/interrupted jobs remove their partial output. Resources
remain until Schema deletion to preserve undo; copies own independent files.
Legacy JSON snapshots remain readable without migration and load the original
SVG/HTML renderer on demand. Explicit regeneration produces the new resource
format; legacy aggregated tables cannot restore absent source detail.

Generation and reading retain `/diagrams/{id}/charts` and
`/diagrams/{id}/charts/{assetId}`. Additional Schema-scoped routes are:

- `GET .../charts/{assetId}?summary=true` for lightweight canvas descriptors.
- `GET .../charts/{assetId}/image` for immutable PNG delivery.
- `POST .../charts/{assetId}/queries` for row, pivot or full-cell jobs.
- `DELETE .../queries/{queryId}` to cancel a superseded query.
- `GET .../queries/{queryId}/cell` to download a requested large cell.
- `POST .../charts/{assetId}/views` to validate and create an immutable saved view.

The dedicated `notebook-worker` imports no ML training modules. It supervises one
generation subprocess and one query subprocess concurrently, independently of the
ETL preview worker. Job results use the existing polling protocol. Equivalent
queries reuse cached results; cancelled consumers have separate job identities.
Restarted running jobs become interrupted without automatic retries. Existing
assets and the API remain available after a subprocess budget failure.

| Setting                          | Default      | Purpose                                       |
| -------------------------------- | ------------ | --------------------------------------------- |
| `NOTEBOOK_CONTAINER_MEMORY`      | `2g`         | Compose memory and swap ceiling               |
| `NOTEBOOK_PROCESS_MEMORY_BYTES`  | `805306368`  | 768 MiB resident-memory budget per subprocess |
| `NOTEBOOK_TIMEOUT_SECONDS`       | `300`        | Generation deadline                           |
| `NOTEBOOK_QUERY_TIMEOUT_SECONDS` | `30`         | Query/view deadline                           |
| `NOTEBOOK_MAX_SNAPSHOT_BYTES`    | `2147483648` | 2 GiB per snapshot file                       |
| `NOTEBOOK_MIN_FREE_BYTES`        | `1073741824` | Minimum free disk space during generation     |
| `NOTEBOOK_QUERY_CACHE_BYTES`     | `268435456`  | Shared 256 MiB query-result cache             |
| `NOTEBOOK_QUERY_CACHE_SECONDS`   | `600`        | Ten-minute query-result lifetime              |
| `NOTEBOOK_MAX_PIVOT_COLUMNS`     | `200`        | Resulting pivot columns including totals      |
| `NOTEBOOK_MAX_PIVOT_GROUPS`      | `100000`     | Groups per requested hierarchy level          |

Data responses are capped at 1 MiB, reducing the returned window with an explicit
`nextOffset`; full-cell downloads use their separate endpoint and cache budget.
Subprocess supervision checks memory/disk/deadlines every 100 ms; the
[Compose container limit](https://docs.docker.com/reference/compose-file/services/#mem_limit)
is the additional hard memory protection. These are configurable resource budgets,
not fixed input-row limits. Source deletion never removes saved Schema content.

### Persistent laboratory Best and execution controls

`PUT /api/v1/laboratories/{id}/best-experiment` accepts `{experimentId}` and returns
`{bestExperimentId, bestRevision}`. The experiment must belong to that laboratory,
be completed and contain all evaluated folds. Selecting the same Best is
idempotent; changing or deleting it increments the revision. Deletion clears Best
without choosing a replacement. Existing laboratories expose `null` and `0` until
changed; no table migration or historical result rewrite is needed.

`POST /api/v1/laboratories/{id}/experiment-batches` additionally accepts
`executionOptions: {autoUpdateBest, earlyStopping}`. Missing options default to
false and options propagate to every expanded model, baseline and search trial.
The editor shows the two independent checkboxes only while a Best exists, starts
both unchecked on every opening (including copies), and resets them if Best is
removed. Its footer retains experiment counts, preview validation and errors.
These controls are separate from `configuration.earlyStopping` for inner model
training. Enabling either option requires Best at submission and execution start.

Each experiment snapshots the current Best UUID, native ID and revision when the
worker starts it. Later queued jobs can therefore use a newly promoted Best.
CV Early Stopping delegates to native `Lab.run_experiment(compare_against=...)`,
with `auto_mode=False`. It stops once any metric exceeds the laboratory's allowed
worse-fold count. Automatic Best update runs the existing all-metric comparison,
including thresholds or permutation tests, after full CV and successful optional
external evaluation. Undefined/nonfinite comparisons cannot pass. Promotion also
requires the captured revision still to match, preserving intervening manual choices.

An early-stopped experiment has terminal status `stopped` (shown as
“Arrestato anticipatamente”), with reference, reason and evaluated/total fold counts
in `result.execution`. Native partial summaries, details, fold artifacts and the
checkpoint publish atomically. External evaluation is skipped. Stopped runs remain
inspectable, deletable and copyable, but cannot become Best, enter complete
comparisons/analyses or receive best-score highlights. Queue processing continues;
worker recovery preserves committed stopped results. Failed/interrupted work never
publishes its uncommitted results. Existing launch and feature-selection flows
retain their behavior when the new execution options are absent.

`POST /api/v1/projects/{id}/documents/upload` accepts multipart field `file`, returns
the created document with status 201, and returns 422 without creation on validation
failure. Document collection responses remain summary-only.

### Python notebooks and project environments

Knowledge's **Notebook** collection embeds the original Jupyter Notebook 7.6.4
editor, backed by Jupyter Server 2.21.1. **Schema** retains the existing diagram,
PNG chart and interactive snapshot features and their `/diagrams` and
`notebook-chart` contracts. Python notebooks use independent
`/api/v1/projects/{id}/python-notebooks` resources. The workspace poll includes
neither their documents nor environment package inventories.

Create a notebook or upload a standard `.ipynb`. Code cells use Python; Markdown
cells keep native Jupyter editing and rendering. Raw cells and non-Python kernels
are unsupported. Native menus, completion, execution, interrupt and restart remain
available. Saving persists cells, output and metadata as immutable `.ipynb` files
under `workspace:/data/python-notebooks`, with a transactional database revision
pointer. A stale save fails explicitly; reload or use **Salva una copia** to retain
local edits. Returning to Studio waits for a successful save. Imports do not run
code or acquire trusted-output status. The document/output limit is 16 MiB.
The native completion provider allows 30 seconds for cold Jedi responses under
the kernel CPU budget; subsequent requests reuse its warm state.

The kernel name opens **Ambiente del progetto**. Each project shares one persistent
Miniforge Python 3.12 environment across its notebooks, while each notebook has a
separate kernel session and variables. Project creation queues preparation; an
idempotent worker also discovers existing projects. Preparation does not block
Docs, Schema, Data or laboratories. The supported base includes EmpiricML 0.2.3
(imported as `empml`), ipykernel, Polars and Pandas. Server requirements and kernel
requirements are pinned separately in `notebook/`.

Package installation accepts a package name and optional exact version. It builds
and validates a candidate at its final versioned prefix before asking permission
to stop affected kernels and discard their in-memory variables. Cancelling or a
failed installation preserves the active environment. Reset recreates the base
without deleting notebooks or saved output. Packages must have compatible wheels;
arbitrary URLs, paths and shell commands are rejected. `%pip` and `%conda` direct
the user to the environment panel. Active environments are mounted read-only.

The Dataset panel inserts a loading cell without executing it. References include
stable Dataset and version IDs; updates never silently select a newer version.
`studio_data.load_dataset(dataset_id, version_id)` returns a Polars DataFrame;
`format='pandas'` selects Pandas and `studio_data.scan_dataset(...)` returns a
Polars LazyFrame. Available historical versions are read directly from the
project's read-only Parquet mount. Restart the kernel to refresh its manifest
when new versions are published. Missing, unready and foreign Dataset versions
fail explicitly. Analysis does not publish or alter project Datasets.

Code-cell timers distinguish queued, running, completed, failed and interrupted
requests. Durations use kernel/server clocks, excluding queue wait. The browser
refreshes the display every 100 ms; completed timings are saved in notebook
metadata. Reconnection reads active request state from the runtime service;
an unexpectedly terminated kernel shows interruption without a fabricated end
time. No cell is automatically rerun after service failure.

`make up` builds the kernel image before starting the services. The `jupyter`
manager is the only notebook component with Docker control access. Kernel
containers run without privileges or networking, with a read-only system and
project environment, a project-only Dataset mount and bounded temporary work
space. The installer receives only its candidate prefix, without project data,
notebooks or application credentials. A wheel-only downloader has network access;
installation and package import validation run without networking.

The notebook gateway uses a separate browser origin on port **3002**, configurable
with `STUDIO_NOTEBOOK_PORT` or an explicit `STUDIO_NOTEBOOK_ORIGIN`. Keep both the
Studio and Notebook forwarded ports private in Codespaces and authenticate to
both forwarded origins before embedding. The loading view provides **Autorizza
Notebook** and **Riprova apertura** for GitHub's initial access confirmation.
Short-lived launch grants create
project-scoped HttpOnly cookies; native HTTP and WebSocket requests are checked
at the gateway. Studio rejects API requests from the notebook origin. Parent/frame
messages validate both origin and source window.

Default resource controls are `STUDIO_MAX_KERNELS=2`,
`STUDIO_KERNEL_MEMORY=1g`, `STUDIO_KERNEL_CPUS=0.5`,
`STUDIO_KERNEL_IDLE_SECONDS=1800`, `STUDIO_INSTALL_MEMORY=1g`,
`STUDIO_INSTALL_CPUS=0.5`, `STUDIO_INSTALL_TIMEOUT=1200` and
`STUDIO_OUTPUT_BYTES=8388608`. The single installer lane has a separate budget.
Idle culling excludes busy kernels and kernels with connected editors. Kernel
work space is 256 MiB, temporary files 128 MiB, and the shared runtime volume
256 MiB. Saves reserve `STUDIO_NOTEBOOK_MIN_FREE_BYTES=268435456` of free disk;
candidate preparation requires `STUDIO_ENVIRONMENT_MIN_FREE_BYTES=3221225472`.
Allow additional persistent storage for each project's environment and notebook
revisions before enabling Notebook on a large workspace.

Back up the `workspace` and `python-environments` named volumes together while
services are stopped. The `python-runtime` volume contains ephemeral IPC sockets
and active timing state and must not be restored as running sessions. Deleting
notebooks/projects stops their containers and removes their owned storage through
reconciliation. Cleanup is scoped to the Compose instance's labels. `make test`
includes real Docker kernel and environment tests with unique disposable volumes;
`NOTEBOOK_TEST_DOCKER_HOST` can select an isolated local Unix-socket daemon for
that suite without changing the backend test daemon. `STUDIO_DOCKER_SOCKET`
selects the manager socket when using a separate local daemon. Browser fixtures
release their projects after verification.
