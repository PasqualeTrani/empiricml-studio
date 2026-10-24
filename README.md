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
uploaded datasets, fold models and predictions survive restarts.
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

1. Create a project and a laboratory. Upload CSV or Parquet; CSV delimiters are
   detected automatically, with an explicit separator override available.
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
   The optional separate test set starts collapsed; expand it to select or upload
   a dataset. Collapsing it preserves selection, separator and any ongoing upload.
   Laboratory creation waits for uploads to finish.
3. Choose “Nuovo Esperimento” to open the full-page editor below the navbar.
   The laboratory stays mounted, hidden and inactive; returning restores its search,
   sorting, compact mode, selection, scroll position and focus. The editor has four
   numbered sections: Preprocessing, Features, Algorithms and Target Transformations.
   Submission temporarily blocks return and navbar home navigation.
4. The left catalog starts with four categories and spans the metadata and canvas workspace.
   Open a slot's searchable catalog with `+`; the arrow inside its fixed header
   collapses it to a 56 px rail without clearing the category or search. The arrow
   stays accessible while catalog contents scroll; the closed rail retains only
   the reopen button. Empty sections start collapsed; adding or dropping a component expands its section, and copied configurations reveal populated sections. On mobile, the open catalog overlays the canvas. Double-click a card, press Enter, or
   drag its whole surface onto the matching slot. A single click adds nothing.
   For keyboard dragging, use Space, arrows and Space to drop; Escape cancels.
   Transformer and algorithm settings open above the canvas; Confirm applies the changes, while Cancel or
   Escape discards them. Configure native input features, parameters and output
   naming options. Step features appear as searchable toggle cards using the schema
   entering that step: surviving originals and upstream generated columns. Exact
   names and selection order are preserved. Unavailable choices remain removable;
   loading and preview errors are shown without fabricating columns. Advanced model
   parameters include structured JSON values.
   Features and independent regression target alternatives are added directly.
   Feature names, types and generated origins come from the current preview;
   target and technical row identifiers cannot be selected. Duplicate features
   and target alternatives are ignored.
5. Reorder transformers by dragging their whole cards, including with the keyboard.
   Double-click or press Enter to configure an inserted transformer; “Rimuovi
   passaggio” removes it from that dialog. This order is the execution order.
   Configuration dialogs keep focus inside the top dialog; the editor and experiment detail pages allow normal tab navigation. Escape closes dragging or the top configuration dialog first, then returns to the laboratory, restoring
   focus to its opener. The editor cannot close while a launch is submitting.
   Preview runs asynchronously and invalidates downstream schemas after edits,
   removals or reordering; stale responses are ignored.
   Invalid selections remain visible for correction and block launch. Metadata,
   model parameters and view changes do not rerun preprocessing. Zoom supports
   50–200%, reset and fit; drag the canvas background to pan. View state is local.
   Launch requires valid features, at least one algorithm or baseline battery, a
   current preview and valid search settings. The fixed footer remains accessible.
   New editor launches use threshold 0.5 and disabled early stopping, including
   configurations derived from historical experiments. Saved drafts and their
   controls are retired from the frontend; historical backend contracts remain.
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

To create an experiment from a completed result, select its checkbox and click
“Crea da selezionato” beside “Nuovo Esperimento”. Only one source can be selected;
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

The canvas contains numbered Preprocessing, Features, Algorithms and Target
Transformations sections. Transformers, including `SimpleImputer` and `StandardScaler`, are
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
SQLite transaction publishes the completed experiment, native result table and
checkpoint reference. Restarts load only that committed checkpoint, ignoring
unpublished files. Failed or interrupted runs do not publish result rows.
Deletion writes a new checkpoint without deleted rows and preserves the next ID.

Nginx serves the compiled React app and proxies `/api/v1` to FastAPI. API and
frontend are separate containers sharing a loopback network namespace, so only
Nginx port 3000 is published and Codespaces bridge firewall rules do not interfere.
The separately locked worker processes the SQLite queue sequentially. Jobs are
queued, running, completed, failed or interrupted. Worker restart marks running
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
remove only their isolated volume on completion; the review workspace stays empty.
On hosts with Playwright browser dependencies installed, `E2E_LOCAL_BROWSER=1 make test-e2e`
runs Chromium locally while keeping the API, worker and data in the same isolated
Compose project. Set `PLAYWRIGHT_BROWSERS_PATH` to a directory under `/tmp` when
Docker storage is limited. `E2E_SKIP_BUILD=1` reuses images only after verifying
that their sources and dependency versions match the working tree.
For frontend development, `npm ci && npm run dev` starts Vite and proxies `/api`
to port 8000. Production and user review use Docker Compose. Browser screenshots
are emitted under `frontend/test-results/` during the isolated end-to-end suite.

Laboratory creation forms use three columns from 1280px, two from 768px and one
on smaller screens. The experiment page places preprocessing above the predictor,
with four numbered sections and a collapsible catalog. Below 768px the catalog
overlays the workspace and remains reachable from its header toggle. The editor
fills the viewport below the navbar; its footer stays visible while the workspace
scrolls. Projects and project details use a 1440px content width, laboratories
1290px and experiment details 1500px, adapting to the available viewport.
Configuration dialogs remain outside canvas zoom. Long
pipelines scroll inside the canvas. Collapsible parameter details retain inputs.
Laboratory rows contain at most three cards and distribute their full width,
including incomplete rows. Project descriptions are optional; existing descriptions
are preserved. Metadata timestamps display `YYYY-MM-DD HH:mm UTC`; dataset values
and stored timestamp precision are unchanged.

## Project connectors and visual ETLs

Projects contain **Laboratori**, **ETL** and **Connettori** sections. Create a
connector once and reuse it across Extract nodes and ETLs in that project.
Connection settings belong to the connector; SQL queries and file selections
belong to individual Extract nodes. Local source uploads are immutable and
confined to the project. CSV, Parquet, Excel and SQLite uploads use the existing
`MAX_UPLOAD_BYTES` limit. SQLite connectors select an uploaded database file.

The connector catalog includes local files, generic SQL, PostgreSQL, MySQL,
SQL Server, SQLite, Oracle, Redshift, BigQuery, Snowflake, Databricks and S3.
For generic SQL, specify a ConnectorX URI and a matching supported dialect
(`postgres`, `mysql`, `tsql` or `oracle`). Redshift uses the PostgreSQL cursor
protocol. BigQuery, Snowflake and Databricks use their official clients; SQLite
uses a read-only SQLite connection. Use database accounts with read-only grants:
dialect-aware query validation supplements database permissions. Connection tests
run through the persistent queue. Cloud adapter unit tests use simulated clients
and do not verify access to a live service.

Passwords, tokens, service-account JSON, private keys and complete database URIs
are encrypted with a local Fernet key in the persistent volume. APIs expose only
configured-secret names. Preserve `connector.key` together with workspace backups;
losing it makes saved credentials unreadable. Leaving a secret untouched on edit
preserves it; explicitly clearing the field removes it. S3 paths are relative to
the connector's configured bucket and allowed prefix.

The full-page editor offers typed visual controls for column selection, renaming,
casts, recursive filters and calculations, null handling, text and dates, row
operations, joins, unions, aggregation, pivot/unpivot, list expansion and windows.
Only SQL Extract nodes accept SQL text. Add nodes with the catalog selector and
connect them by dragging handles or using the keyboard-accessible input selectors.
Joins distinguish left/right inputs. Ordered operations require explicit ordering
columns; pivots require explicit output values. Learned training transformations
such as scalers and encoders remain in laboratory pipelines.

Save incomplete drafts with **Salva bozza**. Execution requires an acyclic graph
with valid inputs and one output that depends on every node. **Anteprima** computes
the selected node's actual first five result rows, including complete joins and
aggregations; source inputs are never sampled before transformation. Editing makes
a previous preview stale, and obsolete responses cannot replace newer requests.

**Esegui ETL** saves and snapshots the current definition and connectors. The worker
executes ETL runs, previews and connection tests in a supervised subprocess.
`ETL_TIMEOUT_SECONDS` defaults to 300; `ETL_EXTERNAL_TIMEOUT_SECONDS` defaults to 60
for drivers exposing request timeouts. The subprocess deadline also bounds drivers
without that capability. The worker shares the API network namespace. Restarts
interrupt running jobs without retrying; queued snapshots survive. Only one full
run of an ETL may be active at once.

CSV and Parquet scans remain lazy; database and Excel reads materialize before
returning a LazyFrame. Lazy execution does not promise streaming for every source
or transformation. Polars writes a temporary Parquet and validates its schema and
row count before publication. The dataset record, completed job and latest-result
pointer publish in one SQLite transaction. Failed runs preserve the last valid
result. Each success has an immutable path under `etl-results/<etl>/<run>/` and a
normalized `name-etl-data.parquet` basename shown before execution. Renaming only
affects future runs. History provides download links for every successful run.

Laboratory creation and external test-set selection offer the project's latest
successful nonempty ETL datasets alongside uploads. The selected `datasetId` is
captured explicitly and remains fixed after later ETL runs, including runs after
experiments have started. Zero-row outputs with valid schemas remain downloadable.
Referenced connectors and ETLs whose results are used by laboratories cannot be
deleted. Project deletion evaluates its internal dependencies together and remains
blocked by active jobs. Legacy UUID-named dataset files remain readable.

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
The backend runs on Python 3.12. Ruff
formats single quotes to match the official Python quote fixer.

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
Qlty 0.651.0 stores logs, caches and temporary files beneath its user home.
`PRE_COMMIT_HOME` does not fix Qlty's read-only home or a dangling cache symlink.

The following disposable container runs the unchanged toolchain tests using the
installed Qlty 0.651.0, pre-commit 4.6.2 and Commitizen 4.19.2. It uses the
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
