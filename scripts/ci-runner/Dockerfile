# The Mac runner's image (scripts/ci-runner/compose.yaml): GitHub's own runner
# image plus the few packages the checks need that GitHub's ubuntu-latest
# already has.
#   - libnss3, libnspr4, libexpat1: the Chromium in @sparticuz/chromium brings
#     its own copies only on AWS Lambda, and the print tests launch it on any
#     Linux x64 machine.
#   - socat: forwards the runner's localhost:5432 to the rls-db container,
#     because the RLS suite refuses any database host but localhost.
FROM ghcr.io/actions/actions-runner:2.338.2@sha256:6d0b2d80d80f143f77dcb676e50920100bbb547e39e883454d57f45ab8c31300

USER root
RUN apt-get update \
  && apt-get install -y --no-install-recommends libnss3 libnspr4 libexpat1 socat \
  && rm -rf /var/lib/apt/lists/*
USER runner
