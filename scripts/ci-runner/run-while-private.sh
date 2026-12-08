#!/usr/bin/env bash
# Keeps the Mac's runner online only while Rahat's repository is private, the
# first of the Mac's two guards (docs/operations.md, "Public by day"). The
# owner makes the repository public while he works and private before he goes
# offline (8 December 2026). While it is public, GitHub's machines run every
# check, and a runner that stayed online could be handed a job by a stranger's
# pull request, whose own copy of the workflow can ask for this runner's label.
#
#   run-while-private.sh ./run.sh    (start.sh's last line)
#
# Every RAHAT_VISIBILITY_EVERY seconds (120 unless set; 30 questions an hour,
# half of GitHub's unsigned limit, leaving room for refuse-when-public.sh)
# it asks visibility.sh. The runner starts only on a clear "private" and is
# stopped on a clear "public", cutting off any job it is running; an
# "unknown" answer changes nothing, so a moment without network neither
# starts the runner nor stops a check halfway.
set -uo pipefail

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
EVERY=${RAHAT_VISIBILITY_EVERY:-120}
VISIBILITY=${RAHAT_VISIBILITY:-$HERE/visibility.sh}

# The runner is started in a process group of its own (setsid), so stopping it
# reaches the listener and any job's worker beneath run.sh, not run.sh alone:
# a TERM first, which run.sh passes on to the runner (RUNNER_MANUALLY_TRAP_SIG
# in GitHub's image), and after 30 seconds a kill. Not an interrupt: a command
# this script starts in the background ignores SIGINT from birth.
runner=""
stop_runner() {
  if [ -n "$runner" ] && kill -0 "$runner" 2>/dev/null; then
    kill -TERM -- "-$runner" 2>/dev/null
    for _ in $(seq 30); do
      kill -0 "$runner" 2>/dev/null || break
      sleep 1
    done
    kill -KILL -- "-$runner" 2>/dev/null
    wait "$runner" 2>/dev/null
  fi
  runner=""
}
trap 'stop_runner; exit 0' INT TERM

said=""
while true; do
  now=$("$VISIBILITY")
  if [ -z "$runner" ] || ! kill -0 "$runner" 2>/dev/null; then
    runner=""
    if [ "$now" = private ]; then
      echo "The repository is private: the Mac's runner goes online."
      setsid "$@" &
      runner=$!
      said=""
    elif [ "$said" != "$now" ]; then
      echo "The repository is $now: the Mac's runner stays offline."
      said=$now
    fi
  elif [ "$now" = public ]; then
    echo "The repository is public: the Mac's runner goes offline."
    stop_runner
    said=public
  fi
  sleep "$EVERY" &
  wait $!
done
