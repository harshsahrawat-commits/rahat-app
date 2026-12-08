#!/usr/bin/env bash
# Prints whether Rahat's repository is private right now, as anyone who does
# not sign in sees it: "private", "public" or "unknown". The Mac's runner uses
# it to go offline while the repository is public (run-while-private.sh) and
# to refuse a job that reaches it then (refuse-when-public.sh); the owner
# makes the repository public while he works and private before he goes
# offline (8 December 2026; docs/operations.md, "Public by day").
#
# Without signing in, GitHub's API answers 404, with its own
# {"message": "Not Found"}, for a private repository, and the repository's
# details, with "private": false, for a public one. A machine that signs in
# (a proxy that adds credentials does) gets the details with "private": true,
# which counts as private too. A 404 page from anything else between the Mac
# and GitHub, no network, or GitHub's limit of 60 unsigned questions an hour
# is "unknown", and each caller treats "unknown" in its own safe way.
set -uo pipefail

REPO=harshsahrawat-commits/rahat-app

answer=$(curl --silent --max-time 20 --write-out '\n%{http_code}' \
  "https://api.github.com/repos/$REPO" 2>/dev/null || true)
status=${answer##*$'\n'}
body=${answer%$'\n'*}
private=$(printf '%s' "$body" | jq -r 'if type == "object" and (.private | type) == "boolean" then .private else empty end' 2>/dev/null || true)
not_found=$(printf '%s' "$body" | jq -r 'if type == "object" and .message == "Not Found" then "yes" else empty end' 2>/dev/null || true)

if { [ "$status" = 404 ] && [ "$not_found" = yes ]; } || { [ "$status" = 200 ] && [ "$private" = true ]; }; then
  echo private
elif [ "$status" = 200 ] && [ "$private" = false ]; then
  echo public
else
  echo unknown
fi
