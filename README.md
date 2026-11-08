# EmpiricML Studio

A private workspace for tabular regression and binary classification experiments
on CPU, using EmpiricML, scikit-learn, XGBoost, LightGBM and CatBoost.
The interface is in Italian and uses a single dark theme.

Each project has three sections:

- **Data:** connections, versioned Datasets, visual ETL pipelines and dashboards.
- **Machine Learning:** laboratories, experiments, comparisons and results.
- **Knowledge:** Docs, Schema and Python Notebook collections.

Studio runs a React frontend, FastAPI backend, background workers and Jupyter
services through Docker Compose. SQLite and named volumes preserve your work.

## Quick start

Prerequisites: a cloned repository, Docker with Compose v2, and Make.
Run commands from the repository root. The container setup needs no local
Node.js/Python installation, `.env` file or manual database initialization.
Allow disk space for images, datasets, artifacts and project Python environments.

```sh
make up
```

This builds the Python kernel image, rebuilds application images and starts the
services in the background, waiting for health checks. The first build downloads
dependencies and takes longer; subsequent builds reuse cached layers.

In GitHub Codespaces, forward ports **3000** (Studio) and **3002** (Notebook)
from the Ports panel and keep both **Private**. Open Studio's HTTPS preview:

```text
https://<codespace>-3000.<forwarding-domain>
```

The values come from `CODESPACE_NAME` and
`GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN`. Authenticate to both forwarded origins
with GitHub. When opening Notebook for the first time, use its authorization
link and retry opening after granting access. Locally, open
`http://localhost:3000`; the notebook gateway uses port 3002.

Stop services without deleting persistent volumes:

```sh
make down
```

## Main workflow

1. Create a project and open **Data**. Upload a CSV/Parquet Dataset or configure
   a connection. Local connector files belong in `sources/`, mounted read-only.
2. Build an ETL from the node catalog when data needs preparation. Configure
   transformations, inspect previews and publish a Dataset version.
3. Open **Machine Learning** and create a laboratory. Select the Dataset,
   prediction target, validation protocol and metrics; optionally attach an
   external test Dataset. The laboratory's training data and protocol are fixed.
4. Create an experiment. Add preprocessing, features, algorithms and target
   transformations from the catalog. Launch individual configurations, baseline
   models or hyperparameter searches and follow their queued/running status.
5. Inspect completed results, compare experiments and select a laboratory Best.
   Available follow-up actions reuse a configuration as a draft, calculate
   feature importance and perform automatic feature selection.
6. Deploy a completed experiment with training/inference ETLs and cron schedules.
   Manage models, runs, pauses and removal from **Pannello di Controllo**.

Results include cross-validation scores, fold details and external test scores
when configured. Undefined scores remain empty. Failed/interrupted jobs expose
errors; partially evaluated, early-stopped experiments cannot become Best.
Restarting services interrupts active jobs without automatically retrying them;
queued jobs remain queued. Schedules require the installation to remain running;
missed occurrences during shutdown are skipped. Refreshes recursively update sources
and ETLs; files from your PC use their last uploaded version. Deployment schedules
replace only the main ETLs’ autonomous schedules; pausing does not restore them.
Dataset previews switch versions explicitly. History defaults on. Disabling it removes only unprotected old snapshots;
ML provenance and open sessions retain required versions, which can grow storage.

Dashboards offer pages, charts, KPI, tables, pivots, formulas and page filters.
Category filters offer searchable dropdowns or buttons with **Altri valori** pagination.
Selected values use OR within a filter and AND across filters; reopening resets them.
Changes autosave. Saved dashboards open locked; **Aggiorna dati** refreshes snapshots.
Queries run in an isolated process; see [dashboard limits](backend/studio/dashboard/worker.py).
Deletion requires confirmation and may be blocked by jobs or dependencies.

### Knowledge

- **Docs:** write project notes with rich-text controls, stored as Markdown;
  upload or download `.md` files.
- **Schema:** arrange shapes, text, connections and uploaded PNG/JPEG images
  (10 MiB and 25 million pixels maximum). Images retain their aspect ratio.
  Wheel zooms in Select/Hand. Box-select mixed groups; each drag or deletion has one undo.
- **Notebook:** create or upload `.ipynb` files in the native Jupyter editor;
  run Python cells and save their code, output and metadata.

Notebooks in one project share a persistent Python environment, with separate
kernel variables per notebook. Open the environment panel from the kernel name
to manage packages. Environment changes ask before stopping affected kernels.
Kernel execution has no network access; use the environment panel for packages.
EDA belongs in Jupyter. Upgrading removes all previous Schema charts, tables,
pivots and their jobs; restoring them requires a pre-upgrade backup. `make up`
stops old workers before migrating. Shape geometry and connections are preserved.

ETL **Funzione Custom** accepts one or more ordered `pl.LazyFrame` inputs and must
return one `pl.LazyFrame`. Select inputs before editing Python; `pl` is available
without imports. Input changes require recreating the node. **Formatta codice**
uses Ruff without execution. Custom graphs run in temporary containers with no
network or project environments (1 GiB RAM, one CPU, 300 seconds by default).

## Essential commands

| Command              | Purpose                                                    |
| -------------------- | ---------------------------------------------------------- |
| `make up`            | Build kernel/application images and start services         |
| `make down`          | Stop services, retaining named volumes                     |
| `make logs`          | Follow service logs                                        |
| `make build`         | Build application and kernel images without starting       |
| `docker compose ps`  | Inspect service status                                     |
| `make install-tools` | Install pinned quality tools, plugins and Git hooks        |
| `npm ci`             | Install frontend dependencies from the lockfile            |
| `npm run dev`        | Start Vite; requires a separate API on port 8000           |
| `npm run build`      | Build the notebook extension and production frontend       |
| `npm run typecheck`  | Check frontend TypeScript types                            |
| `npm run hooks:run`  | Run pre-commit checks on all tracked files                 |
| `npm run quality`    | Check formatting, lint and maintainability                 |
| `npm run format`     | Apply configured formatters                                |
| `npm run security`   | Scan dependency vulnerabilities                            |
| `make check`         | Run quality, types, build, security and Compose validation |
| `npm test`           | Run Node and frontend unit/component tests                 |
| `make test`          | Run frontend, toolchain, backend and Docker notebook tests |
| `make test-e2e`      | Run the isolated browser suite                             |

Local development needs Node.js/npm; the frontend image defines its Node version.
See [tool pins](scripts/tool-versions.json) and the [installer](scripts/install-tools.mjs).
Use a free port for Vite if Compose already owns 3000. Vite alone does not start
backend workers or Jupyter. Browser tests use a separate Compose project;
never point their empty-workspace fixtures at your persistent workspace.

## Repository layout

```text
frontend/src/        React application, assets and colocated tests
frontend/tests/      Browser tests and shared test setup
frontend/            HTML and frontend tool configuration
backend/             API, workers, migrations and backend tests
notebook/            Jupyter integration, extension and dependency pins
scripts/             Tool installation, quality, builds and verification
sources/             User-provided local connector files
Dockerfile paths:    backend/Dockerfile and docker/*.Dockerfile
.agents/, .codex/    Coding-assistant settings and mirrored project skills
```

The root holds one npm manifest/lockfile, the Makefile, Compose and shared
quality/release configuration. Installed dependencies live in `node_modules/`;
it may link to another `node_modules` directory and must remain available.

## Persistence and maintenance

Preserve the Compose volumes **workspace** and **python-environments**.
The former holds the database, Datasets, experiment artifacts, Schema resources
and notebook revisions; the latter holds project Python environments.
Stop services and back up both volumes together for a consistent restore.
Back up any required files under `sources/` separately.

**python-runtime** is temporary storage for sockets and active execution state;
do not restore it as running sessions. Kernel temporary files and unsaved
variables are not durable data. `make down` retains persistent volumes;
`docker compose down -v` deletes them and must not be used for routine shutdown.

For startup problems, inspect `docker compose ps` and service logs. Studio health
is at `/api/v1/health`; interactive API documentation is at `/api/v1/docs`.
If the page is blank, check JavaScript/CSS requests as well as API health.

For space issues, inspect `df -h . /tmp` and `docker system df`. Do not prune
unrelated images or persistent volumes to make a build fit. Rebuildable caches
can use `/tmp`; Buildx client settings do not relocate Docker image storage.
For hook permission issues, use writable `PRE_COMMIT_HOME`, `npm_config_cache`
and `TMPDIR` directories, and check Qlty's home/cache permissions and symlinks.
See [memory.md](memory.md) for Codespaces-specific operational constraints.

## Contributing and configuration

Read [AGENTS.md](AGENTS.md) and [project memory](memory.md) before changing code.
Preserve unrelated changes and keep repository content in English.
Install the quality tools before running hooks; retain existing Git LFS hooks.
For coding-assistant setup, see [the setup script](scripts/setup-antigravity.mjs)
and [shared settings](.agents/antigravity-cli/settings.json).

Use these files as the source of truth instead of duplicating configuration:

- [Makefile](Makefile), [package.json](package.json) and
  [package-lock.json](package-lock.json): commands, app version and npm pins.
- [compose.yaml](compose.yaml) and [docker/](docker/): services, ports,
  resource limits, storage and runtime images.
- [backend requirements](backend/requirements.txt),
  [Jupyter requirements](notebook/requirements.txt) and
  [kernel requirements](notebook/base-requirements.txt): Python dependency pins.
- [Hook configuration](.pre-commit-config.yaml), [Qlty](.qlty/qlty.toml),
  [tool versions](scripts/tool-versions.json) and [Commitizen](.cz.toml): quality
  and release rules. [CHANGELOG.md](CHANGELOG.md) records release history.
