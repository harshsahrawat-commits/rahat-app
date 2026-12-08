#!/usr/bin/env bash
# Runs on the Mac's runner before every job (ACTIONS_RUNNER_HOOK_JOB_STARTED in
# compose.yaml) and refuses the job unless the repository is private right now.
#
# The owner makes the repository public while he works and private before he
# goes offline (8 December 2026; docs/operations.md, "Public by day"). Rahat's
# own workflow sends nothing to the Mac while it is public, but a stranger's
# pull request carries its own copy of the workflow, which could ask for this
# runner's label. GitHub runs this script outside the job, before any of the
# job's own code, and fails the job when it exits with anything but 0, so a
# job the Mac should not run never starts. It also catches a job that was
# queued for the Mac while the repository was private and reached it after the
# switch to public.
#
# The test is the one any stranger sees: without signing in, GitHub's API
# answers 404, with its own {"message": "Not Found"}, for a private repository
# (a 404 page from anything else between the Mac and GitHub does not count) and the repository's details, with
# "private": false, for a public one. A machine that signs in (a proxy that
# adds credentials does) gets the details with "private": true, which counts
# as private too. Anything else (no network, a rate limit) refuses the job,
# because a check run again costs minutes and a stranger's code on the Mac
# costs far more.
set -uo pipefail

REPO=harshsahrawat-commits/rahat-app

answer=$(curl --silent --max-time 20 --write-out '\n%{http_code}' \
  "https://api.github.com/repos/$REPO" 2>/dev/null || true)
status=${answer##*$'\n'}
body=${answer%$'\n'*}
private=$(printf '%s' "$body" | jq -r 'if type == "object" and (.private | type) == "boolean" then .private else empty end' 2>/dev/null || true)
not_found=$(printf '%s' "$body" | jq -r 'if type == "object" and .message == "Not Found" then "yes" else empty end' 2>/dev/null || true)

if { [ "$status" = 404 ] && [ "$not_found" = yes ]; } || { [ "$status" = 200 ] && [ "$private" = true ]; }; then
  echo "The repository is private, so the Mac takes this job."
  exit 0
fi

if [ "$status" = 200 ] && [ "$private" = false ]; then
  echo "::error::The repository is public, so the Mac refuses this job. Start a new run (a push, or an update with main): while the repository is public it runs on GitHub's machines (docs/operations.md, \"Public by day\")."
  exit 1
fi

if [ "$status" = 403 ] || [ "$status" = 429 ]; then
  echo "::error::GitHub limits how often a machine that does not sign in may ask (60 times an hour), so the Mac could not tell whether the repository is private and refuses this job. Run it again once the hour is up (docs/operations.md, \"Public by day\")."
  exit 1
fi

echo "::error::The Mac could not tell whether the repository is private (GitHub answered '${status:-nothing}'), so it refuses this job. Run it again in a minute (docs/operations.md, \"Public by day\")."
exit 1
