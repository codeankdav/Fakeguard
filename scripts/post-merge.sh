#!/bin/bash
set -e
pnpm install --frozen-lockfile
# V1 database changes are applied only through the explicitly invoked,
# identity-guarded initializer after a reviewed preflight and backup.
