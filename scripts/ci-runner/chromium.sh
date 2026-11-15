#!/usr/bin/env bash
# Gives the Mac runner a Chromium for the print tests (.github/workflows/ci.yml,
# Quality gates; docs/operations.md, "Checks on the Mac").
#
# Rahat prints with @sparticuz/chromium, which is built for x64 Linux only.
# The Mac's runner is arm64 Linux, so the print tests use Playwright's arm64
# Chromium instead, through RAHAT_CHROME_PATH, which lib/documents/print/pdf.ts
# and the print tests already honour. It is installed into the runner's
# container on its first job (with the libraries it needs) and kept there for
# the next jobs, until the container is recreated.
#
# The wrapper adds --no-sandbox, because Chromium's sandbox cannot start inside
# a Docker container as an ordinary user, and --disable-dev-shm-usage, because
# Docker gives a container only 64 MB of shared memory.
set -euo pipefail

PLAYWRIGHT_VERSION=1.64.1
export PLAYWRIGHT_BROWSERS_PATH="$HOME/.cache/ms-playwright"
WRAPPER="$HOME/.cache/rahat-chrome"

# Prints the newest Playwright Chromium, or nothing. Before the first install
# the folder does not exist; `|| true` keeps that from stopping the script.
find_chrome() {
  { find "$PLAYWRIGHT_BROWSERS_PATH" -path '*/chromium-*/chrome-linux*/chrome' -type f 2>/dev/null || true; } | sort | tail -n 1
}

chrome="$(find_chrome)"
if [ -z "$chrome" ]; then
  npx --yes "playwright@$PLAYWRIGHT_VERSION" install --with-deps chromium
  chrome="$(find_chrome)"
fi
if [ -z "$chrome" ]; then
  echo "::error::Playwright's Chromium was not found after installing it."
  exit 1
fi

printf '#!/bin/sh\nexec "%s" --no-sandbox --disable-dev-shm-usage "$@"\n' "$chrome" > "$WRAPPER"
chmod +x "$WRAPPER"
"$WRAPPER" --version
echo "RAHAT_CHROME_PATH=$WRAPPER" >> "$GITHUB_ENV"
