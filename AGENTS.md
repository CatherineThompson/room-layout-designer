# AGENTS.md

Room Layout Designer is a browser tool for planning furniture in a room. It is
plain HTML, CSS and JavaScript with no build step, no dependencies and no
server. `README.md` describes the model (inches, center-based positions,
rotation) and every feature; read it before changing behaviour.

| File | Contents |
| --- | --- |
| `index.html` | Markup: toolbar, sidebar panels, stage |
| `styles.css` | All styling; colours and sizes are custom properties on `:root` |
| `app.js` | State, unit parsing, geometry, drag/rotate/resize, persistence |

GitHub Pages deploys the repo root from `main` (`.github/workflows/static.yml`).

## Setup

A fresh checkout needs nothing installed: no dependencies, no env files. The
checks need `node` (syntax check only) and `git`.

## Dev server

Serve the repo root on a given port:

```bash
python3 -m http.server <port> --bind 127.0.0.1
```

Then open `http://127.0.0.1:<port>/index.html`. The layout autosaves to
`localStorage` under the key `room-layout-v1`; clear it to start from an empty
room.

## Validation

`bash factory/checks.sh` runs every check, and must exit 0:

- `node --check` on every tracked `.js` file outside `factory/` and `.claude/`;
- every local `src`/`href` in `index.html` points to a file that exists.

There is no test runner, linter or build. Verify behaviour in the browser.

## Conventions

- Keep it dependency-free: no packages, bundlers or CDN scripts.
- Use the custom properties in `styles.css` rather than hard-coded colours.
- Keep saved layouts loadable: changes to the `localStorage` shape or the
  exported `room-layout.json` must still read older files.
- Update `README.md` when a feature, shortcut or file changes.

## Software factory

`/factory run` builds every open GitHub issue labeled `factory` through
intake → spec → build → gate → review → approve, one PR per issue. State is in
`factory/jobs/` (gitignored); `factory/bin/job` is its only writer. Checks:
`factory/checks.sh`. Dashboard: `cd factory && python3 -m http.server`, then
open http://localhost:8000/dashboard.html.

Each job works in its own git worktree, a full checkout of the repo at
`.worktrees/<job-id>` (gitignored). A tool run from the repo root that doesn't
read `.gitignore` sees those copies too; exclude `.worktrees/` in its config.
