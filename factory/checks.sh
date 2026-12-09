#!/usr/bin/env bash
# The repo's checks. Exit 0 only when the branch is fit to review.
#
# The gate runs this script from the main checkout with the job's worktree as
# the working directory. Keep it fast, deterministic and non-interactive: no
# watch modes, no prompts, nothing that rewrites files.
#
# The app is plain HTML/CSS/JS with no build step, package manager or test
# runner, so the checks are syntax and wiring only.
set -euo pipefail

# Every tracked app script must parse. factory/ and .claude/ are tooling, not the app.
git ls-files -z -- '*.js' ':!:factory/**' ':!:.claude/**' | xargs -0 -n1 node --check

# Every local file index.html loads must exist; a renamed or missing asset
# breaks the deployed GitHub Pages site silently.
missing=0
for ref in $(grep -oE '(src|href)="[^"#:]+"' index.html | sed -E 's/^(src|href)="([^"]+)"$/\2/'); do
  if [ ! -f "$ref" ]; then
    echo "index.html references missing file: $ref" >&2
    missing=1
  fi
done
exit "$missing"
