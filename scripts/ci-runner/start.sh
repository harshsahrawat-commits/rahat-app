#!/usr/bin/env bash
# The start script of the Mac runner's container (scripts/ci-runner/compose.yaml;
# docs/operations.md, "Checks on the Mac").
#
#   start.sh register   signs the runner up with GitHub once, with a short-lived
#                       registration token passed in RUNNER_TOKEN, and keeps the
#                       runner's credentials in the runner-state volume.
#   start.sh            starts the runner from those credentials.
#
# The credentials live in the volume, not in the container, so a fresh
# container (a clean machine, after `docker compose up -d --force-recreate`)
# stays registered. The token is never printed.
set -euo pipefail

STATE=/home/runner/state
FILES=(.runner .credentials .credentials_rsaparams)
cd /home/runner

# A new Docker volume belongs to root; the runner works as the `runner` user.
sudo chown runner:runner "$STATE"

if [ "${1:-}" = "register" ]; then
  if [ -z "${RUNNER_TOKEN:-}" ]; then
    echo "RUNNER_TOKEN is empty: see docs/operations.md, \"Checks on the Mac\"." >&2
    exit 1
  fi
  ./config.sh --unattended --replace \
    --url "$REPO_URL" --token "$RUNNER_TOKEN" \
    --name "$RUNNER_NAME" --labels rahat-mac --work _work
  cp "${FILES[@]}" "$STATE/"
  echo "Registered as $RUNNER_NAME."
  exit 0
fi

for f in "${FILES[@]}"; do
  if [ ! -f "$STATE/$f" ]; then
    echo "Not registered yet: run the register step in docs/operations.md, \"Checks on the Mac\"." >&2
    exit 1
  fi
  cp "$STATE/$f" "./$f"
done

# The RLS suite refuses any database host but localhost, so the runner's own
# localhost:5432 is forwarded to the rls-db container. socat opens a new
# connection to rls-db each time, so a restarted database is picked up.
socat TCP-LISTEN:5432,bind=127.0.0.1,reuseaddr,fork TCP:rls-db:5432 &

# Online only while the repository is private: the owner makes it public
# while he works (run-while-private.sh; docs/operations.md, "Public by day").
exec /opt/rahat-ci/run-while-private.sh ./run.sh
