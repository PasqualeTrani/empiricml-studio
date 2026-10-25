# Codebase Goal

EmpiricML Studio runs persistent tabular regression and binary classification experiments on CPU.

# Instructions

Follow AGENTS.md. Write repository content in English; preserve the existing Italian product interface. Leave changes uncommitted unless explicitly requested otherwise.

Development and user review take place in GitHub Codespaces. Leave the application running, verify port forwarding, and provide the forwarded HTTPS preview URL.

Start with `make up` or `docker compose up -d --wait --build` so existing images are rebuilt from current sources; plain `docker compose up` can serve an older application. No local Node/Python installation, environment file, or manual database initialization is required. Verify served asset hashes against the new build. Keep forwarded ports private. `docker compose down` preserves user data.

Before creating any plan, check the [EmpiricML repository](https://github.com/PasqualeTrani/EmpiricML) - used by the backend. Say to the user you're checking the official repo.

# Technical Decisions and Rationale

Antigravity CLI replaces Gemini CLI. Keep skills and settings in the repository: `.agents/skills` mirrors `.codex/skills` byte for byte, and `.agents/antigravity-cli/settings.json` is the active configuration. The Codespace's `~/.gemini/antigravity-cli` directory links to that repository profile; `agy` has no native project settings discovery. Link the directory, not the file, because atomic settings rewrites replace file symlinks. This profile also applies when launching from other folders in this Codespace. Runtime profile files are ignored. Keep `AGENTS.md` as shared instructions and native terminal sandboxing enabled. The user explicitly authorized persistent `agentMode: "auto"` for automatic workspace edits and routine commands, with review for actions classified as risky or irreversible. Default-valued settings disappear from JSON during normalization. No MCP servers are configured.

`studio/api.py` owns HTTP routes and transaction boundaries. Laboratory creation, experiment/preview submission and record deletion live in `laboratories.py`, `jobs.py` and `deletion.py`; they use the caller's session without committing. Experiment submission validates and normalizes constructors before insertion; previews allow incomplete steps.

Unused AI Studio/Gemini environment setup, metadata, dependencies and the researcher avatar are retired. The application requires no AI Studio credentials.

Frontend sources/assets are in `frontend/src/`, with frontend configs and browser tests in `frontend/`. Build output is `frontend/dist/`. Keep one root npm manifest/lockfile and existing npm/Make entry points.

EmpiricML 0.2.3 `Lab.run_experiment` owns evaluation. `Laboratory.results` preserves the ordered schema and rows of `lab.results`; experiment details come from `lab.results_details`. Never recompute native aggregates in the API or UI. Encode nonfinite values as null and timestamps as UTC.

`WorkspaceLab` customizes artifact storage only. UUID paths map native numeric experiment IDs to application jobs. Atomic versioned checkpoint files are published with result tables and completed jobs in one SQLite transaction. Restore only the committed checkpoint; failed/interrupted runs publish no rows. Deletions checkpoint filtered native tables without reusing IDs.

Nginx serves the Vite build and proxies relative `/api/v1` requests to FastAPI. API and frontend containers share a loopback network namespace because inter-container bridge traffic can be unavailable in Codespaces. Only the Nginx port 3000 is published. SQLAlchemy/SQLite WAL, Alembic and a named volume persist the workspace, datasets and artifacts.

The main worker handles long jobs; a separately locked preview worker owns only ETL previews, with independent heartbeat and recovery. Restarts mark running jobs interrupted without retrying; queued jobs survive. Active jobs block deletion. Laboratory dataset and evaluation protocol are immutable.

No demo records or simulated scores are shipped. The legacy browser workspace key is removed while the theme is preserved. The full-page editor composes independent algorithm cards (including repeated models), an optional ten-recipe native baseline battery, shared preprocessing/features and independent target alternatives. Batch validation and job insertion are atomic; failures remain independent in the sequential worker.

Pipelines contain ordered, repeatable native EmpiricML transformers and explicit parameters. Each new model and transformer feature list starts empty. Model features may reference generated columns; they are selected after transformations. Preview fits temporary transformers only on the first training partition. The native Pipeline estimator recreates them per fit and validates schema, protected target and row identity at every step.

EmpiricML 0.2.3, XGBoost 3.4.1, LightGBM 4.7.0 and CatBoost 1.2.10 are pinned with a hashed Python lockfile. Native defaults apply unless explicitly overridden; CPU and thread limits are enforced. Historical/API early stopping uses an internal training partition, respecting classes, groups or time. The outer fold is reserved for evaluation; native training scores evaluate the complete outer training partition. Probability and class metrics have explicit routing; paired permutation tests use EmpiricML.

Commitizen 4.19.2 manages SemVer through the npm provider. pre-commit migration mode preserves Git LFS hooks. Qlty 0.651.0 uses pinned plugins; maintainability thresholds remain unchanged and the SARIF gate rejects findings and scanner errors.

Keep a top-level heading in CHANGELOG.md. Markdownlint checks duplicate headings among siblings so Commitizen can repeat category headings under different versions.

Only native EmpiricML metric and CV catalogs are supported. The backend owns metric problem/direction metadata and validation parameters. Removed saved protocols remain readable and must fail new execution explicitly. Preserve native undefined values as JSON null; unevaluable comparisons cannot pass.

Display metadata timestamps as `YYYY-MM-DD HH:mm UTC` with UTC only at the end of the value; keep full ISO precision in APIs and sorting, and never format dataset columns this way.

Progressive preview returns completed schemas and `blockedStep` for an incomplete or failing step. Reuse only schemas from the unchanged pipeline prefix; ignore obsolete responses. Preview requests depend on steps and training partition settings, not model parameters or experiment metadata. Feature selectors preserve exact names, ordered selections and invalid choices for correction.

The backend catalog supplies transformers, target transforms and all ten native baseline families. The experiment canvas uses @dnd-kit/react 0.5.0 and opens empty as a page below the shared navbar; the mounted laboratory is hidden and inert. Preprocessing order is execution order; stable step IDs survive reordering. Algorithm and transformer edits stay local to focus-trapped dialogs until confirmation. Only configuration/confirmation dialogs trap focus. Dragging consumes Escape first, then nested dialogs, then the page returns to the laboratory. Submitting blocks editor dismissal and navbar home navigation.

The experiment editor fills the viewport below the navbar with a persistent footer. Its catalog starts with four categories, has an internal fixed header arrow and collapses to a 56 px rail, preserving category/search and keyboard focus. Open catalogs overlay the canvas below 768 px; closed rails participate in layout. Four numbered sections start collapsed, expand on addition/drop and reveal copied content; View holds zoom/pan controls. Catalog and transformer cards use full-surface dragging, double-click/Enter activation and Space/arrow keyboard dragging. Existing transformers are removed from their configuration dialog. Step feature cards use the incoming schema, preserve exact ordered selections and keep unavailable selections removable. Feature names remain exact; target and technical row identity are excluded. Zoom/pan are local view state. The baseline battery coexists with manual cards and is removed as a group. Native baseline recipes remain per-fold after common transformations and feature selection.

The experiment editor has no saved draft calls or controls, model notes, threshold or early-stopping controls. Every new editor launch, including derived configurations, forces threshold 0.5 and early stopping off. Historical backend settings and endpoints remain compatible. The editor starts with no algorithm cards and requires at least one manual configuration or baseline battery. Copied baseline recipes retain fixed parameters until the algorithm changes. Browser fixtures use the isolated Compose project/volume, never the review workspace.

SVC requires probability=True (extra calibration cost, deprecated in pinned scikit-learn 1.9.1). Binary class_weight dictionaries refer to encoded 0/1 labels. Precomputed kernels/distances are unsupported. Only the four boosting families support application early stopping; HistGradientBoosting uses external X_val/y_val after the inner split, never a native random split. MLP validation stopping is disabled; convergence settings remain configurable. Fitted iteration metadata is nullable; never synthesize a best iteration.

Temporal comparisons must use Polars `str.to_datetime()` for string dates, matching pinned EmpiricML. Preserve original rows/values and keep equal timestamps together in early stopping. Historical time-based results require rerunning, not rewriting.

Serialize experiment class metadata through `json_safe` before publishing jobs and checkpoints; binary labels can be native dates or datetimes.

Native result rows use experiment/fold identity as React keys; sorting when metric metadata arrives must preserve the focused experiment.

Workspace refreshes accept completions newer than the last applied completion, allowing progress while another poll is pending. Comparison requests belong to their selections and laboratory; invalidate on changes and cleanup, and guard results, errors and busy state together.

The commit-push-merge-bump skill must publish an annotated `v$version` tag at the verified resulting commit on the target branch after merge, matching `package.json` and `package-lock.json`. Verify the remote tag before branch cleanup; do not publish GitHub Releases.

New project descriptions default to an empty string; omit empty description paragraphs and preserve previously saved descriptions. Laboratory cards share each row equally, including incomplete rows, with at most three cards.

ExperimentComposition is separate from persisted single configurations. Parameters explicitly use Default (omitted), fixed typed values or candidate lists; retain null, false, zero, empty strings and structured values. `POST experiment-batches` validates all expanded configurations before publishing any jobs in one transaction, without schema migration. Batch metadata identifies the source card and overall position; historical endpoints remain compatible.

Batch count is sum of algorithm trials (including ten baseline recipes) times target alternatives, capped at 256 overall. Empty target selection implies original only; otherwise original requires explicit null. Binary laboratories accept original only. Native `generate_params_list` caps theoretical search spaces at 10,000; sample Random once per algorithm and reuse trials across targets, preserving algorithm/target/trial order. Each search/target pair has its own HPO launch. New editor launches, including derived configurations, send `primaryMetric: null`; absent/null API metrics yield `best: null` without falling back to the first laboratory metric. Explicit valid API metrics and historical selections retain native `select_hpo_best` summaries. All laboratory metrics are still evaluated; the laboratory HPO panel and metric selector are retired. Never silently reduce trials.

Feature analysis actions use the completed experiment selected above the laboratory table and open a confirmation dialog (first metric, 5 permutations by default, 1–100). Experiment details contain only importance history and omit trained-model/technical sections. New jobs carry `analysisMode: saved-folds`; unmarked queued jobs keep the historical refitting path without migration. `SavedImportancePipeline` loads each `fold-N.joblib` at the native fit boundary; preprocessing/predictors are never fitted. Restore original data/partitions from the committed checkpoint and validate identity, configuration and fold counts. Missing/incompatible artifacts fail without fallback. Legacy artifacts without predictors are allowed only without target transformation. Preserve native fold values, finite means, negatives/nulls and source artifacts/checkpoints.

Target transformations wrap the model training adapter after feature preprocessing; target encoders use original targets. Native inversion is shared by CV, importance, selection and test refits, and stored in new fold artifacts. Old predictors fall back to the original model path.

Feature selection applies native `features_without_importance` before JSON conversion to saved-fold analyses. Each nonempty reduction creates an independent experiment preserving all settings and preprocessing source columns, with origin/step metadata. Use normal evaluation and atomically publish each completed experiment, checkpoint and progress; reread the laboratory between steps. Snapshot the test dataset at selection submission; test scores never drive removal. Stop on no removal or all removed. Completed work survives failures/restarts, active jobs become failed/interrupted without retry, and active selections protect generated experiments from deletion. Generated experiments survive deletion of their origin after completion.

Each laboratory can attach one immutable external test dataset at creation or from its project card, using atomic SQLite JSON updates. Every experiment snapshots `testDatasetId` at submission (single, batch, baseline and HPO); older and already queued jobs are never backfilled. After CV, one isolated native refit with `store_preds=False` evaluates every metric using the saved pipeline/target/class settings. External rows never enter fitting or early stopping. `result.testEvaluation` and the native checkpoint publish atomically; failures publish neither. CV overfitting uses native `relative_performance(minimize, testScore, cvMean)`, preserving two-decimal rounding, negative values and nulls. Native tables/checkpoints remain unchanged; manual endpoints remain compatible without importing their old results.

Experiment summaries hide training scores (retained in fold details), and show CV, overfitting, external test and CV overfitting per metric, with standard deviation and other native columns in the expanded view. Missing test values are empty cells. The keyboard-accessible compact toggle starts off on each laboratory visit and survives polling; hiding the sorted column resets to numeric ID descending, which is also the initial laboratory ordering. Attachment and manual final-evaluation panels are retired from the laboratory page.

Laboratory creation uses date-only TimeSeriesSplit windows with stable row IDs, serialized as `[trainStart, trainEnd, validationStart, validationEnd]` strings in `YYYY-MM-DD` without timezone conversion. Starts are inclusive and ends exclusive; adjacent training/validation ranges and overlaps across windows are allowed. Preserve windows across CV changes and reset them for a new creation. UI alpha is a percentage (default 5), converted to a fraction only in the request payload. Percentage summaries use saved `thresholdPercent`, including zero, with legacy description fallback.

Inputs, selects and textareas use a shared 2px theme-colored focus outline with a negative offset so local scrolling cannot clip its edges. Keep field-specific outer focus rings out of components; other controls retain their indicators.

Experiment pages use internal React navigation without new URLs or a router. `useExperimentPages` owns editor/detail transitions, submission blocking and laboratory scroll/focus restoration; keep the laboratory mounted to preserve query, sort, compact mode and selection. `redesign.css` defines shared green surfaces, turquoise borders and responsive page widths; use existing theme tokens for dialogs too. Projects have functional grid/list layouts, explicit card buttons, workspace totals and laboratory name chips. Shared empty states, loading placeholders and editor progress indicators coexist with full-page navigation. Detail analyses retain importance history only; nonnegative importance charts use a left origin, negative values a divergent axis.

Completed experiment rows offer single UUID selection, independent of filtering, sorting and polling. “Crea da selezionato” deep-copies the saved resolved configuration into the existing editor; HPO/batch trials remain single configurations and baseline recipes stay fixed. Copies have no persistent source relationship and retain current launch defaults and laboratory test-dataset rules.

Project and laboratory card surfaces are noninteractive; only “Visualizza dettagli” opens them. Visible delete actions require exact lowercase `delete`, await the request, prevent duplicates and retain failures for retry. Use the shared modal focus trap with initial Cancel focus and return to an existing control.

Laboratory source actions remain visible but disabled without a completed selection. Selection launches stay in the laboratory and use its existing queue/results. Experiment details show configuration first, omit batch/baseline sections and selection UI, and retain importance results/history. Importance starts only after verified empty history or latest failure/interruption; accepted job IDs override lagging history, and history errors never enable submission.

Project connectors own access settings; project Datasets own read-only SQL queries or relative file paths with explicit formats. Database connectors use host/port/user/password/database (Oracle service), building encoded URIs internally. S3 requires access key ID and secret access key, with no session token. Local file connectors select a folder on the user’s PC with File System Access pickers; retain directory handles in browser IndexedDB. Dataset file selection starts in that folder and rejects files outside it. Manual refresh rereads the selected file and transfers only that file (256 MiB maximum) into a job-owned temporary snapshot. Require HTTPS/localhost and compatible browsers; handle cancelled pickers, renewed permissions and missing handles/files explicitly. SQLite and existing server-folder connectors retain the read-only `/sources` mount (`STUDIO_SOURCE_DIR`, default `./sources`); it is not the user’s PC. Resolve symlinks before checking server directory confinement. Never delete external source files. Secrets remain Fernet-encrypted; preserve `connector.key` with backups.

Project Datasets have one current version and retain immutable `dataset` children until deletion. Manual refreshes snapshot source settings and credentials; one refresh per Dataset, no automatic downstream runs. Files live under `projects/<stable-project-key>/datasets/<stable-dataset-key>/versions/<version-id>/`. Temporary Parquet validation precedes atomic publication of version, pointer and job. Failed/interrupted jobs preserve the previous version. Laboratories/test sets pin nonempty versions belonging strictly to their project; global uploads are retired; browser file transfers are scoped to a connector and project Dataset.

ETL definitions use version 2; Extract parameters contain only `datasetId` referencing a project Dataset. Submissions snapshot current input versions and all Extract reads use local `scan_parquet()`. Each ETL owns one reusable output Dataset. Graphs retain stable node/edge IDs, explicit join ports, positions and an output node inferred automatically from the terminal DAG sink (`resolveOutputNode`). The ETL editor uses a collapsible drag-and-drop lateral catalog (`EtlCatalog`) without a right-hand node column: adding a node or double-clicking a canvas card opens a focus-trapped modal dialog (`CanvasDialog`) keeping edits local until confirmation. Canvas cards display only the user-assigned node label and 8 perimeter handles (`top`, `top-right`, `right`, `bottom-right`, `bottom`, `bottom-left`, `left`, `top-left`) with React Flow `ConnectionMode.Loose`, hidden attribution (`proOptions.hideAttribution`), a read-only details popup on mouse hover, and immediate node/edge deletion via right-click context menu or `Delete`/`Backspace` on the selected element. Raw node UUIDs are hidden across dialogs, previews and error messages. Incomplete drafts are allowed; execution requires all nodes to reach the selected output. The visual catalog compiles to Polars LazyFrames; source database/Excel reads materialize only during Dataset refreshes. Joins expose only `how`, `leftOn`, `rightOn` and `coalesce`, relying on Polars defaults for `suffix`, `validate`, `strategy`, `tolerance`, `by` and `asof` key sorting. Ordered operations require explicit order columns and pivot output values must be declared.

ETL runs, previews, Dataset refreshes and connector tests run in supervised subprocesses with configurable deadlines. Worker networking shares the API namespace. Each worker claims and recovers only its assigned job kinds. Dataset readers use `dataset_path`, including ID-only callers. Zero-row versions are downloadable and valid ETL inputs, but cannot create laboratories. Preview results become invalid when their graph or source versions change.

# Errors to Avoid

In this Codespace, existing Docker images and snapshots belong to the standalone containerd store at `/var/lib/containerd`. When restarting daemons manually, start containerd first and pass `--containerd /run/containerd/containerd.sock` to dockerd. Omitting it selects a different store and produces missing snapshot/blob errors despite intact images. Preserve `/var/lib/docker/volumes`; do not prune storage to fix this mismatch.

Cloning alone does not activate Antigravity settings. After installing the CLI and Node.js, run `node scripts/setup-antigravity.mjs` on each machine with `agy` closed. It links the repo profile using a Windows junction or POSIX symlink, preserves an existing ordinary profile in a backup, and refuses links to other clones. Login and trust remain machine-local. Windows `auto` requires CLI 1.4.4+ and Windows 11 24H2 with the August 2026 update or newer. Do not promise identical OS behavior or commit runtime profile files.

The user has Google AI Pro and wants subscription-based terminal access, not API-key billing. Google's [June 18, 2026 announcement](https://github.com/google-gemini/gemini-cli/discussions/28017) ended Gemini CLI service for personal Free/Pro/Ultra accounts and directs them to Antigravity CLI. Older Gemini authentication/quota pages still describe the retired access; do not treat them as proof of current entitlement. Do not keep forcing `oauth-personal` or repeating verification as a solution for Pro access in Gemini CLI.

Reaching an OAuth URL/code prompt proves only that login started. Verify completed authentication, credential persistence after restart and an actual model response before calling CLI access fixed. Gemini CLI 0.65.0 already includes authentication-loop fixes; missing `oauth_creds.json` alone does not establish whether exchange failed or another process removed credentials.

Gemini CLI 0.65.0's full-process Docker sandbox recreates a temporary `.gemini` directory on relaunch, losing folder trust, terminal onboarding state and authentication selection. `--skip-trust` only bypasses the first symptom; selecting Google login can still loop. Use native per-tool sandboxing so authentication and onboarding state persist on the host, and verify workspace writes succeed while writes outside the workspace are denied.

Controlled React Flow nodes must retain transient measured dimensions and process empty change batches so fitView can finish. Keep this geometry out of persisted ETL definitions; verify fitting after node additions and mobile resizing.

Deleting `node_modules` breaks an active Vite server. Restore dependencies before restarting it; `npm run dev` alone does not start the API or worker. A forwarded port can still return application errors, so verify both the rendered page and `/api/v1/health`.

Use a normal flex container for the experiment workspace; a flex fieldset can overflow its allocated height and cover the fixed footer in Chromium. Disable the workspace with inert while submitting.

Keep View controls in normal flow. Absolutely positioning them outside the canvas can prevent Chromium from updating the scaled content's scroll extents, leaving controls unreachable at 200% zoom.

Before reusing a Docker image for source-mounted checks, compare installed dependency versions with the lockfile. The image tag alone does not prove it contains the currently pinned EmpiricML version. Compose frontend tags are project-specific: rebuilding the review image does not update `empiricml-e2e-frontend`. Run browser tests with their build enabled after source changes; verify served asset hashes before reusing images. Keep temporary Docker storage under `/tmp` when the workspace lacks room for browser images.

Temporary Docker storage can inherit default ACLs that remove directory traversal. Clear inherited default ACLs in isolated build/data roots before creating containers; grant read and directory traversal access to generated assets mounted into Nginx. Normalize permissions again after copying assets into the runtime image. Verify JavaScript/CSS content types and render the forwarded HTTPS page in a browser; an HTML 200 and API health alone do not prove the UI works.

Use `PRE_COMMIT_HOME=/tmp/empiricml-pre-commit` for a writable host hook cache and `BUILDX_CONFIG=/tmp/empiricml-buildx` for Buildx client state. Neither resolves full workspace/Docker image storage; use `/tmp` for isolated validation and never prune unrelated images or user volumes. ENOSPC can leave formatter outputs truncated; inspect file sizes and diffs before retrying.

For host hooks, set `npm_config_cache=/tmp/empiricml-npm-cache` and `TMPDIR=/tmp/empiricml-hook-tmp`, creating both directories first. Plugin installation otherwise fills the workspace through npm's default cache; a shared `/tmp/qlty` owned by another user can block formatting.

Qlty 0.651.0 stores logs, caches and temporary files beneath its user home. A dangling `~/.qlty/cache` symlink causes `File exists (os error 17)`; restore its missing target directory before running hooks. With a read-only home, use a disposable container with writable home and temporary mounts backed by `/tmp` (README). Keep toolchain test source read-only; pass new/moved quality-check paths explicitly and retain the SARIF gate.

Trivy's `~/.cache/trivy` may also point to a missing `/tmp/empiricml-release-cache/trivy` directory. Restore that target if database downloads fail with `mkdir .../.cache/trivy: file exists`; retain database updates and the dependency hook. Keep the full database under `/tmp` and verify its actual path in scanner logs: the Qlty driver can ignore a shell `TRIVY_CACHE_DIR` override.

Providing only localhost does not make the application available for user review; verify and provide the forwarded HTTPS URL.

Do not reuse preview-fitted transformers during training, select model features automatically, trim feature names, fabricate missing columns, or fit transformations on evaluation rows. Native model defaults may include NaN; convert nonfinite metadata to JSON null.

Do not assume the prototype's transformer names match EmpiricML. Derive the catalog from the pinned public constructors. Preserve types and categorical columns at model boundaries.

Do not overwrite Git LFS hooks, exclude source data from quality checks, or assume Qlty --all includes untracked files. Use explicit file paths for new files. Git metadata and home caches may be read-only in managed sessions; report blocked checks accurately.

Do not restore direct esbuild: it conflicts with Vite's peer range. npm ci works without legacy peer resolution. Verify version bumps in isolated fixtures.

A missing current-version tag makes Commitizen's default bump prompt and incremental changelog fail. Check local and remote tags, then use a verified previous release commit as the changelog baseline with a temporary configuration, preserving existing entries. Never recreate a conflicting tag or treat missing tags as a first release.

Commitizen's `--allow-no-commit` does not allow incremental changelog generation when no commits follow the current release tag. Commit pending implementation changes before the release bump in that case; include both commits in the same PR.
