#!/usr/bin/env bash
# Starts Rahat in a Claude cloud thread the way a school would meet it: the
# throwaway test stack with the made-up Dev School, and a production build on
# http://localhost:3000. The skill beside this file (SKILL.md) says when to use
# it. It does what .github/actions/test-stack does on GitHub, with three
# differences a cloud thread needs: it starts Docker itself, takes Supabase's
# images from Docker Hub (the thread's network refuses the registry the CLI
# picks by default), and uses the browser that is already installed.
#
# Run it again after a change: it rebuilds the app and keeps the school as it
# is, unless something under supabase/ changed or the last start did not finish.
# Then, and with --fresh-school, it makes the whole test stack again from
# supabase/: the migrations, the sign-in settings, the email templates and the
# seed. The journeys need that, because they change the school as they go.
#
# Nothing here reaches production, and no key is printed: the stack's keys are
# the ones the CLI makes for every local stack, and they go to the app through
# the environment, never into a file of the repository.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  echo "This is for a Claude cloud thread. On the Mac, follow README.md, \"Setup\"." >&2
  exit 1
fi

repo=$(cd "$(dirname "$0")/../../.." && pwd)
work=${RAHAT_VERIFY_DIR:-/tmp/rahat-verify}
mkdir -p "$work"
cli=(npx --yes supabase@2.122.1 --workdir "$work/stack")
export SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io
left_out=studio,postgres-meta,imgproxy,edge-runtime,logflare,vector,supavisor,realtime

if ! docker info > /dev/null 2>&1; then
  nohup dockerd > "$work/docker.log" 2>&1 &
  for _ in $(seq 1 30); do docker info > /dev/null 2>&1 && break; sleep 1; done
  docker info > /dev/null 2>&1 || { echo "Docker did not start; see $work/docker.log" >&2; exit 1; }
fi

# A copy of supabase/, so the repository's own file keeps the robot check on:
# Auth would otherwise wait on Cloudflare (docs/user-journeys.md, "Running them").
rm -rf "$work/stack"
mkdir -p "$work/stack"
cp -R "$repo/supabase" "$work/stack/"
config="$work/stack/supabase/config.toml"
sed -i '/^\[auth\.captcha\]/,/^\[/ s/^enabled = true$/enabled = false/' "$config"
awk '/^\[auth\.captcha\]/{f=1;next} /^\[/{f=0} f && /^enabled = false$/{ok=1} END{exit !ok}' "$config" \
  || { echo "supabase/config.toml has no 'enabled = true' under [auth.captcha] any more; update this script." >&2; exit 1; }

show_log() { grep -viE 'key|secret|jwt|password|://[^ ]*:[^ ]*@' "$1" | tail -30 | cut -c1-300 >&2 || true; }

# What the running stack was made from, written only once a start has finished,
# so a changed migration or a start cut off halfway always means a new stack.
made_from=$(cd "$repo" && find supabase -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum)
stack_is_ready() {
  [ "$(cat "$work/stack-made-from" 2> /dev/null)" = "$made_from" ] || return 1
  for service in db auth rest storage kong; do
    [ -n "$(docker ps -q --filter "name=^supabase_${service}_Rahat$")" ] || return 1
  done
}

if [ "${1:-}" = "--fresh-school" ] || ! stack_is_ready; then
  echo "Making the test stack and Dev School..."
  rm -f "$work/stack-made-from"
  # Reserved so no outgoing connection takes the stack's ports (see .github/actions/test-stack).
  sysctl -qw net.ipv4.ip_local_reserved_ports=54320-54329
  "${cli[@]}" stop --no-backup > "$work/stack.log" 2>&1 || true
  "${cli[@]}" start -x "$left_out" >> "$work/stack.log" 2>&1 || { echo "The test stack did not start:" >&2; show_log "$work/stack.log"; exit 1; }
  echo "$made_from" > "$work/stack-made-from"
fi

status=$("${cli[@]}" status -o env 2> /dev/null)
value() { sed -n "s/^$1=\"\(.*\)\"$/\1/p" <<< "$status"; }
NEXT_PUBLIC_SUPABASE_URL=$(value API_URL)
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$(value PUBLISHABLE_KEY)
SUPABASE_SECRET_KEY=$(value SECRET_KEY)
LOCAL_MAILPIT_URL=$(value MAILPIT_URL)
NEXT_PUBLIC_SITE_URL=http://localhost:3000
export NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY SUPABASE_SECRET_KEY LOCAL_MAILPIT_URL NEXT_PUBLIC_SITE_URL
for name in NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY SUPABASE_SECRET_KEY LOCAL_MAILPIT_URL; do
  [ -n "${!name}" ] || { echo "The test stack did not report $name." >&2; exit 1; }
done

cd "$repo"
packages=$(sha256sum < package-lock.json)
if [ "$(cat node_modules/.verify-installed 2> /dev/null)" != "$packages" ]; then
  echo "Installing the packages..."
  npm ci > "$work/install.log" 2>&1 || { tail -20 "$work/install.log" >&2; exit 1; }
  echo "$packages" > node_modules/.verify-installed
fi

# The old copy of the app stops first, so what answers on port 3000 is this build.
if [ -f "$work/app.pid" ]; then
  old=$(cat "$work/app.pid")
  # The number may belong to something else by now: only Rahat's own is stopped.
  if [ "$(ps -o args= -p "$old" 2> /dev/null)" = "npm start" ] && [ "$(readlink "/proc/$old/cwd")" = "$repo" ]; then
    kill -- "-$old"
    for _ in $(seq 1 20); do curl -s -o /dev/null http://localhost:3000 || break; sleep 1; done
  fi
  rm -f "$work/app.pid"
fi
if curl -s -o /dev/null http://localhost:3000; then
  echo "Something this script did not start already answers on port 3000. Stop it first." >&2
  exit 1
fi

echo "Building Rahat..."
NODE_OPTIONS=--max-old-space-size=4096 npm run build -- --no-lint > "$work/build.log" 2>&1 \
  || { echo "The build failed:" >&2; tail -40 "$work/build.log" >&2; exit 1; }

setsid nohup npm start > "$work/app.log" 2>&1 &
echo $! > "$work/app.pid"
for _ in $(seq 1 60); do
  if curl -sf -o /dev/null http://localhost:3000/sign-in; then
    echo "Rahat is open on http://localhost:3000, with Dev School. Its log: $work/app.log"
    exit 0
  fi
  sleep 1
done
echo "Rahat did not answer on http://localhost:3000. The end of its log:" >&2
tail -40 "$work/app.log" >&2
exit 1
