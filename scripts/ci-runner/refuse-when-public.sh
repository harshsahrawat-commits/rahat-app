#!/usr/bin/env bash
# Runs on the Mac's runner at the start of every job
# (ACTIONS_RUNNER_HOOK_JOB_STARTED in compose.yaml), the second of the Mac's
# two guards while the repository is public (docs/operations.md, "Public by
# day"). The first, run-while-private.sh, keeps the runner offline while the
# repository is public; this one catches a job that reaches the Mac anyway: in
# the half minute before the runner notices a switch to public, or one that a
# stranger's pull request from a fork asked for.
#
# The runner does not run this hook outside the job. It runs it as the job's
# first step, and a failing step only marks the job failed: a later step
# written `if: always()` would still run (actions/runner, JobExtension.cs and
# StepsRunner.cs). So to refuse a job this script ends the job's worker
# process, Runner.Worker, which takes every later step with it; the runner
# then reports the job as failed. The container runs one job at a time, so
# the only worker is this job's.
set -uo pipefail

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO=harshsahrawat-commits/rahat-app

# The job's worker, found by name among the container's processes (procps,
# and so pkill, is not in the runner's image). RAHAT_JOB_PROCESS lets the
# tests name a stand-in, so that running them inside a real job never ends
# that job.
JOB_PROCESS=${RAHAT_JOB_PROCESS:-Runner.Worker}
refuse() {
  echo "::error::$1"
  for proc in /proc/[0-9]*; do
    if tr '\0' ' ' < "$proc/cmdline" 2>/dev/null | grep -qF -- "$JOB_PROCESS"; then
      kill -KILL "${proc#/proc/}" 2>/dev/null
    fi
  done
  exit 1
}

# A pull request from a fork is a stranger's code, whatever the visibility.
head_repo=$(jq -r '.pull_request.head.repo.full_name // empty' "${GITHUB_EVENT_PATH:-/dev/null}" 2>/dev/null || true)
if [ -n "$head_repo" ] && [ "$head_repo" != "$REPO" ]; then
  refuse "This job comes from a pull request in $head_repo, a copy of the repository, so the Mac refuses it (docs/operations.md, \"Public by day\")."
fi

case "$("$HERE/visibility.sh")" in
  private)
    echo "The repository is private, so the Mac takes this job."
    exit 0
    ;;
  public)
    refuse "The repository is public, so the Mac refuses this job. Start a new run (a push, or an update with main): while the repository is public it runs on GitHub's machines (docs/operations.md, \"Public by day\")."
    ;;
  *)
    refuse "The Mac could not tell whether the repository is private (no network, or GitHub's limit of 60 unsigned questions an hour), so it refuses this job. Run it again later (docs/operations.md, \"Public by day\")."
    ;;
esac
