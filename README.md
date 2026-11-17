# EmpiricML Studio

A private workspace for tabular regression and binary classification experiments
on CPU, using EmpiricML, scikit-learn, XGBoost, LightGBM and CatBoost.
The Italian interface uses a dark theme.

Each project has nine collections in its icon sidebar:

- **Connections, Dataset, ETL and Dashboard:** data sources, processing and analysis.
- **Laboratories:** experiments, comparisons and results.
- **Files, Docs, Schema and Notebook:** project resources in sortable tables.

Studio runs a React frontend, FastAPI backend, background workers and Jupyter
services through Docker Compose. SQLite and named volumes preserve your work.

## Quick start

Prerequisites: a cloned repository, Docker Engine 28+ with Compose v2, and Make.
Run commands from the repository root. The container setup needs no local
Node.js/Python installation, `.env` file or manual database initialization.
Reserve disk space for images, datasets and Python environments.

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

1. Create a project. Open **Dataset** → **Nuovo Dataset**. Choose **Codice Libero**,
   **Connessione** or **File Locale**. **Crea Dataset** saves and generates data; **Esegui** refreshes it later.
2. Build ETL transformations from the catalog, inspect previews and publish output.
3. Open **Laboratori** and create a laboratory. Select the Dataset,
   prediction target, validation protocol and metrics; optionally attach an
   external test Dataset. Training data and protocol are fixed.
4. Create experiments with preprocessing, features, algorithms and target transformations. Launch individual configurations, baseline
   models or hyperparameter searches and follow their queued/running status.
5. Inspect completed results, compare experiments and select a laboratory Best.
   Follow-up actions reuse configurations, calculate importance or select features.

Datascripts define synchronous `main()` without arguments, returning a `polars.DataFrame`:

```python
import polars as pl


def main():
    return pl.DataFrame({"value": [1, 2, 3]})
```

**Esegui** saves the draft and snapshots code, connection settings and the project's Python environment. **Librerie** manages packages shared with notebooks. Runs create
partitions of the same Dataset; failures preserve published data. Deleting an unused
Dataset also deletes its internal Datascript. References from consumers block deletion.
Python stays editable. Source changes regenerate untouched templates; customized code requires confirmation. File mode selects CSV, Parquet or Excel from Files. Use `studio_datascript.read_sql(alias, query)`, `read_file(alias, path, **options)` for S3,
or `read_project_file(alias, **options)` with explicitly associated resources. Files persist across runs; SQLite retains read-only `sources/`. Optional five-field cron schedules run in UTC; missed or busy starts are logged and skipped.
Runs use private containers and a public HTTP/HTTPS filtering proxy. Defaults: 300 seconds, one CPU, 1 GiB; see [Compose](compose.yaml).
Results include cross-validation and external test scores; undefined scores stay empty.
Restarting services interrupts active jobs without retrying; queued jobs remain queued.
Dataset pages contain **Alberatura** and **Anteprima**: a folder table with breadcrumbs and the first five rows of the selected file. The default preview uses the latest partition. Dashboards offer pages, charts, tables, pivots, formulas and typed filters. Changes
autosave; **Aggiorna dati** refreshes snapshots. Jobs and dependencies block deletion.
Datasets overwrite `data.parquet`, append `v1/data.parquet`, `v2/data.parquet`, etc., or overwrite a UTC time partition (`YYYY/MM/DD/HH/mm/data.parquet`, with selectable depth). Partitions use actual start time; mode and granularity lock after first success. ETL outputs share these settings.
Consumers default to **Ultima partizione**. **Tutte le partizioni** concatenates ordered partitions without deduplication or conversion. Immutable snapshots consume storage beyond the tree's decimal MB total. No retry, catch-up, retention or downstream launch.

Tables retain their state beneath detail windows. Row menus offer copying, scheduling and deletion. Dataset copies include producers and partitions; ETL copies have empty outputs. Copies exclude jobs and schedules. Dashboard schedules and laboratory duplication are unavailable.

### Project resources

- **Files:** upload any format (256 MiB per file), download or delete attachments.
  Duplicate names never replace files; Datascript references block deletion.
- **Docs:** write project notes with rich-text controls, stored as Markdown;
  upload or download `.md` files.
- **Schema:** arrange shapes, text, connections and uploaded PNG/JPEG images
  (10 MiB and 25 million pixels maximum). Images retain their aspect ratio.
  Wheel zooms in Select/Hand. Box-select mixed groups; each drag or deletion has one undo.
- **Notebook:** create or upload `.ipynb` files in the native Jupyter editor;
  run Python cells and save their code, output and metadata. Click a Dataset name to insert `df = scan_dataset(...)` for an immutable latest/all snapshot as a Polars LazyFrame.

Project notebooks share a Python environment, with separate kernel variables. The kernel menu manages packages and confirms environment changes.
Kernel execution has no network access; use the environment panel for packages.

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
sources/             User-provided SQLite databases
Dockerfile paths:    backend/Dockerfile and docker/*.Dockerfile
.agents/, .codex/    Coding-assistant settings and mirrored project skills
```

The root holds shared commands/configuration. Keep `node_modules/` available, including its symlink.
Generated outputs include `frontend/dist/`, `notebook/lib/`, `notebook/labextension/`,
coverage and browser reports; `.e2e-sources/` holds isolated browser fixtures.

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
For hook permissions and Codespaces storage constraints, see [memory.md](memory.md).

## Contributing and configuration

Read [AGENTS.md](AGENTS.md) before changing code; retain existing Git LFS hooks.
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
