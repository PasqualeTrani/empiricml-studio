# UI/UX Improvement Plan — EmpiricML Studio

Handoff plan for a frontend-only UX/UI revision. Everything below is presentational:
no backend contract, API endpoint, database record, queue behavior, metric value,
sorting rule or saved protocol may change.

## Global constraints (read first)

1. **Language.** The product interface is Italian and this is a hard product
   requirement (`eslint.config.mjs` documents it). All new user-visible strings
   must be Italian. Use exactly the strings given in this plan; do not invent
   English copy. Repository content (code identifiers, comments) stays English.
2. **Backend is frozen.** Do not modify anything under `backend/`, `compose.yaml`,
   `docker/`, `scripts/` (except nothing), or `frontend/tests/e2e/` helpers.
   If an e2e selector must break, stop and report instead of editing the spec.
3. **Do not change these exact strings/labels** — existing unit and e2e tests
   assert them:
   - `Progetti di Machine Learning`, `Nuovo Progetto`, `Crea Progetto`,
     `Annulla`, `Nome del Progetto`, `Descrizione`
   - `Apri progetto: <name>`, `Apri laboratorio: <name>`,
     `Elimina progetto <name>`, `Elimina laboratorio <name>`
   - `Laboratori`, `Esperimenti`, `completati`, `in corso`, `Creato il`,
     `Aggiornato:`, `Ultima modifica:`
   - `Risultati degli esperimenti`, `Risultati dei fold`,
     `Esiti degli Esperimenti`, `Vista compatta`, `Cerca esperimenti…`
   - `Nessun esperimento corrisponde alla ricerca.`,
     `Nessun risultato disponibile. Avvia il primo esperimento.`
   - `Nessun progetto registrato`, `Nessun Laboratorio in questo progetto`
   - Editor: `Editor esperimento`, `Catalogo Componenti`,
     `Aggiungi Preprocessing`, `Aggiungi Features`, `Aggiungi Algoritmi`,
     `Aggiungi Trasformazioni Target`, `Lancia Esperimento`,
     `Torna al laboratorio`, `Anteprima pronta`, `Conferma`, `Rimuovi passaggio`
   - `Importanza delle feature`, `Selezione automatica delle feature`,
     `Permutazioni per feature`, `Avvia analisi`, `Avvia selezione`
   - Toast aria-label `Chiudi notifica`; delete modal texts in
     `ConfirmDeleteModal.tsx`.
4. **Do not change CSS custom properties consumed by tests.** In particular
   `--focus-ring` must remain `#059669` (light) and `#10b981` (dark);
   `frontend/tests/e2e/fieldFocus.ts` maps only these two values.
5. **Focus outlines.** Inputs/selects/textareas use the shared 2px theme outline
   with negative offset (`index.css`). Keep it; never replace it with
   field-specific rings (see `memory.md`).
6. **Reduced motion.** `index.css` already zeroes animations under
   `prefers-reduced-motion: reduce`. All new animation classes are automatically
   covered; do not add inline JS animations.
7. **Stack.** React 19, Tailwind CSS v4 (`@import 'tailwindcss'`), lucide-react
   icons, plain CSS custom properties in `frontend/src/index.css` and
   `frontend/src/canvas.css`. No new dependencies.
8. **Maintainability gate.** Qlty thresholds: function complexity 15, nesting 5,
   parameters 5, returns 6, duplication 12 lines / mass 50. Keep new components
   small; extract subcomponents rather than growing functions.
9. **Tests are part of the work.** For every behavior change add or update a
   Vitest test under `frontend/src/` (pattern: colocated `*.test.tsx`).
   Run `npm test` after each improvement.
10. **Leave all changes uncommitted.** Follow `AGENTS.md`; update `memory.md` at
    the end.

## Suggested execution order

Do the improvements in this order; each is independently shippable and later
items build on earlier CSS tokens:

1. Improvement 6 (visual polish / tokens) — foundation.
2. Improvement 4 (micro-interactions) — uses the token foundation.
3. Improvement 5 (empty states) — new shared component.
4. Improvement 1 (dashboard) — uses EmptyState and tokens.
5. Improvement 2 (results table).
6. Improvement 3 (experiment editor).

---

## Improvement 1 — Dashboard: workspace stats strip and richer project cards

### Goal
On the projects page, show an at-a-glance summary of the whole workspace and
make project cards easier to scan.

### Files
- **Create** `frontend/src/components/WorkspaceStats.tsx`
- **Create** `frontend/src/components/WorkspaceStats.test.tsx`
- **Modify** `frontend/src/components/ProjectsView.tsx`
- **Modify** `frontend/src/index.css` (one `.stats-strip` grid rule if needed)

### Implementation details

`WorkspaceStats.tsx` — pure presentational component:

```tsx
import { FolderKanban, FlaskConical, TestTube2, Activity } from 'lucide-react';
import { Project } from '../types/empiric';

export function WorkspaceStats({ projects }: { projects: Project[] }) {
  const laboratories = projects.flatMap((p) => p.laboratories);
  const experiments = laboratories.flatMap((l) => l.experiments);
  const active = experiments.filter(
    (e) => e.status === 'queued' || e.status === 'running',
  ).length;
  const items = [
    { icon: FolderKanban, label: 'Progetti', value: projects.length },
    { icon: FlaskConical, label: 'Laboratori', value: laboratories.length },
    { icon: TestTube2, label: 'Esperimenti', value: experiments.length },
    { icon: Activity, label: 'In esecuzione', value: active },
  ];
  // Render a responsive grid of 4 cards:
  // - container: "stats-strip" grid, grid-cols-2 sm:grid-cols-4, gap-3
  // - each card mirrors the LaboratoryPillars "overview" style:
  //   rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]
  //   p-3.5 shadow-2xs, uppercase font-mono 10px label with icon in
  //   var(--accent-primary), value in font-mono font-bold text-xs.
  // - The "In esecuzione" value uses var(--status-warning-fg) when > 0,
  //   var(--text-muted) when 0.
}
```

Render it in `ProjectsView` only when `projects.length > 0`, between the header
row and the search row. Do not render it when the workspace is empty (the empty
state already communicates the starting point).

Project card changes (inside `ProjectCards`):
- Keep the entire existing DOM shape that tests rely on:
  - the description `<p>` must remain a sibling of the `<h2>` inside the same
    container (`compactViews.test.tsx` finds it via
    `card.querySelector('h2')?.parentElement?.querySelector('p')`);
  - keep `Aggiornato:` text, keep the delete button label pattern;
  - keep `aria-label={`Apri progetto: ${project.name}`}` on the card.
- Add a compact "laboratory chips" row under the description when the project
  has laboratories: render up to 3 chips `laboratory.name` plus a `+N` chip,
  styled like `feature-chip` in `index.css` (border-subtle, rounded, 10px
  font-mono). Chips are visual only; they must not be focusable (use `<span>`,
  not buttons) so card keyboard activation (`cardInteraction`) is unchanged.
- Keep the hover accent line; add `transition-transform` micro-lift consistent
  with Improvement 4.

### Tests to add (`WorkspaceStats.test.tsx`)
- Given two projects (one with 1 lab / 1 completed experiment, one with 2 labs
  / 1 running experiment), the strip renders
  `Progetti 2`, `Laboratori 3`, `Esperimenti 2`, `In esecuzione 1`.
- Does not render when `projects` is empty (assert from `ProjectsView`).

### Must keep passing
`compactViews.test.tsx` (description paragraph logic, timestamps,
`/Aggiornato:/`), `App.test.tsx`, all e2e specs that navigate from the projects
page (`workspace.spec.ts`, `derived.spec.ts`, `compact.spec.ts`).

### Acceptance criteria
- Stats strip visible with correct counts; hidden on empty workspace.
- Project cards show lab chips; all existing labels unchanged.
- `npm run typecheck` and `npm test` pass.

---

## Improvement 2 — Laboratory results table readability

### Goal
Make the wide native results table easier to read: sticky header, color-coded
queue status badges, highlighted best value per metric column, smoother row
hover.

### Files
- **Modify** `frontend/src/index.css`
- **Modify** `frontend/src/components/NativeResultsTable.tsx`
- **Modify** `frontend/src/components/LaboratoryDetailView.tsx` (queue badges)
- **Modify** `frontend/src/components/nativeResults.ts` (helper only)
- **Modify** `frontend/src/components/results.test.tsx` (add cases)

### Implementation details

**Sticky header.** In `index.css`, inside the results panel only:

```css
.results-panel .table-scroll {
  max-height: min(60vh, 42rem);
  overflow-y: auto;
}

.native-table thead th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--bg-subtle);
}

.native-table thead tr:first-child th {
  top: 0;
}

.native-table thead tr:nth-child(2) th {
  top: 2.25rem; /* height of the metric-group row */
}
```

The two-row header (metric group row + column row in `ResultTableHead`) needs
the offset on the second row so both stay pinned. Verify visually at 1280px and
390px: both rows must remain visible while scrolling and the metric-group
borders (`border-inline`) must not flicker.

**Best-value highlight.** Metric columns whose name starts with
`cv_mean_score` can have their best finite value highlighted. Direction comes
from the metric catalog already fetched in `useResultSort` (`minimize` flag).

- In `nativeResults.ts` add:

```ts
export function bestScores(
  table: NativeTable,
  metrics: string[],
  minimize: boolean[],
): Record<string, number | null> {
  // For each i, column `cv_mean_score_${i+1}` (or `cv_mean_score` when a
  // single metric): the minimum (minimize) or maximum (maximize) finite value
  // across rows. Return {} when a column has no finite values.
}
```

- `NativeResultsTable` already fetches the catalog? No — `useResultSort` does.
  Extend `useResultSort` to also return `minimizeFlags: boolean[]` (aligned to
  `metrics`, defaulting to `true` for regression-style metrics until the
  catalog loads). Compute `best` in `NativeResultsTable` and pass it down via a
  new optional prop `bestByColumn?: Record<string, number | null>` on
  `ResultTableRow`; when `row[column.name] === bestByColumn[column.name]` and
  the column is a `cv_mean_score` column, add class `best-value`.
- CSS: `.native-table td.best-value { color: var(--status-success-fg); }`
  (keep `score-value` accent for normal CV cells; the best cell wins — define
  `.best-value` after `.score-value`).

Guardrails: never alter values, sorting, or keys; missing values stay last;
the highlight is purely a `className`.

**Queue status badges.** In `LaboratoryDetailView` the queue panel renders
`<span className={`status-badge status-${experiment.status}`}>`. Extend
`index.css` with per-status colors (existing classes `status-failed` etc. only
set text color today):

```css
.status-completed { color: var(--status-success-fg); }
.status-queued { color: var(--text-secondary); }
.status-running { color: var(--status-warning-fg); }
/* failed/interrupted already map to var(--status-danger-fg) */
```

Add a small leading dot via `::before` (6px circle, currentColor) on
`.status-badge[class*='status-']` and keep the label text from
`statusLabel()` untouched.

**Row hover.** Add `transition: background-color 120ms ease` to
`.native-table tbody tr` in `index.css`.

### Tests to add / update
- `nativeResults` helper: pure unit test for `bestScores` (min direction,
  max direction, null/NaN ignored, empty result).
- `results.test.tsx`: render the lab table and assert the best CV cell has
  class `best-value` for both a minimize metric fixture and (by mocking the
  catalog response used by `useResultSort` with `minimize: false`) a maximize
  metric.
- Existing assertions in `results.test.tsx` (column order, colspans
  `['1','4','4']`, compact cells count 10, empty cells for missing test scores,
  search text) must pass unchanged.

### Acceptance criteria
- Header stays pinned while scrolling a tall table.
- Best CV value per metric column is visually distinguished.
- Queue badges are color-coded with dots.
- No sorting/value behavior changed; `npm test` passes.

---

## Improvement 3 — Experiment editor: section progress and locked-parameter clarity

### Goal
Give immediate feedback on editor completeness and make application-locked
parameters clearly read-only instead of looking like broken inputs.

### Files
- **Modify** `frontend/src/components/CanvasNodes.tsx` (`CanvasSlot`)
- **Modify** `frontend/src/components/CreateExperimentModal.tsx`
- **Modify** `frontend/src/components/AlgorithmParameter.tsx`
- **Modify** `frontend/src/canvas.css`
- **Create** `frontend/src/components/editorProgress.test.tsx`

### Implementation details

**Per-section completion marker (`CanvasSlot`).**
`CanvasSlot` receives `count`. When `count > 0` and the slot is not `disabled`,
render a small `CheckCircle2` (import from lucide-react) next to the
`.section-count` span, with `aria-hidden="true"` and class
`section-complete` (color `var(--accent-primary)`). Do **not** change the
section `aria-label` (`catalogTitles[kind]`), the `.section-number` content
(1–4), the `+ Aggiungi` button label, or the toggle labels — e2e and unit tests
target them.

**Footer progress line (`CreateExperimentModal`).**
The footer already shows `counts.total` experiments and fold evaluations. Add a
line above it computing configured sections from `config`:

```ts
const sections = [
  config.steps.length > 0,
  config.features.length > 0,
  config.algorithms.length > 0,
  laboratory.problem !== 'binary' && config.targetTransforms.length > 0,
];
const configured = sections.filter(Boolean).length;
```

Render: `Sezioni configurate: {configured} di 4` inside the existing
`<p role="status">` area (append as a separate `<p>`, not inside the
`role="status"` paragraph, to keep its text stable for tests that assert
`Anteprima pronta`). Optionally a thin 4-segment bar (4 divs, filled ones
`bg-[var(--accent-primary)]`) — CSS only, `aria-hidden`.

**Locked parameters (`AlgorithmParameter`).**
The non-editable branch currently renders a bare disabled input. Improve it
while keeping the test contract (`getByLabelText('n_jobs')` exists,
`disabled`, and `title` shows the reason; `launches.test.tsx` and
`models.test.tsx` rely on this):

- Wrap in `<fieldset className="algorithm-parameter locked-parameter">`.
- Add a `Lock` icon (lucide-react, size 12, `aria-hidden`) before the label
  text.
- Keep the `<input disabled value={...} title={...} />` exactly as-is
  (same `value` expression, same implicit label association so
  `getByLabelText` still works).
- CSS in `canvas.css`:

```css
.locked-parameter {
  opacity: 0.75;
}

.locked-parameter input {
  background: var(--bg-subtle);
  border-style: dashed;
  cursor: not-allowed;
}
```

### Tests to add (`editorProgress.test.tsx`)
- Render `CanvasSlot` with `count={0}` → no `.section-complete`;
  `count={2}` → `.section-complete` present.
- Render `AlgorithmParameter` with `editable: false` → input disabled,
  title contains the reason, lock icon present (query by `aria-hidden` svg
  inside the fieldset).
- Assert the footer progress line text for a config with features + one
  manual algorithm (regression lab): `Sezioni configurate: 2 di 4`.

### Must keep passing
`models.test.tsx` (no tabs, no "Salva bozza"/"Early stopping"/"Soglia di
classificazione" text anywhere in the editor — the new strings avoid these),
`editorModal.test.tsx`, `launches.test.tsx` (locked `n_jobs` input),
`canvasTestUtils.tsx` flows, `combinations.test.tsx`, e2e `workspace.spec.ts`
(editor margins 24px/8px, section numbers, `Lancia Esperimento` disabled
logic) — the footer only gains a sibling paragraph, geometry is unchanged.

### Acceptance criteria
- Each configured canvas section shows a check; the footer states
  `Sezioni configurate: X di 4`.
- Locked parameters look intentionally read-only (lock icon, dashed subdued
  input) and keep their tooltip reason.
- No existing editor label or test contract broken.

---

## Improvement 4 — Micro-interactions

### Goal
Subtle motion feedback for modals, toasts, buttons, and loading, fully
respecting `prefers-reduced-motion` (already globally handled in `index.css`).

### Files
- **Modify** `frontend/src/index.css`
- **Modify** `frontend/src/components/Toast.tsx`
- **Modify** `frontend/src/App.tsx` (loading skeleton wrapper only)

### Implementation details

Add to `index.css`:

```css
/* Modal entrance: fade + slight scale. The overlay already fades via
   backdrop; animate the panel only so tests that query immediately still
   find it (opacity/transform only, never display). */
.editor-panel {
  animation: panel-in 160ms ease-out;
}

@keyframes panel-in {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

/* Toast slide-in from the right. */
@keyframes toast-in {
  from {
    opacity: 0;
    transform: translateX(16px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

/* Button press feedback (Tailwind `active:scale-95` already exists on some
   CTAs; standardize panel buttons). */
.analysis-panel button:not(:disabled):active,
.editor-panel button:not(:disabled):active,
.comparison-panel button:not(:disabled):active {
  transform: scale(0.97);
}

.analysis-panel button,
.editor-panel button,
.comparison-panel button,
.queue-item button {
  transition:
    background-color 120ms ease,
    transform 80ms ease;
}

/* Loading skeleton for the workspace loading state. */
.skeleton-line {
  border-radius: 0.375rem;
  background: linear-gradient(
    90deg,
    var(--bg-subtle) 25%,
    var(--border-subtle) 50%,
    var(--bg-subtle) 75%
  );
  background-size: 200% 100%;
  animation: skeleton-shimmer 1.2s ease-in-out infinite;
}

@keyframes skeleton-shimmer {
  to {
    background-position: -200% 0;
  }
}
```

`Toast.tsx`: add class `toast-item` to the toast root div and
`.toast-item { animation: toast-in 180ms ease-out; }` in CSS. Keep `role="alert"`,
timers, and the dismiss button untouched.

`App.tsx`: keep `<p role="status">Caricamento del workspace…</p>` (the text is
the documented loading contract) and add a small skeleton block below it while
loading:

```tsx
{workspace.loading && (
  <div aria-hidden="true" className="mt-4 space-y-2">
    <div className="skeleton-line h-10 w-full" />
    <div className="skeleton-line h-24 w-full" />
    <div className="skeleton-line h-24 w-2/3" />
  </div>
)}
```

Notes:
- Do not animate `display`, `width`, or layout properties.
- Do not add animations to canvas drag/drop surfaces (`.catalog-card`,
  `.transformer-node`) — dnd-kit measures them; transforms from CSS animations
  can break drop-hit testing in e2e (`launches.spec.ts`, `editor.spec.ts`).
- The delete modal and detail modal get the animation for free via
  `.editor-panel`; verify `details.test.tsx` focus assertions still pass
  (they query immediately, and opacity/transform do not affect focusability).

### Tests
- No new unit tests required (CSS-only). Add one smoke assertion in
  `editorModal.test.tsx`? Not necessary — rely on existing suites.
- Manual/e2e: confirm `workspace.spec.ts` and `editor.spec.ts` still pass
  (they interact with panels right after open).

### Acceptance criteria
- Panels ease in, toasts slide in, buttons compress on press, workspace
  loading shows shimmering skeleton plus the original status text.
- With reduced motion enabled, everything is static.
- No dnd-kit regressions.

---

## Improvement 5 — Actionable empty states

### Goal
Consistent, illustrated empty states with a single clear call to action.

### Files
- **Create** `frontend/src/components/EmptyState.tsx`
- **Modify** `frontend/src/components/ProjectsView.tsx`
- **Modify** `frontend/src/components/ProjectDetailView.tsx`
- **Modify** `frontend/src/components/NativeResultsTable.tsx` (text-only empty
  states get the shared container)

### Implementation details

`EmptyState.tsx`:

```tsx
import { ReactNode } from 'react';
import { LucideIcon } from 'lucide-react';

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div
      role="status"
      className="p-12 text-center rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4"
    >
      <div className="w-12 h-12 rounded-xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] mx-auto">
        <Icon className="w-6 h-6" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          {title}
        </h2>
        <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
          {description}
        </p>
      </div>
      {action && (
        <button
          onClick={action.onClick}
          className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
```

- `ProjectsView`: replace the inline empty-state markup with `<EmptyState>`.
  Keep the **exact** existing strings and branch logic:
  - no search: title `Nessun progetto registrato`, action `+ Crea il primo
    Progetto` (`Atom` icon);
  - with search: title `Nessun risultato trovato`, secondary button
    `Azzera ricerca` (keep the bordered secondary style for this one — render
    it via the existing button markup below the `EmptyState`, or extend
    `EmptyState` with an optional `secondaryAction`; prefer extending the
    component with `secondaryAction?: { label, onClick }` styled like the
    current `Azzera ricerca` button).
- `ProjectDetailView`: replace the no-laboratories block with `<EmptyState>`
  using `FlaskConical`, title `Nessun Laboratorio in questo progetto`, same
  description, action `+ Definisci il Primo Laboratorio`.
- `NativeResultsTable`: keep the exact `<p className="empty-results"
  role="status">` with its two exact strings (tests assert them); optionally
  wrap with a minimal icon above by extending `.empty-results` CSS with a
  `::before`? Do **not** add an icon inside the paragraph (textContent is
  asserted). Instead leave as-is; empty-state polish applies to pages, not the
  table.

### Tests
- Update `creation.test.tsx`? No — it does not touch these views. Add a small
  case to `compactViews.test.tsx`-style coverage: render `ProjectsView` empty
  and assert `role="status"` contains the existing title and action; render
  `ProjectDetailView` without labs and assert its title. (You may add a new
  `EmptyState.test.tsx` instead: icon/title/description/action rendering,
  secondary action rendering.)

### Must keep passing
`compactViews.test.tsx` (`/Monitora i laboratori/` absent, description
paragraph rules), e2e `workspace.spec.ts` (headings `Progetti di Machine
Learning`, project creation flow), `testDatasetCard.test.tsx`,
`derivedExperiments.test.tsx`.

### Acceptance criteria
- Empty projects and empty laboratories share one component and visual
  language; every existing string preserved verbatim.

---

## Improvement 6 — Visual polish: typography, spacing, dark palette

### Goal
A calmer, more premium look: clearer type scale, more breathing room, slightly
stronger dark surfaces. Token-level changes only; no layout rewrites.

### Files
- **Modify** `frontend/src/index.css`
- **Modify** `frontend/src/canvas.css` (only experiment-modal surfaces if
  needed)
- Light touch-ups in `frontend/src/components/Navbar.tsx`,
  `frontend/src/components/LaboratoryDetailView.tsx`,
  `frontend/src/components/ProjectDetailView.tsx` (className edits only).

### Implementation details

**Dark palette (index.css, `html.dark` block).** Adjust only these, keeping
hue family and the `--focus-ring` values frozen:

```css
html.dark {
  /* existing tokens unchanged except: */
  --bg-surface: #101a15;        /* slightly deeper than #0f1714 */
  --bg-surface-elevated: #16241d;
  --border-subtle: #24402f;     /* +1 step visibility */
  --border-strong: #33544233;   /* NO — keep opaque; use #335442 */
  --card-shadow: 0 6px 24px -4px rgb(0 0 0 / 0.55);
}
```

Corrected values to use (opaque, same family):

```css
--bg-surface: #101a15;
--bg-surface-elevated: #16241d;
--border-subtle: #24402f;
--border-strong: #335442;
--card-shadow: 0 6px 24px -4px rgb(0 0 0 / 0.55);
```

Do not touch `--focus-ring`, `--accent-primary`, `--accent-primary-fg`, or any
text token (contrast is documented in comments and verified).

**Typography scale.** Page-level headings only (not inside modals/canvas):
- `ProjectsView` h1, `ProjectDetailView` h1, `LaboratoryDetailView` h1:
  `text-2xl` → `text-2xl sm:text-3xl`, keep `font-bold tracking-tight`.
- Body line-height is already 150% via Tailwind defaults; leave alone.
- Increase section rhythm on detail pages: `space-y-6 pb-16` → `space-y-8
  pb-16` in `ProjectDetailView` and `LaboratoryDetailView` root containers
  (safe: e2e geometry assertions target the creation/experiment panels, not
  these page containers).

**Consistent icon sizing.** Audit lucide usages on the three main views:
section headings keep `size={18}` with `aria-hidden="true"`; card pillar icons
already standardized via `LaboratoryPillars`. No change needed beyond removing
any stray oversized icons if found.

**Editor panel breathing room.** In `index.css`, `.editor-panel` padding
`1.75rem` → `2rem` on screens ≥ 640px only:

```css
@media (min-width: 640px) {
  .editor-panel {
    padding: 2rem;
  }
}
```

Verify `editor.spec.ts` / `workspace.spec.ts` panel bounding boxes: the
workspace spec asserts the **experiment modal** margins (24px/8px) and size,
which come from `.editor-overlay.experiment-overlay` padding — unaffected.
The generic `.editor-panel` padding change affects the delete modal and detail
modal only; `details.test.tsx` does not assert padding.

**Navbar.** Add a subtle bottom hairline glow on scroll is optional — skip
anything scroll-listener based. Only ensure the existing sticky header keeps
`border-b border-[var(--border-subtle)]` (it does). No functional change.

### Guardrails
- Never change `--focus-ring`, `--accent-primary`, `--accent-primary-fg`,
  `--status-*` values (tests + contrast comments).
- Do not change `--bg-canvas`/`--bg-input` (date inputs rely on
  `color-scheme` pairing verified in e2e `compact.spec.ts`).
- Keep all contrast comments in the token block updated if a value changes.

### Tests
- CSS-only; run the full suites. In e2e `compact.spec.ts` the
  `expectFieldFocus` helper still maps focus colors correctly because
  `--focus-ring` is untouched.

### Acceptance criteria
- Dark mode surfaces read as slightly deeper with clearer borders; page
  headings step up on larger screens; detail pages have more vertical rhythm;
  modals have slightly more padding on desktop. No contrast regressions.

---

## Cross-cutting validation (after each improvement and at the end)

Run from the repository root:

```sh
npm run typecheck      # tsc over frontend
npm test               # maintainability unit tests + all Vitest suites
npm run build          # production bundle must build
npm run lint           # typecheck + qlty eslint/stylelint/markdownlint/ruff/bandit
npm run quality        # formatting + full maintainability gate (needs qlty CLI)
```

If `qlty` is unavailable in the environment, run `npm run format` equivalents
manually (Prettier: single quotes, trailing commas) and note it in the report.

Full end-to-end verification (Docker required, run last):

```sh
make test-e2e          # isolated Compose project, Chromium suite
```

If Docker/e2e is unavailable, state that explicitly in the final report instead
of claiming it passed.

## Out of scope (do not do)

- Any change to `backend/`, API paths, request/response shapes, or persisted data.
- Any new npm dependency or icon set.
- Rewriting the results table component model, sorting, or native value
  formatting rules (beyond the `bestScores` helper).
- Changing authentication, queue, deletion guards, or laboratory immutability.
- Replacing the theme system or adding a third theme.
- Touching `frontend/tests/e2e/` selectors; if a spec fails for a reason caused
  by this plan, fix the implementation, not the spec.

## Definition of done

- All six improvements implemented with the exact strings and guardrails above.
- New Vitest coverage added per improvement (WorkspaceStats, bestScores,
  editor progress, EmptyState).
- `npm run typecheck`, `npm test`, `npm run build` pass; `npm run lint` /
  `npm run quality` pass or their absence is explained.
- e2e suite run if the environment allows; otherwise reported as not run.
- `memory.md` updated with any durable convention introduced (e.g., the
  EmptyState component, frozen token list).
- All changes left uncommitted for review.
